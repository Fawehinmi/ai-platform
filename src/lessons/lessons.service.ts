import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { ReorderEntryDto } from '../common/common.dto';
import { Enrollment } from '../enrollments/enrollment.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { Lesson, LessonDocument } from './lesson.schema';
import { CreateLessonDto, UpdateLessonDto } from './lessons.dto';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const CONTENT_FIELDS = ['videoUrl', 'textContent', 'fileUrl'];

@Injectable()
export class LessonsService {
  constructor(
    @InjectModel(Lesson.name) private readonly lessonModel: Model<LessonDocument>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  // ---------------------------------------------------------------- Staff (access is checked in the controller)

  async findBySection(sectionId: string): Promise<LessonDocument[]> {
    return this.lessonModel.find({ sectionId: oid(sectionId) }).sort({ order: 1 }).exec();
  }

  async findOne(id: string): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  async create(sectionId: string, courseId: string, dto: CreateLessonDto): Promise<LessonDocument> {
    return this.lessonModel.create({
      ...dto,
      sectionId: oid(sectionId),
      courseId: oid(courseId),
    });
  }

  async update(id: string, dto: UpdateLessonDto): Promise<LessonDocument> {
    if (dto.isPublished === true) {
      const existing = await this.lessonModel.findById(id).exec();
      if (!existing) throw new NotFoundException('This lesson does not exist.');
      const hasContent = [
        dto.videoUrl ?? existing.videoUrl,
        dto.textContent ?? existing.textContent,
        dto.fileUrl ?? existing.fileUrl,
      ].some((value) => typeof value === 'string' && value.trim() !== '');
      if (!hasContent) {
        throw new BadRequestException('Add content to the lesson before publishing it.');
      }
    }
    const lesson = await this.lessonModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  /** Deletes the lesson with its quiz, the quiz's questions and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const assessments = await this.assessmentModel.find({ lessonId: lesson._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.findByIdAndDelete(id).exec();
  }

  async reorder(sectionId: string, items: ReorderEntryDto[]): Promise<void> {
    await this.lessonModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id), sectionId: oid(sectionId) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadFile(lessonId: string, file: Express.Multer.File, fileType: 'video' | 'file'): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(lessonId).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: fileType === 'video' ? 'video' : 'raw', folder: `ai-bbi/lessons/${lessonId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    const updateData =
      fileType === 'video'
        ? { videoUrl: uploadResult.secure_url, videoDuration: Math.round(uploadResult.duration ?? 0) }
        : { fileUrl: uploadResult.secure_url };

    const updated = await this.lessonModel.findByIdAndUpdate(lessonId, { $set: updateData }, { new: true }).exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /**
   * Published lessons of a module. Content (video, text, file) is only included for
   * enrolled learners, free preview lessons, and staff.
   */
  async findPublishedForLearner(sectionId: string, userId: string, roles?: readonly string[]) {
    const lessons = await this.lessonModel.find({ sectionId: oid(sectionId), isPublished: true }).sort({ order: 1 }).lean().exec();
    if (lessons.length === 0) return [];

    const canSeeAll = hasAnyRole(roles, STAFF_ROLES) || (await this.isEnrolled(userId, lessons[0].courseId.toString()));
    return lessons.map((lesson) => (canSeeAll || lesson.isFree ? lesson : this.hideContent(lesson)));
  }

  async findOneForLearner(lessonId: string, userId: string, roles?: readonly string[]) {
    const lesson = await this.lessonModel.findById(lessonId).lean().exec();
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!lesson || (!lesson.isPublished && !staff)) {
      throw new NotFoundException('This lesson is not available.');
    }
    if (staff || lesson.isFree || (await this.isEnrolled(userId, lesson.courseId.toString()))) {
      return lesson;
    }
    return this.hideContent(lesson);
  }

  private async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    return Boolean(await this.enrollmentModel.exists({ userId: oid(userId), courseId: oid(courseId) }));
  }

  /** Removes the lesson content and marks it as locked. */
  private hideContent(lesson: object): Record<string, unknown> {
    const copy: Record<string, unknown> = { ...(lesson as Record<string, unknown>) };
    for (const field of CONTENT_FIELDS) delete copy[field];
    copy.contentLocked = true;
    return copy;
  }
}
