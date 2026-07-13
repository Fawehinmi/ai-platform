import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { ConfigService } from '@nestjs/config';
import { Lesson, LessonDocument } from './lesson.schema';
import { Assessment } from '../assessments/assessment.schema';
import { CreateLessonDto, UpdateLessonDto, ReorderItemDto } from './lessons.dto';

@Injectable()
export class LessonsService {
    constructor(
        @InjectModel(Lesson.name) private readonly lessonModel: Model<LessonDocument>,
        @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
        private readonly configService: ConfigService,
    ) {
        cloudinary.config({
            cloud_name: this.configService.get<string>('cloudinary.cloudName'),
            api_key: this.configService.get<string>('cloudinary.apiKey'),
            api_secret: this.configService.get<string>('cloudinary.apiSecret'),
        });
    }

    async findBySection(sectionId: string): Promise<LessonDocument[]> {
        return this.lessonModel
            .find({ sectionId: new Types.ObjectId(sectionId) as any })
            .sort({ order: 1 })
            .exec();
    }

    async findOne(id: string): Promise<LessonDocument> {
        const lesson = await this.lessonModel.findById(id).exec();
        if (!lesson) throw new NotFoundException(`Lesson ${id} not found`);
        return lesson;
    }

    async create(
        sectionId: string,
        courseId: string,
        dto: CreateLessonDto,
    ): Promise<LessonDocument> {
        return this.lessonModel.create({
            ...dto,
            sectionId: new Types.ObjectId(sectionId) as any,
            courseId: new Types.ObjectId(courseId) as any,
        });
    }

    async update(id: string, dto: UpdateLessonDto): Promise<LessonDocument> {
        // Validate publish rule: cannot publish without content
        if (dto.isPublished === true) {
            const existing = await this.lessonModel.findById(id).exec();
            if (!existing) throw new NotFoundException(`Lesson ${id} not found`);
            const hasContent =
                dto.videoUrl ?? existing.videoUrl ??
                dto.textContent ?? existing.textContent ??
                dto.fileUrl ?? existing.fileUrl;
            if (!hasContent) {
                throw new BadRequestException(
                    'Cannot publish lesson without content (videoUrl, textContent, or fileUrl)',
                );
            }
        }
        const lesson = await this.lessonModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .exec();
        if (!lesson) throw new NotFoundException(`Lesson ${id} not found`);
        return lesson;
    }

    async remove(id: string): Promise<void> {
        const lesson = await this.lessonModel.findById(id).exec();
        if (!lesson) throw new NotFoundException(`Lesson ${id} not found`);

        // Delete linked assessment if any
        if (lesson.assessmentId) {
            await this.assessmentModel
                .findByIdAndDelete(lesson.assessmentId)
                .exec();
        }
        await this.lessonModel.findByIdAndDelete(id).exec();
    }

    async reorder(sectionId: string, items: ReorderItemDto[]): Promise<void> {
        const bulkOps = items.map(({ id, order }) => ({
            updateOne: {
                filter: {
                    _id: new Types.ObjectId(id),
                    sectionId: new Types.ObjectId(sectionId),
                } as any,
                update: { $set: { order } },
            },
        }));
        await this.lessonModel.bulkWrite(bulkOps as any);
    }

    async uploadFile(
        lessonId: string,
        file: Express.Multer.File,
        fileType: 'video' | 'file',
    ): Promise<LessonDocument> {
        const lesson = await this.lessonModel.findById(lessonId).exec();
        if (!lesson) throw new NotFoundException(`Lesson ${lessonId} not found`);

        const resourceType = fileType === 'video' ? 'video' : 'raw';

        // Upload buffer to Cloudinary
        const uploadResult = await new Promise<any>((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                {
                    resource_type: resourceType,
                    folder: `aiwiz/lessons/${lessonId}`,
                },
                (error, result) => {
                    if (error) return reject(error);
                    resolve(result);
                },
            );
            uploadStream.end(file.buffer);
        });

        const updateData: Partial<LessonDocument> =
            fileType === 'video'
                ? { videoUrl: uploadResult.secure_url, videoDuration: Math.round(uploadResult.duration ?? 0) } as any
                : { fileUrl: uploadResult.secure_url } as any;

        const updated = await this.lessonModel
            .findByIdAndUpdate(lessonId, { $set: updateData }, { new: true })
            .exec();
        return updated!;
    }
}
