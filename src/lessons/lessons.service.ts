import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { ReorderEntryDto } from '../common/common.dto';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Section } from '../sections/section.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { toEmbedUrl } from './embed-url';
import { ContentType, Lesson, LessonDocument } from './lesson.schema';
import { CreateLessonDto, LessonAttachmentDto, UpdateLessonAttachmentDto, UpdateLessonDto } from './lessons.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Never sent with a lesson to learners */
const SOLUTION_FIELDS = ['solutionContent', 'solutionUrl'];
/** Left out until the learner may open the lesson */
const CONTENT_FIELDS = ['videoUrl', 'embedUrl', 'textContent', 'fileUrl', 'externalUrl', 'starterUrl', 'attachments'];

function filled(value?: string | null): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

@Injectable()
export class LessonsService {
  constructor(
    @InjectModel(Lesson.name) private readonly lessonModel: Model<LessonDocument>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    private readonly configService: ConfigService,
    private readonly learnerAccess: LearnerAccessService,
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
    const { courseId: _ignored, ...fields } = dto;
    return this.lessonModel.create({
      ...fields,
      embedUrl: filled(fields.embedUrl) ? toEmbedUrl(fields.embedUrl!) : undefined,
      sectionId: oid(sectionId),
      courseId: oid(courseId),
    });
  }

