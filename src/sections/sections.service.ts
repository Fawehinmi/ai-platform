import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Section, SectionDocument } from './section.schema';
import { CreateSectionDto, ReorderItemDto, UpdateSectionDto } from './sections.dto';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class SectionsService {
  constructor(
    @InjectModel(Section.name) private readonly sectionModel: Model<SectionDocument>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
  ) {}

  async findByCourse(courseId: string): Promise<SectionDocument[]> {
    return this.sectionModel.find({ courseId: oid(courseId) }).sort({ order: 1 }).exec();
  }

  async create(courseId: string, dto: CreateSectionDto): Promise<SectionDocument> {
    return this.sectionModel.create({ ...dto, courseId: oid(courseId) });
  }

  async update(id: string, dto: UpdateSectionDto): Promise<SectionDocument> {
    const section = await this.sectionModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!section) throw new NotFoundException('This section does not exist.');
    return section;
  }

  /** Deletes the section with its lessons, their quizzes, quiz questions and attempts. */
  async remove(id: string): Promise<void> {
    const section = await this.sectionModel.findById(id).exec();
    if (!section) throw new NotFoundException('This section does not exist.');

    const lessons = await this.lessonModel.find({ sectionId: section._id }).select('_id').lean().exec();
    const lessonIds = lessons.map((lesson: { _id: Types.ObjectId }) => lesson._id);

    if (lessonIds.length) {
      const assessments = await this.assessmentModel.find({ lessonId: { $in: lessonIds } }).select('_id').lean().exec();
      const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
      if (assessmentIds.length) {
        await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
        await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
        await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
      }
      await this.lessonModel.deleteMany({ _id: { $in: lessonIds } }).exec();
    }
    await this.sectionModel.findByIdAndDelete(id).exec();
  }

  async reorder(courseId: string, items: ReorderItemDto[]): Promise<void> {
    await this.sectionModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id), courseId: oid(courseId) } as any, update: { $set: { order } } },
      })) as any,
    );
  }
}
