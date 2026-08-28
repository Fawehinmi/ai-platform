import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { SkillsService } from './skills.service';
import { Skill } from './skill.schema';

describe('SkillHierarchy & Cycle Detection', () => {
    let service: SkillsService;
    let mockSkillModel: any;

    const skillAId = new Types.ObjectId().toString(); // python-advanced
    const skillBId = new Types.ObjectId().toString(); // python-intermediate
    const skillCId = new Types.ObjectId().toString(); // python-basics

    const mockSkillsStore = [
        {
            _id: new Types.ObjectId(skillAId),
            name: 'Python Advanced',
            category: 'Programming',
            impliesSkills: [new Types.ObjectId(skillBId)],
        },
        {
            _id: new Types.ObjectId(skillBId),
            name: 'Python Intermediate',
            category: 'Programming',
            impliesSkills: [new Types.ObjectId(skillCId)],
        },
        {
            _id: new Types.ObjectId(skillCId),
            name: 'Python Basics',
            category: 'Programming',
            impliesSkills: [],
        },
    ];

    beforeEach(async () => {
        mockSkillModel = {
            find: jest.fn().mockReturnValue({
                lean: jest.fn().mockReturnValue({
                    exec: jest.fn().mockResolvedValue(mockSkillsStore),
                }),
                populate: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                exec: jest.fn().mockResolvedValue(mockSkillsStore),
            }),
            findById: jest.fn().mockImplementation((id: string) => {
                const found = mockSkillsStore.find((s) => s._id.toString() === id.toString());
                if (!found) return { exec: jest.fn().mockResolvedValue(null) };
                return {
                    ...found,
                    save: jest.fn().mockResolvedValue(found),
                    exec: jest.fn().mockResolvedValue(found),
                };
            }),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                SkillsService,
                {
                    provide: getModelToken(Skill.name),
                    useValue: mockSkillModel,
                },
            ],
        }).compile();

        service = module.get<SkillsService>(SkillsService);
    });

    describe('getEffectiveSkills', () => {
        it('should transitively expand skills (A implies B, B implies C -> [A] expands to {A, B, C})', async () => {
            const effective = await service.getEffectiveSkills([skillAId]);

            expect(effective.has(skillAId)).toBe(true);
            expect(effective.has(skillBId)).toBe(true);
            expect(effective.has(skillCId)).toBe(true);
            expect(effective.size).toBe(3);
        });

        it('should return only C and its implies for [C]', async () => {
            const effective = await service.getEffectiveSkills([skillCId]);

            expect(effective.has(skillCId)).toBe(true);
            expect(effective.has(skillAId)).toBe(false);
            expect(effective.has(skillBId)).toBe(false);
            expect(effective.size).toBe(1);
        });
    });

    describe('validateNoCycle', () => {
        it('should reject a skill implying itself', async () => {
            await expect(service.validateNoCycle(skillAId, [skillAId])).rejects.toThrow(
                BadRequestException,
            );
        });

        it('should reject a cycle (C trying to imply A when A implies B implies C)', async () => {
            await expect(service.validateNoCycle(skillCId, [skillAId])).rejects.toThrow(
                BadRequestException,
            );
        });

        it('should allow valid DAG edges without cycles', async () => {
            const skillDId = new Types.ObjectId().toString();
            await expect(service.validateNoCycle(skillAId, [skillBId, skillDId])).resolves.not.toThrow();
        });
    });
});