  async update(id: string, dto: UpdateLessonDto): Promise<LessonDocument> {
    const existing = await this.lessonModel.findById(id).exec();
    if (!existing) throw new NotFoundException('This lesson does not exist.');

    const update: Record<string, unknown> = { ...dto };
    if (dto.embedUrl !== undefined) update.embedUrl = filled(dto.embedUrl) ? toEmbedUrl(dto.embedUrl) : '';

    const willBePublished = dto.isPublished ?? existing.isPublished;
    if (willBePublished) {
      const merged = { ...existing.toObject(), ...update } as Lesson;
      const missing = this.missingContent(merged);
      if (missing) throw new BadRequestException(missing);
    }

    const lesson = await this.lessonModel.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true }).exec();
    return lesson!;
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

  async addAttachment(lessonId: string, dto: LessonAttachmentDto): Promise<LessonDocument> {
    const lesson = await this.lessonModel
      .findByIdAndUpdate(lessonId, { $push: { attachments: { ...dto, title: dto.title.trim() } } } as any, { new: true, runValidators: true })
      .exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  async updateAttachment(lessonId: string, attachmentId: string, dto: UpdateLessonAttachmentDto): Promise<LessonDocument> {
    const set: Record<string, unknown> = {};
    if (dto.title !== undefined) set['attachments.$.title'] = dto.title.trim();
    if (dto.kind !== undefined) set['attachments.$.kind'] = dto.kind;
    const lesson = await this.lessonModel
      .findOneAndUpdate({ _id: oid(lessonId), 'attachments._id': oid(attachmentId) } as any, { $set: set }, { new: true })
      .exec();
    if (!lesson) throw new NotFoundException('This file does not exist.');
    return lesson;
  }

  async removeAttachment(lessonId: string, attachmentId: string): Promise<LessonDocument> {
    const lesson = await this.lessonModel
      .findByIdAndUpdate(lessonId, { $pull: { attachments: { _id: oid(attachmentId) } } } as any, { new: true })
      .exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  /** Server-side upload, kept for older screens. New screens upload straight to Cloudinary. */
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
        : { fileUrl: uploadResult.secure_url, fileName: file.originalname };

    const updated = await this.lessonModel.findByIdAndUpdate(lessonId, { $set: updateData }, { new: true }).exec();
    return updated!;
  }

  /** What's missing before a lesson of this type can be published, or null */
  private missingContent(lesson: Lesson): string | null {
    switch (lesson.contentType) {
      case ContentType.VIDEO:
        return filled(lesson.videoUrl) || filled(lesson.embedUrl) ? null : 'Upload a video or add a video link before publishing.';
      case ContentType.TEXT:
        return filled(lesson.textContent) ? null : 'Write the lesson before publishing it.';
      case ContentType.PDF:
      case ContentType.SLIDES:
      case ContentType.FILE:
        return filled(lesson.fileUrl) ? null : 'Upload the file before publishing.';
      case ContentType.LINK:
        return filled(lesson.externalUrl) ? null : 'Add the link before publishing.';
      case ContentType.CODING:
      case ContentType.PROJECT:
        return filled(lesson.textContent) ? null : 'Write the instructions before publishing.';
      case ContentType.LAB:
        return filled(lesson.textContent) || filled(lesson.fileUrl) ? null : 'Add instructions or upload the lab manual before publishing.';
      default:
        return null;
    }
  }

  // ---------------------------------------------------------------- Learners

  /**
   * Published lessons of a module. Content is only included when the learner may open it:
   * enrolled (or free preview), and, for cohort learners, once the module's week has started.
   */
  async findPublishedForLearner(sectionId: string, userId: string, roles?: readonly string[]) {
    const lessons = await this.lessonModel.find({ sectionId: oid(sectionId), isPublished: true }).sort({ order: 1 }).lean().exec();
    if (lessons.length === 0) return [];

    const staff = hasAnyRole(roles, STAFF_ROLES);
    const courseId = lessons[0].courseId.toString();
    const canSeeAll = staff || (await this.learnerAccess.check(userId, courseId)).allowed;
    const section = await this.sectionModel.findById(sectionId).select('weekNumber').lean().exec();
    const opensAt = staff ? null : await this.opensAt(userId, courseId, section?.weekNumber);
    const locked = opensAt !== null && opensAt > new Date();

    return lessons.map((lesson) => {
      const safe = staff ? lesson : this.withoutSolution(lesson);
      if (locked) return { ...this.hideContent(safe), opensAt };
      return canSeeAll || lesson.isFree ? safe : this.hideContent(safe);
    });
  }

  async findOneForLearner(lessonId: string, userId: string, roles?: readonly string[]) {
    const lesson = await this.lessonModel.findById(lessonId).lean().exec();
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!lesson || (!lesson.isPublished && !staff)) throw new NotFoundException('This lesson is not available.');
    if (staff) return lesson;

    const courseId = lesson.courseId.toString();
    const allowed = lesson.isFree || (await this.learnerAccess.check(userId, courseId)).allowed;
    const section = await this.sectionModel.findById(lesson.sectionId).select('weekNumber').lean().exec();
    const opensAt = await this.opensAt(userId, courseId, section?.weekNumber);
    const safe = this.withoutSolution(lesson);

    if (opensAt && opensAt > new Date()) return { ...this.hideContent(safe), opensAt };
    return allowed ? safe : this.hideContent(safe);
  }

  /** A coding exercise's solution, only for learners who may open the lesson */
  async getSolution(lessonId: string, userId: string, roles?: readonly string[]) {
    const lesson = await this.lessonModel.findById(lessonId).select('courseId sectionId isPublished solutionContent solutionUrl').lean().exec();
    if (!lesson || !lesson.isPublished) throw new NotFoundException('This lesson is not available.');

    if (!hasAnyRole(roles, STAFF_ROLES)) {
      const courseId = lesson.courseId.toString();
      if (!(await this.learnerAccess.check(userId, courseId)).allowed) throw new NotFoundException('This lesson is not available.');
      const section = await this.sectionModel.findById(lesson.sectionId).select('weekNumber').lean().exec();
      const opensAt = await this.opensAt(userId, courseId, section?.weekNumber);
      if (opensAt && opensAt > new Date()) throw new BadRequestException('This lesson has not opened yet.');
    }
    if (!filled(lesson.solutionContent) && !filled(lesson.solutionUrl)) {
      throw new NotFoundException('This exercise has no solution to show.');
    }
    return { solutionContent: lesson.solutionContent ?? '', solutionUrl: lesson.solutionUrl ?? '' };
  }

  /** When a module opens for a cohort learner: week 1 on the start date, week N seven days per week later */
  private async opensAt(userId: string, courseId: string, weekNumber?: number | null): Promise<Date | null> {
    if (!weekNumber || weekNumber <= 1) return null;
    const start = await this.learnerAccess.cohortStartFor(userId, courseId);
    return start ? new Date(start.getTime() + (weekNumber - 1) * WEEK_MS) : null;
  }

  private withoutSolution(lesson: object): Record<string, unknown> {
    const copy: Record<string, unknown> = { ...(lesson as Record<string, unknown>) };
    for (const field of SOLUTION_FIELDS) delete copy[field];
    copy.hasSolution = Boolean(filled((lesson as any).solutionContent) || filled((lesson as any).solutionUrl));
    return copy;
  }

  private hideContent(lesson: object): Record<string, unknown> {
    const copy: Record<string, unknown> = { ...(lesson as Record<string, unknown>) };
    for (const field of CONTENT_FIELDS) delete copy[field];
    copy.contentLocked = true;
    return copy;
  }
}
