import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { Programme, ProgrammeDocument } from './programme.schema';
import { CreateProgrammeDto, ProgrammeLevelDto, UpdateProgrammeDto, UpdateProgrammeLevelDto } from './programmes.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const PEOPLE = 'firstName lastName email';

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'programme';
}

type CountRow = { _id: Types.ObjectId; count: number };

@Injectable()
export class ProgrammesService {
  constructor(
    @InjectModel(Programme.name) private readonly programmeModel: Model<ProgrammeDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
  ) {}

  // ---------------------------------------------------------------- Staff

  /** Admins see every programme; coordinators see the ones they coordinate. */
  async list(user: AuthUser) {
    const filter = this.access.isAdmin(user) ? {} : { _id: { $in: await this.access.coordinatedProgrammeIds(user) } };
    const programmes = await this.programmeModel.find(filter).populate('coordinators', PEOPLE).sort({ order: 1, title: 1 }).lean().exec();

    const ids = programmes.map((programme) => programme._id);
    const [courseCounts, cohortCounts] = await Promise.all([
      this.courseModel.aggregate<CountRow>([{ $match: { programmeId: { $in: ids } } }, { $group: { _id: '$programmeId', count: { $sum: 1 } } }]),
      this.cohortModel.aggregate<CountRow>([{ $match: { programmeId: { $in: ids } } }, { $group: { _id: '$programmeId', count: { $sum: 1 } } }]),
    ]);
    const courses = new Map(courseCounts.map((row) => [row._id.toString(), row.count]));
    const cohorts = new Map(cohortCounts.map((row) => [row._id.toString(), row.count]));

    return programmes.map((programme) => ({
      ...programme,
      courseCount: courses.get(programme._id.toString()) ?? 0,
      cohortCount: cohorts.get(programme._id.toString()) ?? 0,
    }));
  }

  /** A programme with its courses and cohorts. */
  async findOne(user: AuthUser, id: string) {
    if (!(await this.access.canCoordinateProgramme(user, id))) {
      throw new ForbiddenException("You don't coordinate this programme.");
    }
    const programme = await this.programmeModel.findById(id).populate('coordinators', PEOPLE).lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');

    const [courses, cohorts] = await Promise.all([
      this.courseModel
        .find({ programmeId: programme._id })
        .select('title isPublished price programmeLevelId instructors order thumbnail')
        .populate('instructors', PEOPLE)
        .sort({ order: 1 })
        .lean()
        .exec(),
      this.cohortModel.find({ programmeId: programme._id }).populate('coordinators', PEOPLE).sort({ startDate: -1 }).lean().exec(),
    ]);

    return {
      ...programme,
      levels: [...(programme.levels ?? [])].sort((a, b) => a.order - b.order),
      courses,
      cohorts,
    };
  }

  async create(dto: CreateProgrammeDto) {
    const slug = await this.uniqueSlug(dto.slug ?? slugify(dto.title));
    const programme = await this.programmeModel.create({ ...dto, title: dto.title.trim(), slug });
    return programme.toObject();
  }

