import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Skill, SkillDocument } from './skill.schema';
import { CreateSkillDto, UpdateSkillDto } from './skills.dto';

@Injectable()
export class SkillsService {
    constructor(
        @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    ) {}

    findAll(): Promise<SkillDocument[]> {
        return this.skillModel
            .find()
            .populate('impliesSkills', 'name category')
            .sort({ category: 1, name: 1 })
            .exec();
    }

    async findOne(id: string): Promise<SkillDocument> {
        const skill = await this.skillModel
            .findById(id)
            .populate('impliesSkills', 'name category')
            .exec();
        if (!skill) throw new NotFoundException(`Skill ${id} not found`);
        return skill;
    }

    async findManyByIds(ids: string[]): Promise<SkillDocument[]> {
        return this.skillModel
            .find({ _id: { $in: ids } })
            .populate('impliesSkills', 'name category')
            .exec();
    }

    create(dto: CreateSkillDto): Promise<SkillDocument> {
        return this.skillModel.create({
            ...dto,
            impliesSkills: [],
        });
    }

    async update(id: string, dto: UpdateSkillDto): Promise<SkillDocument> {
        const skill = await this.skillModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .populate('impliesSkills', 'name category')
            .exec();
        if (!skill) throw new NotFoundException(`Skill ${id} not found`);
        return skill;
    }

    /**
     * Validates that setting `impliesSkills` for `skillId` will not introduce a cycle.
     * Uses DFS from candidate implied skills to ensure none can reach `skillId`.
     */
    async validateNoCycle(skillId: string, candidateImpliedIds: string[]): Promise<void> {
        const normalizedSkillId = skillId.toString();

        if (candidateImpliedIds.some((id) => id.toString() === normalizedSkillId)) {
            throw new BadRequestException('A skill cannot imply itself.');
        }

        // Load all skills from DB to construct the current implication graph
        const allSkills = await this.skillModel.find().lean().exec();
        const adj = new Map<string, string[]>();

        for (const s of allSkills) {
            const sId = s._id.toString();
            const implied = (s.impliesSkills ?? []).map((id: any) => id.toString());
            adj.set(sId, implied);
        }

        // Override the target skill's outgoing edges with the candidate edges
        adj.set(normalizedSkillId, candidateImpliedIds.map((id) => id.toString()));

        // Run DFS from each candidate implied skill to see if we can reach skillId
        for (const startId of candidateImpliedIds) {
            const visited = new Set<string>();
            const stack = [startId.toString()];

            while (stack.length > 0) {
                const curr = stack.pop()!;
                if (curr === normalizedSkillId) {
                    const targetSkill = allSkills.find((s) => s._id.toString() === startId);
                    throw new BadRequestException(
                        `Circular dependency detected: skill "${targetSkill?.name ?? startId}" already implies this skill directly or indirectly.`,
                    );
                }

                if (!visited.has(curr)) {
                    visited.add(curr);
                    const neighbors = adj.get(curr) ?? [];
                    for (const n of neighbors) {
                        if (!visited.has(n)) {
                            stack.push(n);
                        }
                    }
                }
            }
        }
    }

    /**
     * Updates impliesSkills for a skill after verifying cycle safety.
     */
    async updateRelationships(
        skillId: string,
        impliesSkills: string[],
    ): Promise<SkillDocument> {
        const skill = await this.skillModel.findById(skillId).exec();
        if (!skill) throw new NotFoundException(`Skill ${skillId} not found`);

        // Validate cycle
        await this.validateNoCycle(skillId, impliesSkills);

        skill.impliesSkills = impliesSkills.map((id) => new Types.ObjectId(id));
        await skill.save();

        return this.findOne(skillId);
    }

    /**
     * Given a list of directly mastered skill IDs, computes the full effective
     * set of mastered skill IDs by transitively traversing impliesSkills.
     * Guaranteed to terminate and be cycle-safe at runtime.
     */
    async getEffectiveSkills(
        directSkillIds: (string | Types.ObjectId)[],
    ): Promise<Set<string>> {
        const effective = new Set<string>();
        if (!directSkillIds || directSkillIds.length === 0) return effective;

        // Load all skills from DB
        const allSkills = await this.skillModel.find().lean().exec();
        const skillMap = new Map<string, string[]>();

        for (const s of allSkills) {
            const sId = s._id.toString();
            const implied = (s.impliesSkills ?? []).map((id: any) => id.toString());
            skillMap.set(sId, implied);
        }

        const visit = (id: string) => {
            if (effective.has(id)) return;
            effective.add(id);
            const implied = skillMap.get(id) ?? [];
            for (const nextId of implied) {
                visit(nextId);
            }
        };

        for (const rawId of directSkillIds) {
            visit(rawId.toString());
        }

        return effective;
    }

    async remove(id: string): Promise<void> {
        const result = await this.skillModel.findByIdAndDelete(id).exec();
        if (!result) throw new NotFoundException(`Skill ${id} not found`);

        // Remove references from other skills' impliesSkills
        await this.skillModel.updateMany(
            { impliesSkills: new Types.ObjectId(id) },
            { $pull: { impliesSkills: new Types.ObjectId(id) } as any },
        );
    }
}
