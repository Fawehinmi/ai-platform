import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { AuthUser } from '../auth/auth-user';
import { ReorderEntryDto } from '../common/common.dto';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Programme } from '../programmes/programme.schema';
import { Section } from '../sections/section.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { Course, CourseDocument } from './course.schema';
import { CoursePlacementDto, CourseListQueryDto, CreateCourseDto, UpdateCourseDto } from './courses.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];

@Injectable()
export class CoursesService {
  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly levelsService: LearnerLevelsService,
    private readonly access: CourseAccessService,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  /** Adds the related names a course page needs. Learners don't get instructor emails. */
  private withDetails(query: any, forStaff = true): any {
    return query
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .populate('programmeId', 'title slug levels')
      .populate('instructors', forStaff ? 'firstName lastName email' : 'firstName lastName');
  }

  // ---------------------------------------------------------------- Staff

  /** Courses the user can work on: all for admins, assigned for instructors, programme courses for coordinators. */
  async listForStaff(user: AuthUser, query: CourseListQueryDto) {
    const filter: Record<string, unknown> = { ...(await this.access.manageableCoursesFilter(user)) };
    if (query.levelId) filter.levelId = oid(query.levelId);
    if (query.programmeId) filter.programmeId = oid(query.programmeId);
    return this.withDetails(this.courseModel.find(filter as any)).sort({ order: 1 }).lean().exec();
  }

  /** One course, with the viewer's access level so the page can show the right controls. */
  async findOneForStaff(user: AuthUser, id: string) {
    const viewerAccess = await this.access.assertCourse(user, id, 'instructor');
    const course = await this.withDetails(this.courseModel.findById(id)).lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    return { ...course, viewerAccess };
  }

  async create(user: AuthUser, dto: CreateCourseDto) {
    const isAdmin = this.access.isAdmin(user);
    const isCoordinator = user.roles.includes(UserRole.COORDINATOR);
    const isInstructor = user.roles.includes(UserRole.INSTRUCTOR);

    if (!isAdmin && !isCoordinator && !isInstructor) {
      throw new ForbiddenException('You do not have permission to create courses.');
    }
    if ((dto.price ?? 0) > 0 && !isAdmin && !isCoordinator) {
      throw new ForbiddenException('Only an admin or a programme coordinator can set a price.');
    }
    if (!isAdmin && !isInstructor && !dto.programmeId) {
      throw new BadRequestException('Choose one of your programmes for this course.');
    }

    const level = await this.levelsService.findOne(dto.levelId);
    if (!level.isActive) throw new BadRequestException('That difficulty is inactive. Choose an active one.');

    if (dto.programmeId) {
      await this.checkPlacement(user, dto.programmeId, dto.programmeLevelId ?? null);
    } else if (dto.programmeLevelId) {
      throw new BadRequestException('Choose a programme for that level.');
    }

    const course = await this.courseModel.create({
      levelId: oid(dto.levelId),
      title: dto.title.trim(),
      description: dto.description?.trim(),
      thumbnail: dto.thumbnail,
      order: dto.order ?? 1,
      price: dto.price ?? 0,
      requiredSkills: (dto.requiredSkills ?? []).map(oid),
      grantedSkills: (dto.grantedSkills ?? []).map(oid),
      programmeId: dto.programmeId ? oid(dto.programmeId) : null,
      programmeLevelId: dto.programmeId && dto.programmeLevelId ? oid(dto.programmeLevelId) : null,
      instructors: isInstructor && !isAdmin ? [oid(user.sub)] : [],
      createdBy: oid(user.sub),
      isPublished: false,
    });
    return this.findOneForStaff(user, course._id.toString());
  }

  async update(user: AuthUser, id: string, dto: UpdateCourseDto) {
    const access = await this.access.assertCourse(user, id, 'instructor');
    if (access === 'instructor' && (dto.price !== undefined || dto.isPublished !== undefined || dto.programmeOnly !== undefined)) {
      throw new ForbiddenException("Only an admin or this programme's coordinator can change the price or publish the course.");
    }

    const existing = await this.courseModel.findById(id).select('levelId').lean().exec();
    if (!existing) throw new NotFoundException('This course does not exist.');

    const update: Record<string, unknown> = { ...dto };
    if (dto.levelId) {
      if (dto.levelId !== existing.levelId?.toString()) {
        const level = await this.levelsService.findOne(dto.levelId);
        if (!level.isActive) throw new BadRequestException('That difficulty is inactive. Choose an active one.');
      }
      update.levelId = oid(dto.levelId);
    }
    if (dto.title) update.title = dto.title.trim();
    if (dto.requiredSkills) update.requiredSkills = dto.requiredSkills.map(oid);
    if (dto.grantedSkills) update.grantedSkills = dto.grantedSkills.map(oid);
    if (dto.isPublished === true) await this.assertPublishable(id);

    await this.courseModel.updateOne({ _id: oid(id) }, { $set: update }, { runValidators: true }).exec();
    return this.findOneForStaff(user, id);
  }

