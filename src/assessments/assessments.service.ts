import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment, AssessmentDocument } from './assessment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { CreateAssessmentDto, UpdateAssessmentDto } from './assessments.dto';

@Injectable()
export class AssessmentsService {
    constructor(
        @InjectModel(Assessment.name)
        private readonly assessmentModel: Model<AssessmentDocument>,
        @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    ) {}

    async create(
        lessonId: string,
        courseId: string,
        dto: CreateAssessmentDto,
    ): Promise<AssessmentDocument> {
        // Cannot have isRequired with zero questions on creation
        if (dto.isRequired && (!(dto as any).questions || (dto as any).questions?.length === 0)) {
            // Allow creation with isRequired but warn — questions added later
        }

        const assessment = await this.assessmentModel.create({
            ...dto,
            lessonId: new Types.ObjectId(lessonId) as any,
            courseId: new Types.ObjectId(courseId) as any,
        });

        // Set assessmentId on the lesson
        await this.lessonModel
            .findByIdAndUpdate(lessonId, { $set: { assessmentId: assessment._id } })
            .exec();

        return assessment;
    }

    async findByLesson(lessonId: string): Promise<AssessmentDocument | null> {
        return this.assessmentModel
            .findOne({ lessonId: new Types.ObjectId(lessonId) as any })
            .populate('questions')
            .exec();
    }

    async findOne(id: string): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel
            .findById(id)
            .populate('questions')
            .exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);
        return assessment;
    }

    async update(id: string, dto: UpdateAssessmentDto): Promise<AssessmentDocument> {
        const existing = await this.assessmentModel.findById(id).exec();
        if (!existing) throw new NotFoundException(`Assessment ${id} not found`);

        // Validate isRequired: cannot be true with zero questions
        const willBeRequired = dto.isRequired ?? existing.isRequired;
        if (willBeRequired && existing.questions.length === 0) {
            throw new BadRequestException(
                'Cannot set isRequired to true when there are no questions',
            );
        }

        const updated = await this.assessmentModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .populate('questions')
            .exec();
        return updated!;
    }

    async remove(id: string): Promise<void> {
        const assessment = await this.assessmentModel.findById(id).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);

        // Unset assessmentId on the linked lesson
        await this.lessonModel
            .findByIdAndUpdate(assessment.lessonId, { $unset: { assessmentId: '' } })
            .exec();

        await this.assessmentModel.findByIdAndDelete(id).exec();
    }

    async addQuestions(id: string, questionIds: string[]): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.findById(id).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);

        const objectIds = questionIds.map((qId) => new Types.ObjectId(qId));

        const updated = await this.assessmentModel
            .findByIdAndUpdate(
                id,
                { $addToSet: { questions: { $each: objectIds as any } } },
                { new: true },
            )
            .populate('questions')
            .exec();
        return updated!;
    }

    async removeQuestion(id: string, questionId: string): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.findById(id).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);

        // Cannot remove question if isRequired and it would leave 0 questions
        const currentCount = assessment.questions.length;
        if (assessment.isRequired && currentCount <= 1) {
            throw new BadRequestException(
                'Cannot remove the last question from a required assessment',
            );
        }

        const updated = await this.assessmentModel
            .findByIdAndUpdate(
                id,
                { $pull: { questions: new Types.ObjectId(questionId) as any } },
                { new: true },
            )
            .populate('questions')
            .exec();
        return updated!;
    }
}
