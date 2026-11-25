import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course } from '../courses/course.schema';
import { LearnerLevel, LearnerLevelDocument } from './learner-level.schema';
import { CreateLearnerLevelDto, UpdateLearnerLevelDto } from './learner-levels.dto';

@Injectable()
export class LearnerLevelsService {
  constructor(
    @InjectModel(LearnerLevel.name) private readonly levelModel: Model<LearnerLevelDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
  ) {}

  findAll(): Promise<LearnerLevelDocument[]> {
    return this.levelModel.find().sort({ order: 1 }).exec();
  }

  findAllActive(): Promise<LearnerLevelDocument[]> {
    return this.levelModel.find({ isActive: true }).sort({ order: 1 }).exec();
  }

  async findOne(id: string): Promise<LearnerLevelDocument> {
    const level = await this.levelModel.findById(id).exec();
    if (!level) throw new NotFoundException('This level does not exist.');
    return level;
  }

  create(dto: CreateLearnerLevelDto): Promise<LearnerLevelDocument> {
    return this.levelModel.create(dto);
  }

  async update(id: string, dto: UpdateLearnerLevelDto): Promise<LearnerLevelDocument> {
    const level = await this.levelModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!level) throw new NotFoundException('This level does not exist.');
    return level;
  }

  /** A level that courses still use can't be deleted. */
  async remove(id: string): Promise<void> {
    const inUse = await this.courseModel.countDocuments({ levelId: new Types.ObjectId(id) }).exec();
    if (inUse > 0) {
      throw new BadRequestException(
        `${inUse} course${inUse === 1 ? ' uses' : 's use'} this level. Move ${inUse === 1 ? 'it' : 'them'} to another level before deleting it.`,
      );
    }
    const result = await this.levelModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This level does not exist.');
  }
}
