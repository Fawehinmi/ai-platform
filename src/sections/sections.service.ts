import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Section, SectionDocument } from './section.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Assessment } from '../assessments/assessment.schema';
import { CreateSectionDto, UpdateSectionDto, ReorderItemDto } from './sections.dto';

@Injectable()
export class SectionsService {
    constructor(
        @InjectModel(Section.name) private readonly sectionModel: Model<SectionDocument>,
        @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
        @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    ) {}

    async findByCourse(courseId: string): Promise<SectionDocument[]> {
        return this.sectionModel
            .find({ courseId: new Types.ObjectId(courseId) as any })
            .sort({ order: 1 })
            .exec();
    }

    async create(courseId: string, dto: CreateSectionDto): Promise<SectionDocument> {
        return this.sectionModel.create({
            ...dto,
            courseId: new Types.ObjectId(courseId) as any,
        });
    }

    async update(id: string, dto: UpdateSectionDto): Promise<SectionDocument> {
        const section = await this.sectionModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .exec();
        if (!section) throw new NotFoundException(`Section ${id} not found`);
        return section;
    }

    async remove(id: string): Promise<void> {
        const section = await this.sectionModel.findById(id).exec();
        if (!section) throw new NotFoundException(`Section ${id} not found`);

        // Cascade: find lessons → delete assessments → delete lessons
        const lessons = await this.lessonModel
            .find({ sectionId: new Types.ObjectId(id) as any })
            .exec();
        const lessonIds = lessons.map((l: any) => l._id);

        if (lessonIds.length) {
            await this.assessmentModel.deleteMany({ lessonId: { $in: lessonIds } }).exec();
        }
        await this.lessonModel.deleteMany({ sectionId: new Types.ObjectId(id) as any }).exec();
        await this.sectionModel.findByIdAndDelete(id).exec();
    }

    async reorder(courseId: string, items: ReorderItemDto[]): Promise<void> {
        const bulkOps = items.map(({ id, order }) => ({
            updateOne: {
                filter: {
                    _id: new Types.ObjectId(id),
                    courseId: new Types.ObjectId(courseId),
                } as any,
                update: { $set: { order } },
            },
        }));
        await this.sectionModel.bulkWrite(bulkOps as any);
    }
}
