import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Section } from '../sections/section.schema';
import { Course, CourseDocument } from './course.schema';
import { CreateCourseDto, ReorderItemDto, UpdateCourseDto } from './courses.dto';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = ['ADMIN', 'INSTRUCTOR'];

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
    private readonly levelsService: LearnerLevelsService,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  private findPopulated(id: Types.ObjectId | string) {
    return this.courseModel
      .findById(id)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category');
  }

  async findAll(levelId?: string): Promise<CourseDocument[]> {
    const filter: Record<string, unknown> = {};
    if (levelId) filter.levelId = oid(levelId);
    return this.courseModel
      .find(filter)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .sort({ order: 1 })
      .exec();
  }

  async findOne(id: string): Promise<CourseDocument> {
    const course = await this.findPopulated(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    return course;
  }

  async findPublished(levelId?: string): Promise<CourseDocument[]> {
    const filter: Record<string, unknown> = { isPublished: true };
    if (levelId) filter.levelId = oid(levelId);
    return this.courseModel
      .find(filter)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .sort({ order: 1 })
      .exec();
  }

  /**
   * A course a learner may open: any published course, or an unpublished one they
   * are already enrolled in (so unpublishing never locks out paying learners).
   * Admins and instructors can open any course.
   */
  async findForLearner(id: string, userId: string, role?: string): Promise<CourseDocument> {
    const course = await this.findPopulated(id).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (course.isPublished || (role && STAFF_ROLES.includes(role))) return course;

    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: course._id });
    if (!enrolled) throw new NotFoundException('This course is not available.');
    return course;
  }

  async create(dto: CreateCourseDto): Promise<CourseDocument> {
    const level = await this.levelsService.findOne(dto.levelId);
    if (!level.isActive) throw new BadRequestException('That level is inactive. Choose an active level.');

    const course = await this.courseModel.create({
      ...dto,
      levelId: oid(dto.levelId),
      requiredSkills: (dto.requiredSkills ?? []).map(oid),
      grantedSkills: (dto.grantedSkills ?? []).map(oid),
    });
    return (await this.findPopulated(course._id).exec()) as CourseDocument;
  }

  async update(id: string, dto: UpdateCourseDto): Promise<CourseDocument> {
    const existing = await this.courseModel.findById(id).select('levelId').exec();
    if (!existing) throw new NotFoundException('This course does not exist.');

    const updateData: Record<string, unknown> = { ...dto };
    if (dto.levelId) {
      // Only check the level when it actually changes, so courses in a level that was
      // later deactivated can still be edited.
      if (dto.levelId !== existing.levelId?.toString()) {
        const level = await this.levelsService.findOne(dto.levelId);
        if (!level.isActive) throw new BadRequestException('That level is inactive. Choose an active level.');
      }
      updateData.levelId = oid(dto.levelId);
    }
    if (dto.requiredSkills) updateData.requiredSkills = dto.requiredSkills.map(oid);
    if (dto.grantedSkills) updateData.grantedSkills = dto.grantedSkills.map(oid);

    await this.courseModel.findByIdAndUpdate(id, { $set: updateData }, { runValidators: true }).exec();
    return (await this.findPopulated(id).exec()) as CourseDocument;
  }

  /**
   * Deletes a course and all of its content. Courses with enrolled learners can't be
   * deleted, so learner progress and payment history are never lost. Unpublish instead.
   */
  async remove(id: string): Promise<void> {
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

  async togglePublish(id: string): Promise<CourseDocument> {
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    course.isPublished = !course.isPublished;
    await course.save();
    return (await this.findPopulated(id).exec()) as CourseDocument;
  }

  async reorder(items: ReorderItemDto[]): Promise<void> {
    await this.courseModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadThumbnail(courseId: string, file: Express.Multer.File): Promise<CourseDocument> {
    const course = await this.courseModel.findById(courseId).exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: 'image', folder: `ai-bbi/courses/${courseId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    await this.courseModel.findByIdAndUpdate(courseId, { $set: { thumbnail: uploadResult.secure_url } }).exec();
    return (await this.findPopulated(courseId).exec()) as CourseDocument;
  }
}
