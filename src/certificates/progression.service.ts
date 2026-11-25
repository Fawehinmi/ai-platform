import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { CohortAccessService } from '../class-sessions/cohort-access.service';
import { Course } from '../courses/course.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { ProgrammeEnrollment } from '../programme-enrollments/programme-enrollment.schema';
import { Programme } from '../programmes/programme.schema';
import { User } from '../users/users.schema';
import { CertificateType } from './certificate.schema';
import { CertificatesService } from './certificates.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const IN_PROGRAMME = ['active', 'payment_overdue', 'completed'];

@Injectable()
export class ProgressionService {
  constructor(
    @InjectModel(ProgrammeEnrollment.name) private readonly placeModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly cohortAccess: CohortAccessService,
    private readonly certificates: CertificatesService,
  ) {}

  /** Learners of a cohort, or a programme's self-paced learners, with where they are in the levels */
  async list(user: AuthUser, query: { cohortId?: string; programmeId?: string }) {
    let filter: Record<string, unknown>;
    let programmeId: Types.ObjectId;
    if (query.cohortId) {
      const cohort = await this.cohortAccess.assertCohort(user, query.cohortId);
      programmeId = cohort.programmeId;
      filter = { cohortId: cohort._id, track: 'cohort' };
    } else if (query.programmeId) {
      await this.assertProgramme(user, query.programmeId);
      programmeId = oid(query.programmeId);
      filter = { programmeId, track: 'self_paced' };
    } else {
      throw new BadRequestException('Choose a cohort or a programme.');
    }

    const { programme, levels, courses } = await this.structure(programmeId);
    const places = await this.placeModel.find({ ...filter, status: { $in: IN_PROGRAMME } }).lean().exec();
    const userIds = places.map((place: any) => place.userId);
    const [people, completed] = await Promise.all([
      this.userModel.find({ _id: { $in: userIds } }).select('firstName lastName email studentId').lean().exec(),
      this.enrollmentModel.find({ userId: { $in: userIds }, courseId: { $in: courses.map((course: any) => course._id) }, status: 'COMPLETED' }).select('userId courseId').lean().exec(),
    ]);
    const personById = new Map(people.map((person: any) => [person._id.toString(), person]));
    const done = new Set(completed.map((item: any) => `${item.userId}:${item.courseId}`));

    return {
      programme: { _id: programme._id, title: programme.title, certificateType: programme.certificateType, levels: levels.map((level: any) => ({ _id: level._id, name: level.name })) },
      rows: places
        .map((place: any) => {
          const person: any = personById.get(place.userId.toString());
          return { ...this.position(place, levels, courses, done), learner: person ? { name: [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email, studentId: person.studentId ?? null } : null };
        })
        .sort((a: any, b: any) => (a.learner?.name ?? '').localeCompare(b.learner?.name ?? '')),
    };
  }

  /** Moves a learner up a level and issues the level certificate */
  async advance(user: AuthUser, placeId: string) {
    const { place, programme, levels, courses, done } = await this.load(user, placeId);
    const position = this.position(place, levels, courses, done);
    if (!position.ready) throw new BadRequestException('The learner has not completed every course in this level yet.');
    if (position.finalLevel) throw new BadRequestException('This is the last level. Complete the programme instead.');
    const level = levels[position.levelIndex];
    await this.certificates.issue({
      type: CertificateType.LEVEL,
      userId: place.userId,
      title: level.name,
      description: programme.title,
      programmeId: programme._id,
      cohortId: place.cohortId ?? null,
      levelId: level._id,
      issuedBy: user.sub,
    });
    await this.placeModel.updateOne({ _id: place._id }, { $set: { currentLevelId: levels[position.levelIndex + 1]._id } }).exec();
    return { advanced: true };
  }

  /** Completes the programme and issues its certificate. Fees must be paid in full. */
  async complete(user: AuthUser, placeId: string) {
    const { place, programme, levels, courses, done } = await this.load(user, placeId);
    const position = this.position(place, levels, courses, done);
    if (place.status === 'completed') throw new BadRequestException('This learner has already completed the programme.');
    if (!position.finalLevel || !position.ready) throw new BadRequestException('The learner must complete every course in the last level first.');
    if ((place.amountPaid ?? 0) < (place.totalPrice ?? 0)) {
      throw new BadRequestException('The fee is not fully paid yet. The programme certificate is issued once the fee is paid in full.');
    }
    await this.certificates.issue({
      type: Object.values(CertificateType).includes(programme.certificateType) ? programme.certificateType : CertificateType.FULL_PROGRAMME,
      userId: place.userId,
      title: programme.title,
      programmeId: programme._id,
      cohortId: place.cohortId ?? null,
      issuedBy: user.sub,
    });
    await this.placeModel.updateOne({ _id: place._id }, { $set: { status: 'completed', completedAt: new Date() } }).exec();
    return { completed: true };
  }

  private position(place: any, levels: any[], courses: any[], done: Set<string>) {
    const currentId = (place.currentLevelId ?? place.startLevelId ?? levels[0]?._id)?.toString();
    const levelIndex = Math.max(0, levels.findIndex((level: any) => level._id.toString() === currentId));
    const levelCourses = courses.filter((course: any) => course.programmeLevelId?.toString() === levels[levelIndex]?._id.toString());
    const completedCourses = levelCourses.filter((course: any) => done.has(`${place.userId}:${course._id}`));
    return {
      placeId: place._id,
      track: place.track,
      status: place.status,
      feesPaid: (place.amountPaid ?? 0) >= (place.totalPrice ?? 0),
      levelIndex,
      level: levels[levelIndex] ? { _id: levels[levelIndex]._id, name: levels[levelIndex].name } : null,
      finalLevel: levelIndex === levels.length - 1,
      courses: levelCourses.map((course: any) => ({ title: course.title, completed: done.has(`${place.userId}:${course._id}`) })),
      ready: levelCourses.length > 0 && completedCourses.length === levelCourses.length,
    };
  }

  private async structure(programmeId: Types.ObjectId) {
    const programme = await this.programmeModel.findById(programmeId).select('title levels certificateType').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    const levels = [...(programme.levels ?? [])].sort((a: any, b: any) => a.order - b.order);
    const courses = await this.courseModel.find({ programmeId, isPublished: true }).select('title programmeLevelId').lean().exec();
    return { programme, levels, courses };
  }

  private async load(user: AuthUser, placeId: string) {
    const place = await this.placeModel.findById(placeId).lean().exec();
    if (!place) throw new NotFoundException('This learner is not in a programme.');
    if (place.cohortId) await this.cohortAccess.assertCohort(user, place.cohortId);
    else await this.assertProgramme(user, place.programmeId.toString());
    const { programme, levels, courses } = await this.structure(place.programmeId);
    const completed = await this.enrollmentModel.find({ userId: place.userId, courseId: { $in: courses.map((course: any) => course._id) }, status: 'COMPLETED' }).select('userId courseId').lean().exec();
    const done = new Set(completed.map((item: any) => `${item.userId}:${item.courseId}`));
    return { place, programme, levels, courses, done };
  }

  private async assertProgramme(user: AuthUser, programmeId: string) {
    if (this.access.isAdmin(user)) return;
    const coordinated = (await this.access.coordinatedProgrammeIds(user)).map((id) => id.toString());
    if (!coordinated.includes(programmeId)) throw new ForbiddenException("You don't coordinate this programme.");
  }
}
