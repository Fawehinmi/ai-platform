import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Course, CourseDocument } from './course.schema';
import { Section } from '../sections/section.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Assessment } from '../assessments/assessment.schema';
import { CreateCourseDto, UpdateCourseDto, ReorderItemDto } from './courses.dto';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';

@Injectable()
export class CoursesService {
    constructor(
        @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
        @InjectModel(Section.name) private readonly sectionModel: Model<any>,
        @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
        @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
        private readonly levelsService: LearnerLevelsService,
        private readonly configService: ConfigService,
    ) {
        cloudinary.config({
            cloud_name: this.configService.get<string>('cloudinary.cloudName'),
            api_key: this.configService.get<string>('cloudinary.apiKey'),
            api_secret: this.configService.get<string>('cloudinary.apiSecret'),
        });
    }

    async findAll(levelId?: string): Promise<CourseDocument[]> {
        const filter: Record<string, any> = {};
        if (levelId) {
            if (!Types.ObjectId.isValid(levelId)) {
                throw new BadRequestException('Invalid levelId');
            }
            filter.levelId = new Types.ObjectId(levelId) as any;
        }
        return this.courseModel
            .find(filter)
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .sort({ order: 1 })
            .exec();
    }

    async findOne(id: string): Promise<CourseDocument> {
        const course = await this.courseModel
            .findById(id)
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec();
        if (!course) throw new NotFoundException(`Course ${id} not found`);
        return course;
    }

    async findPublished(levelId?: string): Promise<CourseDocument[]> {
        const filter: Record<string, any> = { isPublished: true };
        if (levelId) {
            if (!Types.ObjectId.isValid(levelId)) {
                throw new BadRequestException('Invalid levelId');
            }
            filter.levelId = new Types.ObjectId(levelId) as any;
        }
        return this.courseModel
            .find(filter)
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .sort({ order: 1 })
            .exec();
    }

    async findOnePublished(id: string): Promise<CourseDocument> {
        const course = await this.courseModel
            .findOne({ _id: new Types.ObjectId(id), isPublished: true })
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec();
        if (!course) throw new NotFoundException(`Course ${id} not found or not published`);
        return course;
    }

    async create(dto: CreateCourseDto): Promise<CourseDocument> {
        // Validate levelId references an active LearnerLevel
        const level = await this.levelsService.findOne(dto.levelId);
        if (!level.isActive) {
            throw new BadRequestException('LearnerLevel is not active');
        }
        const course = new this.courseModel({
            ...dto,
            levelId: new Types.ObjectId(dto.levelId),
            requiredSkills: (dto.requiredSkills ?? []).map((id) => new Types.ObjectId(id)),
            grantedSkills: (dto.grantedSkills ?? []).map((id) => new Types.ObjectId(id)),
        });
        await course.save();
        return this.courseModel
            .findById(course._id)
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec() as any;
    }

    async update(id: string, dto: UpdateCourseDto): Promise<CourseDocument> {
        const updateData: Record<string, any> = { ...dto };
        if (dto.levelId) {
            const level = await this.levelsService.findOne(dto.levelId);
            if (!level.isActive) throw new BadRequestException('LearnerLevel is not active');
            updateData.levelId = new Types.ObjectId(dto.levelId) as any;
        }
        if (dto.requiredSkills) {
            updateData.requiredSkills = dto.requiredSkills.map((id) => new Types.ObjectId(id));
        }
        if (dto.grantedSkills) {
            updateData.grantedSkills = dto.grantedSkills.map((id) => new Types.ObjectId(id));
        }
        const course = await this.courseModel
            .findByIdAndUpdate(id, { $set: updateData }, { new: true, runValidators: true })
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec();
        if (!course) throw new NotFoundException(`Course ${id} not found`);
        return course;
    }

    async remove(id: string): Promise<void> {
        const course = await this.courseModel.findById(id).exec();
        if (!course) throw new NotFoundException(`Course ${id} not found`);

        // Cascade: lessons → assessments
        const lessons = await this.lessonModel.find({ courseId: new Types.ObjectId(id) as any }).exec();
        const lessonIds = lessons.map((l: any) => l._id);

        // Delete assessments linked to these lessons
        if (lessonIds.length) {
            await this.assessmentModel.deleteMany({ lessonId: { $in: lessonIds } }).exec();
        }
        // Delete all lessons in course
        await this.lessonModel.deleteMany({ courseId: new Types.ObjectId(id) as any }).exec();
        // Delete all sections in course
        await this.sectionModel.deleteMany({ courseId: new Types.ObjectId(id) as any }).exec();
        // Delete the course
        await this.courseModel.findByIdAndDelete(id).exec();
    }

    async togglePublish(id: string): Promise<CourseDocument> {
        const course = await this.courseModel.findById(id).exec();
        if (!course) throw new NotFoundException(`Course ${id} not found`);
        course.isPublished = !course.isPublished;
        await course.save();
        return this.courseModel
            .findById(id)
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec() as any;
    }

    async reorder(items: ReorderItemDto[]): Promise<void> {
        const bulkOps = items.map(({ id, order }) => ({
            updateOne: {
                filter: { _id: new Types.ObjectId(id) } as any,
                update: { $set: { order } },
            },
        }));
        await this.courseModel.bulkWrite(bulkOps as any);
    }

    async uploadThumbnail(
        courseId: string,
        file: Express.Multer.File,
    ): Promise<CourseDocument> {
        const course = await this.courseModel.findById(courseId).exec();
        if (!course) throw new NotFoundException(`Course ${courseId} not found`);

        const uploadResult = await new Promise<any>((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                {
                    resource_type: 'image',
                    folder: `aiwiz/courses/${courseId}`,
                },
                (error, result) => {
                    if (error) return reject(error);
                    resolve(result);
                },
            );
            uploadStream.end(file.buffer);
        });

        const updated = await this.courseModel
            .findByIdAndUpdate(courseId, { $set: { thumbnail: uploadResult.secure_url } }, { new: true })
            .populate('levelId', 'name')
            .exec();
            
        return updated as any;
    }
}
