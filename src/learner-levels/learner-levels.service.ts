import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LearnerLevel, LearnerLevelDocument } from './learner-level.schema';
import { CreateLearnerLevelDto, UpdateLearnerLevelDto } from './learner-levels.dto';

@Injectable()
export class LearnerLevelsService {
    constructor(
        @InjectModel(LearnerLevel.name)
        private readonly levelModel: Model<LearnerLevelDocument>,
    ) {}

    async findAll(): Promise<LearnerLevelDocument[]> {
        return this.levelModel.find().sort({ order: 1 }).exec();
    }

    async findAllActive(): Promise<LearnerLevelDocument[]> {
        return this.levelModel.find({ isActive: true }).sort({ order: 1 }).exec();
    }

    async findOne(id: string): Promise<LearnerLevelDocument> {
        const level = await this.levelModel.findById(id).exec();
        if (!level) throw new NotFoundException(`LearnerLevel ${id} not found`);
        return level;
    }

    async create(dto: CreateLearnerLevelDto): Promise<LearnerLevelDocument> {
        return this.levelModel.create(dto);
    }

    async update(id: string, dto: UpdateLearnerLevelDto): Promise<LearnerLevelDocument> {
        const level = await this.levelModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .exec();
        if (!level) throw new NotFoundException(`LearnerLevel ${id} not found`);
        return level;
    }

    async remove(id: string): Promise<void> {
        const result = await this.levelModel.findByIdAndDelete(id).exec();
        if (!result) throw new NotFoundException(`LearnerLevel ${id} not found`);
    }
}
