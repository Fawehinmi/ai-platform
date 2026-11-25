import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course } from '../courses/course.schema';
import { Skill, SkillDocument } from './skill.schema';
import { CreateSkillDto, UpdateSkillDto } from './skills.dto';

@Injectable()
export class SkillsService {
  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
  ) {}

  findAll(): Promise<SkillDocument[]> {
    return this.skillModel.find().populate('impliesSkills', 'name category').sort({ category: 1, name: 1 }).exec();
  }

  async findOne(id: string): Promise<SkillDocument> {
    const skill = await this.skillModel.findById(id).populate('impliesSkills', 'name category').exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');
    return skill;
  }

  findManyByIds(ids: string[]): Promise<SkillDocument[]> {
    return this.skillModel.find({ _id: { $in: ids } }).populate('impliesSkills', 'name category').exec();
  }

  create(dto: CreateSkillDto): Promise<SkillDocument> {
    return this.skillModel.create({ ...dto, impliesSkills: [] });
  }

  async update(id: string, dto: UpdateSkillDto): Promise<SkillDocument> {
    const skill = await this.skillModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .populate('impliesSkills', 'name category')
      .exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');
    return skill;
  }

  /** Rejects relationships that would create a loop (A includes B includes A). */
  async validateNoCycle(skillId: string, candidateImpliedIds: string[]): Promise<void> {
    const target = skillId.toString();
    if (candidateImpliedIds.some((id) => id.toString() === target)) {
      throw new BadRequestException('A skill cannot include itself.');
    }

    const allSkills = await this.skillModel.find().lean().exec();
    const graph = new Map<string, string[]>();
    for (const skill of allSkills) {
      graph.set(skill._id.toString(), (skill.impliesSkills ?? []).map((id: any) => id.toString()));
    }
    graph.set(target, candidateImpliedIds.map((id) => id.toString()));

    for (const startId of candidateImpliedIds) {
      const visited = new Set<string>();
      const stack = [startId.toString()];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (current === target) {
          const start = allSkills.find((skill) => skill._id.toString() === startId);
          throw new BadRequestException(
            `"${start?.name ?? startId}" already includes this skill, directly or through other skills, so it can't be included here.`,
          );
        }
        if (visited.has(current)) continue;
        visited.add(current);
        for (const next of graph.get(current) ?? []) {
          if (!visited.has(next)) stack.push(next);
        }
      }
    }
  }

  async updateRelationships(skillId: string, impliesSkills: string[]): Promise<SkillDocument> {
    const skill = await this.skillModel.findById(skillId).exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');

    await this.validateNoCycle(skillId, impliesSkills);
    skill.impliesSkills = impliesSkills.map((id) => new Types.ObjectId(id));
    await skill.save();
    return this.findOne(skillId);
  }

  /** Expands mastered skills to everything they include, following the chain. */
  async getEffectiveSkills(directSkillIds: (string | Types.ObjectId)[]): Promise<Set<string>> {
    const effective = new Set<string>();
    if (!directSkillIds?.length) return effective;

    const allSkills = await this.skillModel.find().lean().exec();
    const graph = new Map<string, string[]>();
    for (const skill of allSkills) {
      graph.set(skill._id.toString(), (skill.impliesSkills ?? []).map((id: any) => id.toString()));
    }

    const visit = (id: string) => {
      if (effective.has(id)) return;
      effective.add(id);
      for (const next of graph.get(id) ?? []) visit(next);
    };
    for (const id of directSkillIds) visit(id.toString());
    return effective;
  }

  /** Deletes the skill and removes it from other skills and from every course. */
  async remove(id: string): Promise<void> {
    const result = await this.skillModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This skill does not exist.');

    const skillId = new Types.ObjectId(id);
    await this.skillModel.updateMany({ impliesSkills: skillId }, { $pull: { impliesSkills: skillId } as any }).exec();
    await this.courseModel
      .updateMany(
        { $or: [{ requiredSkills: skillId }, { grantedSkills: skillId }] },
        { $pull: { requiredSkills: skillId, grantedSkills: skillId } as any },
      )
      .exec();
  }
}