  async update(id: string, dto: UpdateProgrammeDto) {
    const existing = await this.programmeModel.findById(id).select('slug').lean().exec();
    if (!existing) throw new NotFoundException('This programme does not exist.');

    const update: Record<string, unknown> = { ...dto };
    if (dto.slug && dto.slug !== existing.slug) update.slug = await this.uniqueSlug(dto.slug, existing._id);
    if (dto.title) update.title = dto.title.trim();

    const programme = await this.programmeModel.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true }).lean().exec();
    return programme!;
  }

  /** Only empty programmes can be deleted. */
  async remove(id: string): Promise<void> {
    const programme = await this.programmeModel.findById(id).select('_id').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');

    const [courses, cohorts] = await Promise.all([
      this.courseModel.countDocuments({ programmeId: programme._id }).exec(),
      this.cohortModel.countDocuments({ programmeId: programme._id }).exec(),
    ]);
    if (courses > 0 || cohorts > 0) {
      throw new BadRequestException(
        `This programme still has ${courses} course${courses === 1 ? '' : 's'} and ${cohorts} cohort${cohorts === 1 ? '' : 's'}. Move or delete them first, or unpublish the programme instead.`,
      );
    }
    await this.programmeModel.findByIdAndDelete(id).exec();
  }

  async togglePublish(id: string) {
    const programme = await this.programmeModel.findById(id).exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    if (!programme.isPublished && !programme.summary.trim()) {
      throw new BadRequestException('Add a short summary before publishing the programme.');
    }
    programme.isPublished = !programme.isPublished;
    await programme.save();
    return programme.toObject();
  }

  async setCoordinators(id: string, userIds: string[]) {
    const unique = Array.from(new Set(userIds));
    const valid = await this.userModel
      .countDocuments({ _id: { $in: unique.map((userId) => oid(userId)) }, roles: UserRole.COORDINATOR, isActive: { $ne: false } })
      .exec();
    if (valid !== unique.length) {
      throw new BadRequestException('Everyone you choose must be active and have the Programme coordinator role.');
    }
    const programme = await this.programmeModel
      .findByIdAndUpdate(id, { $set: { coordinators: unique.map((userId) => oid(userId)) } }, { new: true })
      .populate('coordinators', PEOPLE)
      .lean()
      .exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    this.access.clearCache();
    return programme;
  }

  // ---------------------------------------------------------------- Levels

  async addLevel(id: string, dto: ProgrammeLevelDto) {
    const programme = await this.programmeModel.findById(id).select('levels').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');

    const level = {
      _id: new Types.ObjectId(),
      name: dto.name.trim(),
      description: dto.description?.trim() ?? '',
      order: dto.order ?? (programme.levels?.length ?? 0) + 1,
    };
    await this.programmeModel.updateOne({ _id: programme._id }, { $push: { levels: level } } as any).exec();
    return this.levelsOf(id);
  }

  async updateLevel(id: string, levelId: string, dto: UpdateProgrammeLevelDto) {
    const set: Record<string, unknown> = {};
    if (dto.name !== undefined) set['levels.$.name'] = dto.name.trim();
    if (dto.description !== undefined) set['levels.$.description'] = dto.description.trim();
    if (dto.order !== undefined) set['levels.$.order'] = dto.order;

    const result = await this.programmeModel.updateOne({ _id: oid(id), 'levels._id': oid(levelId) } as any, { $set: set }).exec();
    if (result.matchedCount === 0) throw new NotFoundException('This level does not exist.');
    return this.levelsOf(id);
  }

  /** A level that courses still use can't be deleted. */
  async removeLevel(id: string, levelId: string) {
    const inUse = await this.courseModel.countDocuments({ programmeId: oid(id), programmeLevelId: oid(levelId) }).exec();
    if (inUse > 0) {
      throw new BadRequestException(
        `${inUse} course${inUse === 1 ? ' is' : 's are'} in this level. Move ${inUse === 1 ? 'it' : 'them'} to another level first.`,
      );
    }
    const result = await this.programmeModel.updateOne({ _id: oid(id) }, { $pull: { levels: { _id: oid(levelId) } } } as any).exec();
    if (result.matchedCount === 0) throw new NotFoundException('This programme does not exist.');
    return this.levelsOf(id);
  }

  private async levelsOf(id: string) {
    const programme = await this.programmeModel.findById(id).select('levels').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    return [...(programme.levels ?? [])].sort((a, b) => a.order - b.order);
  }

  // ---------------------------------------------------------------- Public website

  async listPublished() {
    const programmes = await this.programmeModel
      .find({ isPublished: true })
      .select('title slug summary duration certificateType learningModes coverImage levels order')
      .sort({ order: 1, title: 1 })
      .lean()
      .exec();
    return programmes.map(({ levels, ...rest }) => ({ ...rest, levelCount: levels?.length ?? 0 }));
  }

  /** A published programme with its levels and published courses. Coordinators are not shown. */
  async findPublishedBySlug(slug: string) {
    const programme = await this.programmeModel
      .findOne({ slug: slug.toLowerCase(), isPublished: true })
      .select('-coordinators')
      .lean()
      .exec();
    if (!programme) throw new NotFoundException('This programme is not available.');

    const courses = await this.courseModel
      .find({ programmeId: programme._id, isPublished: true })
      .select('title description thumbnail price programmeLevelId order')
      .sort({ order: 1 })
      .lean()
      .exec();

    const levels = [...(programme.levels ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((level) => ({
        _id: level._id,
        name: level.name,
        description: level.description,
        order: level.order,
        courses: courses.filter((course: any) => course.programmeLevelId?.toString() === level._id.toString()),
      }));
    const levelIds = new Set(levels.map((level) => level._id.toString()));
    const otherCourses = courses.filter((course: any) => !course.programmeLevelId || !levelIds.has(course.programmeLevelId.toString()));

    return { ...programme, levels, otherCourses };
  }

  // ---------------------------------------------------------------- Helpers

  private async uniqueSlug(base: string, excludeId?: Types.ObjectId): Promise<string> {
    let candidate = base;
    for (let attempt = 2; attempt < 100; attempt++) {
      const filter: Record<string, unknown> = { slug: candidate };
      if (excludeId) filter._id = { $ne: excludeId };
      if (!(await this.programmeModel.exists(filter as any))) return candidate;
      candidate = `${base}-${attempt}`;
    }
    throw new BadRequestException('Choose a different web address for this programme.');
  }
}