  async togglePublish(user: AuthUser, id: string) {
    await this.access.assertCourse(user, id, 'coordinator');
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    if (!course.isPublished) await this.assertPublishable(id);
    course.isPublished = !course.isPublished;
    await course.save();
    return this.findOneForStaff(user, id);
  }

  async setInstructors(user: AuthUser, id: string, userIds: string[]) {
    await this.access.assertCourse(user, id, 'coordinator');
    const unique = Array.from(new Set(userIds));
    const valid = await this.userModel
      .countDocuments({ _id: { $in: unique.map((userId) => oid(userId)) }, roles: UserRole.INSTRUCTOR, isActive: { $ne: false } })
      .exec();
    if (valid !== unique.length) {
      throw new BadRequestException('Everyone you choose must be active and have the Instructor role.');
    }
    await this.courseModel.updateOne({ _id: oid(id) }, { $set: { instructors: unique.map((userId) => oid(userId)) } }).exec();
    return this.findOneForStaff(user, id);
  }

  /** Moves the course into a programme level, or makes it a standalone course. */
  async setPlacement(user: AuthUser, id: string, dto: CoursePlacementDto) {
    const course = await this.courseModel.findById(id).select('programmeId').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    if (!this.access.isAdmin(user)) {
      if (!course.programmeId || !(await this.access.canCoordinateProgramme(user, course.programmeId))) {
        throw new ForbiddenException("Only an admin or this programme's coordinator can move the course.");
      }
    }

    if (dto.programmeId) {
      await this.checkPlacement(user, dto.programmeId, dto.programmeLevelId ?? null);
    } else if (dto.programmeLevelId) {
      throw new BadRequestException('Choose a programme for that level.');
    }

    await this.courseModel
      .updateOne(
        { _id: oid(id) },
        {
          $set: {
            programmeId: dto.programmeId ? oid(dto.programmeId) : null,
            programmeLevelId: dto.programmeId && dto.programmeLevelId ? oid(dto.programmeLevelId) : null,
          },
        },
      )
      .exec();
    // Returned without an access check: a coordinator may have just moved it out of their programme.
    return this.withDetails(this.courseModel.findById(id)).lean().exec();
  }

  /**
   * Deletes a course and all of its content. Courses with enrolled learners can't be
   * deleted, so learner progress and payment history are never lost. Unpublish instead.
   */
  async remove(user: AuthUser, id: string): Promise<void> {
    await this.access.assertCourse(user, id, 'admin');
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    const learners = await this.enrollmentModel.countDocuments({ courseId: course._id }).exec();
    if (learners > 0) {
      throw new BadRequestException(
        `${learners} learner${learners === 1 ? ' is' : 's are'} enrolled in this course. Unpublish it instead, so their progress and payment records are kept.`,
      );
    }

    const assessments = await this.assessmentModel.find({ courseId: course._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.deleteMany({ courseId: course._id }).exec();
    await this.sectionModel.deleteMany({ courseId: course._id }).exec();
    await this.courseModel.findByIdAndDelete(id).exec();
  }

  async reorder(items: ReorderEntryDto[]): Promise<void> {
    await this.courseModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadThumbnail(user: AuthUser, courseId: string, file: Express.Multer.File) {
    await this.access.assertCourse(user, courseId, 'instructor');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: 'image', folder: `ai-bbi/courses/${courseId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    await this.courseModel.updateOne({ _id: oid(courseId) }, { $set: { thumbnail: uploadResult.secure_url } }).exec();
    return this.findOneForStaff(user, courseId);
  }

  // ---------------------------------------------------------------- Learners

  async findPublished(levelId?: string) {
    const filter: Record<string, unknown> = { isPublished: true };
    if (levelId) filter.levelId = oid(levelId);
    return this.withDetails(this.courseModel.find(filter as any), false).sort({ order: 1 }).exec();
  }

  /**
   * A course a learner may open: any published course, or an unpublished one they are
   * already enrolled in. Staff can open any course.
   */
  async findForLearner(id: string, userId: string, roles?: readonly string[]) {
    const course = await this.withDetails(this.courseModel.findById(id), false).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (course.isPublished || hasAnyRole(roles, STAFF_ROLES)) return course;

    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: course._id });
    if (!enrolled) throw new NotFoundException('This course is not available.');
    return course;
  }

  // ---------------------------------------------------------------- Helpers

  private async checkPlacement(user: AuthUser, programmeId: string, programmeLevelId: string | null): Promise<void> {
    const programme = await this.programmeModel.findById(programmeId).select('levels').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    if (!(await this.access.canCoordinateProgramme(user, programmeId))) {
      throw new ForbiddenException("You don't coordinate this programme.");
    }
    if (programmeLevelId && !(programme.levels ?? []).some((level: any) => level._id.toString() === programmeLevelId)) {
      throw new BadRequestException("That level isn't part of the programme.");
    }
  }

  private async assertPublishable(courseId: string): Promise<void> {
    const published = await this.lessonModel.countDocuments({ courseId: oid(courseId), isPublished: true }).exec();
    if (published === 0) {
      throw new BadRequestException('Publish at least one lesson before publishing the course.');
    }
  }
}
