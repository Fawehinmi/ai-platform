import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { AuthUser } from '../auth/auth-user';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Programme } from '../programmes/programme.schema';
import { Section } from '../sections/section.schema';
import { hasAnyRole, UserRole } from '../users/roles';

/**
 * Who can work on a course:
 * - admin: admins and super admins, on every course
 * - coordinator: coordinators of the programme the course belongs to
 * - instructor: instructors assigned to the course
 */
export type CourseAccess = 'admin' | 'coordinator' | 'instructor';

const RANK: Record<CourseAccess, number> = { instructor: 1, coordinator: 2, admin: 3 };

const DENIED: Record<CourseAccess, string> = {
  instructor: "You don't teach this course.",
  coordinator: "Only an admin or this programme's coordinator can do this.",
  admin: 'Only an admin can do this.',
};

const CACHE_MS = 30_000;

@Injectable()
export class CourseAccessService {
  private readonly programmeCache = new Map<string, { ids: Types.ObjectId[]; expiresAt: number }>();

  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
  ) {}

  isAdmin(user: AuthUser): boolean {
    return hasAnyRole(user.roles, [UserRole.ADMIN]);
  }

  /** Programmes the user coordinates. Cached for 30 seconds. */
  async coordinatedProgrammeIds(user: AuthUser): Promise<Types.ObjectId[]> {
    if (!user.roles.includes(UserRole.COORDINATOR)) return [];
    const cached = this.programmeCache.get(user.sub);
    if (cached && cached.expiresAt > Date.now()) return cached.ids;

    const programmes = await this.programmeModel
      .find({ coordinators: new Types.ObjectId(user.sub) })
      .select('_id')
      .lean()
      .exec();
    const ids = programmes.map((programme: { _id: Types.ObjectId }) => programme._id);
    this.programmeCache.set(user.sub, { ids, expiresAt: Date.now() + CACHE_MS });
    return ids;
  }

  /** Call after changing who coordinates what. */
  clearCache(): void {
    this.programmeCache.clear();
  }

  async canCoordinateProgramme(user: AuthUser, programmeId?: string | Types.ObjectId | null): Promise<boolean> {
    if (this.isAdmin(user)) return true;
    if (!programmeId) return false;
    const ids = await this.coordinatedProgrammeIds(user);
    return ids.some((id) => id.toString() === programmeId.toString());
  }

  /** The strongest access the user has to a course, or null. */
  async courseAccess(user: AuthUser, courseId: string): Promise<CourseAccess | null> {
    if (this.isAdmin(user)) return 'admin';
    const course = await this.courseModel.findById(courseId).select('programmeId instructors').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    if (course.programmeId && (await this.canCoordinateProgramme(user, course.programmeId))) return 'coordinator';
    if (user.roles.includes(UserRole.INSTRUCTOR) && (course.instructors ?? []).some((id: Types.ObjectId) => id.toString() === user.sub)) {
      return 'instructor';
    }
    return null;
  }

  async assertCourse(user: AuthUser, courseId: string, minimum: CourseAccess = 'instructor'): Promise<CourseAccess> {
    const access = await this.courseAccess(user, courseId);
    if (!access || RANK[access] < RANK[minimum]) throw new ForbiddenException(DENIED[minimum]);
    return access;
  }

  /** Checks access through a section and returns its course id. */
  async assertSection(user: AuthUser, sectionId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const section = await this.sectionModel.findById(sectionId).select('courseId').lean().exec();
    if (!section) throw new NotFoundException('This module does not exist.');
    const courseId = section.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** Checks access through a lesson and returns its course id. */
  async assertLesson(user: AuthUser, lessonId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const lesson = await this.lessonModel.findById(lessonId).select('courseId').lean().exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    const courseId = lesson.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** Checks access through a quiz and returns its course id. */
  async assertAssessment(user: AuthUser, assessmentId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const assessment = await this.assessmentModel.findById(assessmentId).select('courseId').lean().exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    const courseId = assessment.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** A database filter for the courses this user can work on. */
  async manageableCoursesFilter(user: AuthUser): Promise<Record<string, unknown>> {
    if (this.isAdmin(user)) return {};
    const conditions: Record<string, unknown>[] = [];
    if (user.roles.includes(UserRole.INSTRUCTOR)) conditions.push({ instructors: new Types.ObjectId(user.sub) });
    const programmes = await this.coordinatedProgrammeIds(user);
    if (programmes.length) conditions.push({ programmeId: { $in: programmes } });
    return conditions.length ? { $or: conditions } : { _id: null };
  }
}
