# AI-BBI - Phase 1, backend script 2 of 2: programmes, cohorts, course staff, permissions
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
if (-not (Test-Path -LiteralPath (Join-Path $root "src/users/roles.ts"))) { throw "Run phase1-backend-1.ps1 first." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
Write-Host "Phase 1 backend 2: programmes, cohorts, course staff, permissions"

# ---------------------------------------------------------------- Shared request shapes
Write-ProjectFile "src/common/common.dto.ts" @'
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsInt, IsMongoId, Min, ValidateNested } from 'class-validator';

export class ReorderEntryDto {
  @IsMongoId()
  id: string;

  @IsInt()
  @Min(0)
  order: number;
}

export class ReorderBodyDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderEntryDto)
  items: ReorderEntryDto[];
}

export class UserIdsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  userIds: string[];
}

export class QuestionIdsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsMongoId({ each: true })
  questionIds: string[];
}
'@

# ---------------------------------------------------------------- Programmes
Write-ProjectFile "src/programmes/programme.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ProgrammeDocument = HydratedDocument<Programme>;

export enum CertificateType {
  COURSE_COMPLETION = 'course_completion',
  SEMESTER = 'semester',
  LEVEL = 'level',
  PROFESSIONAL_DIPLOMA = 'professional_diploma',
  FULL_PROGRAMME = 'full_programme',
  PROJECT_EXCELLENCE = 'project_excellence',
  MICRO_CREDENTIAL = 'micro_credential',
}

export enum LearningMode {
  ONLINE = 'online',
  HYBRID = 'hybrid',
  PHYSICAL = 'physical',
}

/** A stage of a programme, e.g. "Level 1". Courses can belong to a level. */
@Schema({ timestamps: true })
export class ProgrammeLevel {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ default: 1 })
  order: number;
}

export const ProgrammeLevelSchema = SchemaFactory.createForClass(ProgrammeLevel);

@Schema({ timestamps: true })
export class Programme {
  @Prop({ required: true, trim: true })
  title: string;

  /** Used in the web address, e.g. /programmes/applied-ai */
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  /** One or two sentences for cards and search results */
  @Prop({ default: '' })
  summary: string;

  /** Full description, in Markdown */
  @Prop({ default: '' })
  description: string;

  /** e.g. "12 months" */
  @Prop({ default: '' })
  duration: string;

  @Prop({ default: '' })
  targetAudience: string;

  @Prop({ default: '' })
  entryRequirements: string;

  @Prop({ type: [String], default: [] })
  learningOutcomes: string[];

  @Prop({ type: String, enum: Object.values(CertificateType), default: CertificateType.COURSE_COMPLETION })
  certificateType: CertificateType;

  @Prop({ type: [String], enum: Object.values(LearningMode), default: [LearningMode.ONLINE] })
  learningModes: LearningMode[];

  @Prop({ default: '' })
  coverImage: string;

  /** Programme coordinators */
  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  coordinators: Types.ObjectId[];

  @Prop({ type: [ProgrammeLevelSchema], default: [] })
  levels: (ProgrammeLevel & { _id: Types.ObjectId })[];

  @Prop({ default: false })
  isPublished: boolean;

  @Prop({ default: 1 })
  order: number;
}

export const ProgrammeSchema = SchemaFactory.createForClass(Programme);
ProgrammeSchema.index({ coordinators: 1 });
ProgrammeSchema.index({ isPublished: 1, order: 1 });
'@

Write-ProjectFile "src/programmes/programmes.dto.ts" @'
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { CertificateType, LearningMode } from './programme.schema';

class ProgrammeFieldsDto {
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'The web address can only use lowercase letters, numbers and single dashes.' })
  @MaxLength(80)
  slug?: string;

  @IsOptional() @IsString() @MaxLength(300)
  summary?: string;

  @IsOptional() @IsString() @MaxLength(20000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(60)
  duration?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  targetAudience?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  entryRequirements?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(300, { each: true })
  learningOutcomes?: string[];

  @IsOptional() @IsEnum(CertificateType)
  certificateType?: CertificateType;

  @IsOptional() @IsArray() @ArrayNotEmpty({ message: 'Choose at least one learning mode.' }) @IsEnum(LearningMode, { each: true })
  learningModes?: LearningMode[];

  @IsOptional() @IsString() @MaxLength(500)
  coverImage?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;
}

export class CreateProgrammeDto extends ProgrammeFieldsDto {
  @IsString() @IsNotEmpty({ message: 'Give the programme a title.' }) @MaxLength(150)
  title: string;
}

export class UpdateProgrammeDto extends ProgrammeFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the programme a title.' }) @MaxLength(150)
  title?: string;
}

export class ProgrammeLevelDto {
  @IsString() @IsNotEmpty({ message: 'Give the level a name.' }) @MaxLength(80)
  name: string;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;
}

export class UpdateProgrammeLevelDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the level a name.' }) @MaxLength(80)
  name?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;
}
'@

Write-ProjectFile "src/programmes/programmes.service.ts" @'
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
'@

Write-ProjectFile "src/programmes/programmes.controller.ts" @'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateProgrammeDto, ProgrammeLevelDto, UpdateProgrammeDto, UpdateProgrammeLevelDto } from './programmes.dto';
import { ProgrammesService } from './programmes.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('admin/programmes')
export class AdminProgrammesController {
  constructor(private readonly programmesService: ProgrammesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  list(@Req() req: AuthRequest) {
    return this.programmesService.list(req.user);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateProgrammeDto) {
    return this.programmesService.create(dto);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.programmesService.findOne(req.user, id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateProgrammeDto) {
    return this.programmesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.programmesService.remove(id);
  }

  @Patch(':id/publish')
  @Roles(UserRole.ADMIN)
  togglePublish(@Param('id') id: string) {
    return this.programmesService.togglePublish(id);
  }

  @Put(':id/coordinators')
  @Roles(UserRole.ADMIN)
  setCoordinators(@Param('id') id: string, @Body() dto: UserIdsDto) {
    return this.programmesService.setCoordinators(id, dto.userIds);
  }

  @Post(':id/levels')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  addLevel(@Param('id') id: string, @Body() dto: ProgrammeLevelDto) {
    return this.programmesService.addLevel(id, dto);
  }

  @Patch(':id/levels/:levelId')
  @Roles(UserRole.ADMIN)
  updateLevel(@Param('id') id: string, @Param('levelId') levelId: string, @Body() dto: UpdateProgrammeLevelDto) {
    return this.programmesService.updateLevel(id, levelId, dto);
  }

  @Delete(':id/levels/:levelId')
  @Roles(UserRole.ADMIN)
  removeLevel(@Param('id') id: string, @Param('levelId') levelId: string) {
    return this.programmesService.removeLevel(id, levelId);
  }
}

/** Public programme pages. No sign-in needed. */
@Controller('programmes')
export class PublicProgrammesController {
  constructor(private readonly programmesService: ProgrammesService) {}

  @Get()
  list() {
    return this.programmesService.listPublished();
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.programmesService.findPublishedBySlug(slug);
  }
}
'@

Write-ProjectFile "src/programmes/programmes.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { User, UserSchema } from '../users/users.schema';
import { Programme, ProgrammeSchema } from './programme.schema';
import { AdminProgrammesController, PublicProgrammesController } from './programmes.controller';
import { ProgrammesService } from './programmes.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ProgrammesService],
  controllers: [AdminProgrammesController, PublicProgrammesController],
  exports: [ProgrammesService],
})
export class ProgrammesModule {}
'@

# ---------------------------------------------------------------- Cohorts
Write-ProjectFile "src/cohorts/cohort.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { LearningMode } from '../programmes/programme.schema';

export type CohortDocument = HydratedDocument<Cohort>;

export enum CohortStatus {
  PLANNED = 'planned',
  OPEN = 'open',
  RUNNING = 'running',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

/** A group of learners who take a programme together, e.g. "January 2027". */
@Schema({ timestamps: true })
export class Cohort {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', required: true })
  programmeId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  startDate: Date;

  @Prop()
  endDate?: Date;

  @Prop()
  applicationDeadline?: Date;

  @Prop({ type: String, enum: Object.values(LearningMode), default: LearningMode.ONLINE })
  mode: LearningMode;

  /** For physical and hybrid cohorts */
  @Prop({ default: '' })
  venue: string;

  /** e.g. the class schedule or a Zoom or Google Meet link */
  @Prop({ default: '' })
  meetingInfo: string;

  @Prop()
  capacity?: number;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  coordinators: Types.ObjectId[];

  @Prop({ type: String, enum: Object.values(CohortStatus), default: CohortStatus.PLANNED })
  status: CohortStatus;

  @Prop({ default: '' })
  notes: string;
}

export const CohortSchema = SchemaFactory.createForClass(Cohort);
CohortSchema.index({ programmeId: 1, startDate: -1 });
CohortSchema.index({ coordinators: 1 });
'@

Write-ProjectFile "src/cohorts/cohorts.dto.ts" @'
import { IsDateString, IsEnum, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { LearningMode } from '../programmes/programme.schema';
import { CohortStatus } from './cohort.schema';

class CohortFieldsDto {
  @IsOptional() @IsDateString({}, { message: 'Enter a valid end date.' })
  endDate?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid application deadline.' })
  applicationDeadline?: string;

  @IsOptional() @IsEnum(LearningMode)
  mode?: LearningMode;

  @IsOptional() @IsString() @MaxLength(300)
  venue?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  meetingInfo?: string;

  @IsOptional() @IsInt() @Min(1)
  capacity?: number;

  @IsOptional() @IsEnum(CohortStatus)
  status?: CohortStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class CreateCohortDto extends CohortFieldsDto {
  @IsMongoId({ message: 'Choose a programme.' })
  programmeId: string;

  @IsString() @IsNotEmpty({ message: 'Give the cohort a name.' }) @MaxLength(80)
  name: string;

  @IsDateString({}, { message: 'Enter a valid start date.' })
  startDate: string;
}

export class UpdateCohortDto extends CohortFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the cohort a name.' }) @MaxLength(80)
  name?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid start date.' })
  startDate?: string;
}

export class CohortListQueryDto {
  @IsOptional() @IsMongoId()
  programmeId?: string;
}
'@

Write-ProjectFile "src/cohorts/cohorts.service.ts" @'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { LearningMode, Programme } from '../programmes/programme.schema';
import { UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { Cohort, CohortDocument } from './cohort.schema';
import { CreateCohortDto, UpdateCohortDto } from './cohorts.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const PEOPLE = 'firstName lastName email';

@Injectable()
export class CohortsService {
  constructor(
    @InjectModel(Cohort.name) private readonly cohortModel: Model<CohortDocument>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
  ) {}

  /** Admins see every cohort. Coordinators see their own cohorts and those of their programmes. */
  async list(user: AuthUser, programmeId?: string) {
    const filter: Record<string, unknown> = {};
    if (programmeId) filter.programmeId = oid(programmeId);
    if (!this.access.isAdmin(user)) {
      const programmes = await this.access.coordinatedProgrammeIds(user);
      filter.$or = [{ coordinators: oid(user.sub) }, { programmeId: { $in: programmes } }];
    }
    return this.cohortModel
      .find(filter as any)
      .populate('programmeId', 'title slug learningModes')
      .populate('coordinators', PEOPLE)
      .sort({ startDate: -1 })
      .lean()
      .exec();
  }

  async findOne(user: AuthUser, id: string) {
    const cohort = await this.cohortModel.findById(id).lean().exec();
    if (!cohort) throw new NotFoundException('This cohort does not exist.');
    await this.assertCanManage(user, cohort);

    return this.cohortModel
      .findById(id)
      .populate('programmeId', 'title slug learningModes')
      .populate('coordinators', PEOPLE)
      .lean()
      .exec();
  }

  async create(user: AuthUser, dto: CreateCohortDto) {
    const programme = await this.programmeModel.findById(dto.programmeId).select('learningModes').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    if (!(await this.access.canCoordinateProgramme(user, dto.programmeId))) {
      throw new ForbiddenException("You don't coordinate this programme.");
    }

    const modes: LearningMode[] = programme.learningModes ?? [];
    const mode = dto.mode ?? modes[0] ?? LearningMode.ONLINE;
    if (modes.length && !modes.includes(mode)) {
      throw new BadRequestException("This programme isn't offered in that mode. Add the mode to the programme first.");
    }

    const dates = this.checkDates(dto.startDate, dto.endDate, dto.applicationDeadline);
    const cohort = await this.cohortModel.create({
      ...dto,
      programmeId: oid(dto.programmeId),
      name: dto.name.trim(),
      mode,
      ...dates,
    });
    return this.findOne(user, cohort._id.toString());
  }

  async update(user: AuthUser, id: string, dto: UpdateCohortDto) {
    const cohort = await this.cohortModel.findById(id).lean().exec();
    if (!cohort) throw new NotFoundException('This cohort does not exist.');
    await this.assertCanManage(user, cohort);

    if (dto.mode) {
      const programme = await this.programmeModel.findById(cohort.programmeId).select('learningModes').lean().exec();
      const modes: LearningMode[] = programme?.learningModes ?? [];
      if (modes.length && !modes.includes(dto.mode)) {
        throw new BadRequestException("This programme isn't offered in that mode. Add the mode to the programme first.");
      }
    }

    const dates = this.checkDates(
      dto.startDate ?? cohort.startDate,
      dto.endDate ?? cohort.endDate,
      dto.applicationDeadline ?? cohort.applicationDeadline,
    );
    const update: Record<string, unknown> = { ...dto, ...dates };
    if (dto.name) update.name = dto.name.trim();

    await this.cohortModel.updateOne({ _id: cohort._id }, { $set: update }, { runValidators: true }).exec();
    return this.findOne(user, id);
  }

  async remove(id: string): Promise<void> {
    const result = await this.cohortModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This cohort does not exist.');
    this.access.clearCache();
  }

  async setCoordinators(id: string, userIds: string[]) {
    const unique = Array.from(new Set(userIds));
    const valid = await this.userModel
      .countDocuments({ _id: { $in: unique.map((userId) => oid(userId)) }, roles: UserRole.COORDINATOR, isActive: { $ne: false } })
      .exec();
    if (valid !== unique.length) {
      throw new BadRequestException('Everyone you choose must be active and have the Programme coordinator role.');
    }
    const cohort = await this.cohortModel
      .findByIdAndUpdate(id, { $set: { coordinators: unique.map((userId) => oid(userId)) } }, { new: true })
      .populate('programmeId', 'title slug learningModes')
      .populate('coordinators', PEOPLE)
      .lean()
      .exec();
    if (!cohort) throw new NotFoundException('This cohort does not exist.');
    this.access.clearCache();
    return cohort;
  }

  private async assertCanManage(user: AuthUser, cohort: { programmeId: Types.ObjectId; coordinators?: Types.ObjectId[] }) {
    if (this.access.isAdmin(user)) return;
    if ((cohort.coordinators ?? []).some((coordinatorId) => coordinatorId.toString() === user.sub)) return;
    if (await this.access.canCoordinateProgramme(user, cohort.programmeId)) return;
    throw new ForbiddenException("You don't coordinate this cohort.");
  }

  private checkDates(start: string | Date, end?: string | Date, deadline?: string | Date) {
    const startDate = new Date(start);
    const endDate = end ? new Date(end) : undefined;
    const applicationDeadline = deadline ? new Date(deadline) : undefined;
    if (endDate && endDate < startDate) {
      throw new BadRequestException('The end date must be after the start date.');
    }
    if (applicationDeadline && applicationDeadline > startDate) {
      throw new BadRequestException('The application deadline must be on or before the start date.');
    }
    return { startDate, endDate, applicationDeadline };
  }
}
'@

Write-ProjectFile "src/cohorts/cohorts.controller.ts" @'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CohortListQueryDto, CreateCohortDto, UpdateCohortDto } from './cohorts.dto';
import { CohortsService } from './cohorts.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/cohorts')
export class CohortsController {
  constructor(private readonly cohortsService: CohortsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: CohortListQueryDto) {
    return this.cohortsService.list(req.user, query.programmeId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateCohortDto) {
    return this.cohortsService.create(req.user, dto);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.cohortsService.findOne(req.user, id);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateCohortDto) {
    return this.cohortsService.update(req.user, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.cohortsService.remove(id);
  }

  @Put(':id/coordinators')
  @Roles(UserRole.ADMIN)
  setCoordinators(@Param('id') id: string, @Body() dto: UserIdsDto) {
    return this.cohortsService.setCoordinators(id, dto.userIds);
  }
}
'@

Write-ProjectFile "src/cohorts/cohorts.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { Cohort, CohortSchema } from './cohort.schema';
import { CohortsController } from './cohorts.controller';
import { CohortsService } from './cohorts.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Cohort.name, schema: CohortSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [CohortsService],
  controllers: [CohortsController],
  exports: [CohortsService],
})
export class CohortsModule {}
'@

# ---------------------------------------------------------------- Course access rules
Write-ProjectFile "src/access/course-access.service.ts" @'
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { AuthUser } from '../auth/auth-user';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Programme } from '../programmes/programme.schema';
import { Section } from '../sections/section.schema';
import { hasAnyRole, UserRole } from '../users/roles';

/**
 * Who can work on a course:
 * - admin: admins and super admins, on every course
 * - coordinator: coordinators of the programme the course belongs to
 * - instructor: instructors assigned to the course
 */
export type CourseAccess = 'admin' | 'coordinator' | 'instructor';

const RANK: Record<CourseAccess, number> = { instructor: 1, coordinator: 2, admin: 3 };

const DENIED: Record<CourseAccess, string> = {
  instructor: "You don't teach this course.",
  coordinator: "Only an admin or this programme's coordinator can do this.",
  admin: 'Only an admin can do this.',
};

const CACHE_MS = 30_000;

@Injectable()
export class CourseAccessService {
  private readonly programmeCache = new Map<string, { ids: Types.ObjectId[]; expiresAt: number }>();

  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
  ) {}

  isAdmin(user: AuthUser): boolean {
    return hasAnyRole(user.roles, [UserRole.ADMIN]);
  }

  /** Programmes the user coordinates. Cached for 30 seconds. */
  async coordinatedProgrammeIds(user: AuthUser): Promise<Types.ObjectId[]> {
    if (!user.roles.includes(UserRole.COORDINATOR)) return [];
    const cached = this.programmeCache.get(user.sub);
    if (cached && cached.expiresAt > Date.now()) return cached.ids;

    const programmes = await this.programmeModel
      .find({ coordinators: new Types.ObjectId(user.sub) })
      .select('_id')
      .lean()
      .exec();
    const ids = programmes.map((programme: { _id: Types.ObjectId }) => programme._id);
    this.programmeCache.set(user.sub, { ids, expiresAt: Date.now() + CACHE_MS });
    return ids;
  }

  /** Call after changing who coordinates what. */
  clearCache(): void {
    this.programmeCache.clear();
  }

  async canCoordinateProgramme(user: AuthUser, programmeId?: string | Types.ObjectId | null): Promise<boolean> {
    if (this.isAdmin(user)) return true;
    if (!programmeId) return false;
    const ids = await this.coordinatedProgrammeIds(user);
    return ids.some((id) => id.toString() === programmeId.toString());
  }

  /** The strongest access the user has to a course, or null. */
  async courseAccess(user: AuthUser, courseId: string): Promise<CourseAccess | null> {
    if (this.isAdmin(user)) return 'admin';
    const course = await this.courseModel.findById(courseId).select('programmeId instructors').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    if (course.programmeId && (await this.canCoordinateProgramme(user, course.programmeId))) return 'coordinator';
    if (user.roles.includes(UserRole.INSTRUCTOR) && (course.instructors ?? []).some((id: Types.ObjectId) => id.toString() === user.sub)) {
      return 'instructor';
    }
    return null;
  }

  async assertCourse(user: AuthUser, courseId: string, minimum: CourseAccess = 'instructor'): Promise<CourseAccess> {
    const access = await this.courseAccess(user, courseId);
    if (!access || RANK[access] < RANK[minimum]) throw new ForbiddenException(DENIED[minimum]);
    return access;
  }

  /** Checks access through a section and returns its course id. */
  async assertSection(user: AuthUser, sectionId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const section = await this.sectionModel.findById(sectionId).select('courseId').lean().exec();
    if (!section) throw new NotFoundException('This module does not exist.');
    const courseId = section.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** Checks access through a lesson and returns its course id. */
  async assertLesson(user: AuthUser, lessonId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const lesson = await this.lessonModel.findById(lessonId).select('courseId').lean().exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    const courseId = lesson.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** Checks access through a quiz and returns its course id. */
  async assertAssessment(user: AuthUser, assessmentId: string, minimum: CourseAccess = 'instructor'): Promise<string> {
    const assessment = await this.assessmentModel.findById(assessmentId).select('courseId').lean().exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    const courseId = assessment.courseId.toString();
    await this.assertCourse(user, courseId, minimum);
    return courseId;
  }

  /** A database filter for the courses this user can work on. */
  async manageableCoursesFilter(user: AuthUser): Promise<Record<string, unknown>> {
    if (this.isAdmin(user)) return {};
    const conditions: Record<string, unknown>[] = [];
    if (user.roles.includes(UserRole.INSTRUCTOR)) conditions.push({ instructors: new Types.ObjectId(user.sub) });
    const programmes = await this.coordinatedProgrammeIds(user);
    if (programmes.length) conditions.push({ programmeId: { $in: programmes } });
    return conditions.length ? { $or: conditions } : { _id: null };
  }
}
'@

Write-ProjectFile "src/access/access.module.ts" @'
import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { CourseAccessService } from './course-access.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
    ]),
  ],
  providers: [CourseAccessService],
  exports: [CourseAccessService],
})
export class AccessModule {}
'@

# ---------------------------------------------------------------- Courses
Write-ProjectFile "src/courses/course.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type CourseDocument = HydratedDocument<Course>;

@Schema({ timestamps: true })
export class Course {
  /** Difficulty (Beginner, Intermediate, Advanced). Stored as a learner level. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'LearnerLevel', required: true })
  levelId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true })
  description?: string;

  @Prop()
  thumbnail?: string;

  @Prop({ default: 1 })
  order: number;

  /** In naira. 0 means free. */
  @Prop({ default: 0, min: 0 })
  price: number;

  @Prop({ default: false })
  isPublished: boolean;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
  requiredSkills: Types.ObjectId[];

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
  grantedSkills: Types.ObjectId[];

  /** The programme this course is part of. Empty for standalone short courses. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', default: null })
  programmeId?: Types.ObjectId | null;

  /** The programme level (stage) this course sits in */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  programmeLevelId?: Types.ObjectId | null;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  instructors: Types.ObjectId[];

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const CourseSchema = SchemaFactory.createForClass(Course);
CourseSchema.index({ isPublished: 1, order: 1 });
CourseSchema.index({ programmeId: 1, programmeLevelId: 1 });
CourseSchema.index({ instructors: 1 });
'@

Write-ProjectFile "src/courses/courses.dto.ts" @'
import { IsArray, IsBoolean, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ReorderBodyDto, ReorderEntryDto } from '../common/common.dto';

export class CreateCourseDto {
  @IsMongoId({ message: 'Choose a difficulty.' })
  levelId: string;

  @IsString() @IsNotEmpty({ message: 'Give the course a title.' }) @MaxLength(150)
  title: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(500)
  thumbnail?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsNumber() @Min(0)
  price?: number;

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  requiredSkills?: string[];

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  grantedSkills?: string[];

  @IsOptional() @IsMongoId()
  programmeId?: string;

  @IsOptional() @IsMongoId()
  programmeLevelId?: string;
}

export class UpdateCourseDto {
  @IsOptional() @IsMongoId({ message: 'Choose a difficulty.' })
  levelId?: string;

  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the course a title.' }) @MaxLength(150)
  title?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(500)
  thumbnail?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsNumber() @Min(0)
  price?: number;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  requiredSkills?: string[];

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  grantedSkills?: string[];
}

/** Moves a course into a programme level, or out of programmes (null). */
export class CoursePlacementDto {
  @IsOptional() @IsMongoId()
  programmeId?: string | null;

  @IsOptional() @IsMongoId()
  programmeLevelId?: string | null;
}

export class CourseListQueryDto {
  @IsOptional() @IsMongoId()
  levelId?: string;

  @IsOptional() @IsMongoId()
  programmeId?: string;
}

export { ReorderEntryDto as ReorderItemDto, ReorderBodyDto as ReorderCoursesDto };
'@

Write-ProjectFile "src/courses/courses.service.ts" @'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { AuthUser } from '../auth/auth-user';
import { ReorderEntryDto } from '../common/common.dto';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Programme } from '../programmes/programme.schema';
import { Section } from '../sections/section.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { Course, CourseDocument } from './course.schema';
import { CoursePlacementDto, CourseListQueryDto, CreateCourseDto, UpdateCourseDto } from './courses.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];

@Injectable()
export class CoursesService {
  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly levelsService: LearnerLevelsService,
    private readonly access: CourseAccessService,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  /** Adds the related names a course page needs. Learners don't get instructor emails. */
  private withDetails(query: any, forStaff = true): any {
    return query
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .populate('programmeId', 'title slug levels')
      .populate('instructors', forStaff ? 'firstName lastName email' : 'firstName lastName');
  }

  // ---------------------------------------------------------------- Staff

  /** Courses the user can work on: all for admins, assigned for instructors, programme courses for coordinators. */
  async listForStaff(user: AuthUser, query: CourseListQueryDto) {
    const filter: Record<string, unknown> = { ...(await this.access.manageableCoursesFilter(user)) };
    if (query.levelId) filter.levelId = oid(query.levelId);
    if (query.programmeId) filter.programmeId = oid(query.programmeId);
    return this.withDetails(this.courseModel.find(filter as any)).sort({ order: 1 }).lean().exec();
  }

  /** One course, with the viewer's access level so the page can show the right controls. */
  async findOneForStaff(user: AuthUser, id: string) {
    const viewerAccess = await this.access.assertCourse(user, id, 'instructor');
    const course = await this.withDetails(this.courseModel.findById(id)).lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    return { ...course, viewerAccess };
  }

  async create(user: AuthUser, dto: CreateCourseDto) {
    const isAdmin = this.access.isAdmin(user);
    const isCoordinator = user.roles.includes(UserRole.COORDINATOR);
    const isInstructor = user.roles.includes(UserRole.INSTRUCTOR);

    if (!isAdmin && !isCoordinator && !isInstructor) {
      throw new ForbiddenException('You do not have permission to create courses.');
    }
    if ((dto.price ?? 0) > 0 && !isAdmin && !isCoordinator) {
      throw new ForbiddenException('Only an admin or a programme coordinator can set a price.');
    }
    if (!isAdmin && !isInstructor && !dto.programmeId) {
      throw new BadRequestException('Choose one of your programmes for this course.');
    }

    const level = await this.levelsService.findOne(dto.levelId);
    if (!level.isActive) throw new BadRequestException('That difficulty is inactive. Choose an active one.');

    if (dto.programmeId) {
      await this.checkPlacement(user, dto.programmeId, dto.programmeLevelId ?? null);
    } else if (dto.programmeLevelId) {
      throw new BadRequestException('Choose a programme for that level.');
    }

    const course = await this.courseModel.create({
      levelId: oid(dto.levelId),
      title: dto.title.trim(),
      description: dto.description?.trim(),
      thumbnail: dto.thumbnail,
      order: dto.order ?? 1,
      price: dto.price ?? 0,
      requiredSkills: (dto.requiredSkills ?? []).map(oid),
      grantedSkills: (dto.grantedSkills ?? []).map(oid),
      programmeId: dto.programmeId ? oid(dto.programmeId) : null,
      programmeLevelId: dto.programmeId && dto.programmeLevelId ? oid(dto.programmeLevelId) : null,
      instructors: isInstructor && !isAdmin ? [oid(user.sub)] : [],
      createdBy: oid(user.sub),
      isPublished: false,
    });
    return this.findOneForStaff(user, course._id.toString());
  }

  async update(user: AuthUser, id: string, dto: UpdateCourseDto) {
    const access = await this.access.assertCourse(user, id, 'instructor');
    if (access === 'instructor' && (dto.price !== undefined || dto.isPublished !== undefined)) {
      throw new ForbiddenException("Only an admin or this programme's coordinator can change the price or publish the course.");
    }

    const existing = await this.courseModel.findById(id).select('levelId').lean().exec();
    if (!existing) throw new NotFoundException('This course does not exist.');

    const update: Record<string, unknown> = { ...dto };
    if (dto.levelId) {
      if (dto.levelId !== existing.levelId?.toString()) {
        const level = await this.levelsService.findOne(dto.levelId);
        if (!level.isActive) throw new BadRequestException('That difficulty is inactive. Choose an active one.');
      }
      update.levelId = oid(dto.levelId);
    }
    if (dto.title) update.title = dto.title.trim();
    if (dto.requiredSkills) update.requiredSkills = dto.requiredSkills.map(oid);
    if (dto.grantedSkills) update.grantedSkills = dto.grantedSkills.map(oid);
    if (dto.isPublished === true) await this.assertPublishable(id);

    await this.courseModel.updateOne({ _id: oid(id) }, { $set: update }, { runValidators: true }).exec();
    return this.findOneForStaff(user, id);
  }

  async togglePublish(user: AuthUser, id: string) {
    await this.access.assertCourse(user, id, 'coordinator');
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    if (!course.isPublished) await this.assertPublishable(id);
    course.isPublished = !course.isPublished;
    await course.save();
    return this.findOneForStaff(user, id);
  }

  async setInstructors(user: AuthUser, id: string, userIds: string[]) {
    await this.access.assertCourse(user, id, 'coordinator');
    const unique = Array.from(new Set(userIds));
    const valid = await this.userModel
      .countDocuments({ _id: { $in: unique.map((userId) => oid(userId)) }, roles: UserRole.INSTRUCTOR, isActive: { $ne: false } })
      .exec();
    if (valid !== unique.length) {
      throw new BadRequestException('Everyone you choose must be active and have the Instructor role.');
    }
    await this.courseModel.updateOne({ _id: oid(id) }, { $set: { instructors: unique.map((userId) => oid(userId)) } }).exec();
    return this.findOneForStaff(user, id);
  }

  /** Moves the course into a programme level, or makes it a standalone course. */
  async setPlacement(user: AuthUser, id: string, dto: CoursePlacementDto) {
    const course = await this.courseModel.findById(id).select('programmeId').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    if (!this.access.isAdmin(user)) {
      if (!course.programmeId || !(await this.access.canCoordinateProgramme(user, course.programmeId))) {
        throw new ForbiddenException("Only an admin or this programme's coordinator can move the course.");
      }
    }

    if (dto.programmeId) {
      await this.checkPlacement(user, dto.programmeId, dto.programmeLevelId ?? null);
    } else if (dto.programmeLevelId) {
      throw new BadRequestException('Choose a programme for that level.');
    }

    await this.courseModel
      .updateOne(
        { _id: oid(id) },
        {
          $set: {
            programmeId: dto.programmeId ? oid(dto.programmeId) : null,
            programmeLevelId: dto.programmeId && dto.programmeLevelId ? oid(dto.programmeLevelId) : null,
          },
        },
      )
      .exec();
    // Returned without an access check: a coordinator may have just moved it out of their programme.
    return this.withDetails(this.courseModel.findById(id)).lean().exec();
  }

  /**
   * Deletes a course and all of its content. Courses with enrolled learners can't be
   * deleted, so learner progress and payment history are never lost. Unpublish instead.
   */
  async remove(user: AuthUser, id: string): Promise<void> {
    await this.access.assertCourse(user, id, 'admin');
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    const learners = await this.enrollmentModel.countDocuments({ courseId: course._id }).exec();
    if (learners > 0) {
      throw new BadRequestException(
        `${learners} learner${learners === 1 ? ' is' : 's are'} enrolled in this course. Unpublish it instead, so their progress and payment records are kept.`,
      );
    }

    const assessments = await this.assessmentModel.find({ courseId: course._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.deleteMany({ courseId: course._id }).exec();
    await this.sectionModel.deleteMany({ courseId: course._id }).exec();
    await this.courseModel.findByIdAndDelete(id).exec();
  }

  async reorder(items: ReorderEntryDto[]): Promise<void> {
    await this.courseModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadThumbnail(user: AuthUser, courseId: string, file: Express.Multer.File) {
    await this.access.assertCourse(user, courseId, 'instructor');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: 'image', folder: `ai-bbi/courses/${courseId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    await this.courseModel.updateOne({ _id: oid(courseId) }, { $set: { thumbnail: uploadResult.secure_url } }).exec();
    return this.findOneForStaff(user, courseId);
  }

  // ---------------------------------------------------------------- Learners

  async findPublished(levelId?: string) {
    const filter: Record<string, unknown> = { isPublished: true };
    if (levelId) filter.levelId = oid(levelId);
    return this.withDetails(this.courseModel.find(filter as any), false).sort({ order: 1 }).exec();
  }

  /**
   * A course a learner may open: any published course, or an unpublished one they are
   * already enrolled in. Staff can open any course.
   */
  async findForLearner(id: string, userId: string, roles?: readonly string[]) {
    const course = await this.withDetails(this.courseModel.findById(id), false).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (course.isPublished || hasAnyRole(roles, STAFF_ROLES)) return course;

    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: course._id });
    if (!enrolled) throw new NotFoundException('This course is not available.');
    return course;
  }

  // ---------------------------------------------------------------- Helpers

  private async checkPlacement(user: AuthUser, programmeId: string, programmeLevelId: string | null): Promise<void> {
    const programme = await this.programmeModel.findById(programmeId).select('levels').lean().exec();
    if (!programme) throw new NotFoundException('This programme does not exist.');
    if (!(await this.access.canCoordinateProgramme(user, programmeId))) {
      throw new ForbiddenException("You don't coordinate this programme.");
    }
    if (programmeLevelId && !(programme.levels ?? []).some((level: any) => level._id.toString() === programmeLevelId)) {
      throw new BadRequestException("That level isn't part of the programme.");
    }
  }

  private async assertPublishable(courseId: string): Promise<void> {
    const published = await this.lessonModel.countDocuments({ courseId: oid(courseId), isPublished: true }).exec();
    if (published === 0) {
      throw new BadRequestException('Publish at least one lesson before publishing the course.');
    }
  }
}
'@

Write-ProjectFile "src/courses/courses.controller.ts" @'
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto, UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CoursePlacementDto, CourseListQueryDto, CreateCourseDto, UpdateCourseDto } from './courses.dto';
import { CoursesService } from './courses.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: CourseListQueryDto) {
    return this.coursesService.listForStaff(req.user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateCourseDto) {
    return this.coursesService.create(req.user, dto);
  }

  /** Catalog order. Admins only. Declared before :courseId so "reorder" isn't read as an id. */
  @Patch('reorder')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@Body() dto: ReorderBodyDto) {
    return this.coursesService.reorder(dto.items);
  }

  @Get(':courseId')
  findOne(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.findOneForStaff(req.user, courseId);
  }

  @Patch(':courseId')
  update(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: UpdateCourseDto) {
    return this.coursesService.update(req.user, courseId, dto);
  }

  @Delete(':courseId')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.remove(req.user, courseId);
  }

  @Patch(':courseId/publish')
  togglePublish(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.togglePublish(req.user, courseId);
  }

  @Put(':courseId/instructors')
  setInstructors(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: UserIdsDto) {
    return this.coursesService.setInstructors(req.user, courseId, dto.userIds);
  }

  @Patch(':courseId/placement')
  setPlacement(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: CoursePlacementDto) {
    return this.coursesService.setPlacement(req.user, courseId, dto);
  }

  @Post(':courseId/thumbnail')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadThumbnail(@Req() req: AuthRequest, @Param('courseId') courseId: string, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    if (!file.mimetype.startsWith('image/')) throw new BadRequestException('The thumbnail must be an image.');
    return this.coursesService.uploadThumbnail(req.user, courseId, file);
  }
}
'@

Write-ProjectFile "src/courses/student-courses.controller.ts" @'
import { Controller, Get, HttpCode, HttpStatus, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { CoursesService } from './courses.service';

@UseGuards(AuthGuard)
@Controller('courses')
export class StudentCoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  findPublished(@Query('levelId') levelId?: string) {
    return this.coursesService.findPublished(levelId);
  }

  @Get(':courseId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.findForLearner(courseId, req.user.sub, req.user.roles);
  }
}
'@

Write-ProjectFile "src/courses/courses.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../users/users.schema';
import { Course, CourseSchema } from './course.schema';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { StudentCoursesController } from './student-courses.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: User.name, schema: UserSchema },
    ]),
    LearnerLevelsModule,
  ],
  providers: [CoursesService],
  controllers: [CoursesController, StudentCoursesController],
  exports: [CoursesService],
})
export class CoursesModule {}
'@

# ---------------------------------------------------------------- Sections (modules) with week numbers
Write-ProjectFile "src/sections/section.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type SectionDocument = HydratedDocument<Section>;

/** A module of a course, usually one week of teaching. */
@Schema({ timestamps: true })
export class Section {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ required: true, default: 1 })
  order: number;

  /** Teaching week, e.g. 1 for "Week 1". Empty for modules not tied to a week. */
  @Prop({ type: Number, default: null, min: 1 })
  weekNumber?: number | null;

  @Prop({ default: false })
  isPublished: boolean;
}

export const SectionSchema = SchemaFactory.createForClass(Section);
SectionSchema.index({ courseId: 1, order: 1 });
'@

Write-ProjectFile "src/sections/sections.dto.ts" @'
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ReorderBodyDto, ReorderEntryDto } from '../common/common.dto';

export class CreateSectionDto {
  @IsString() @IsNotEmpty({ message: 'Give the module a title.' }) @MaxLength(150)
  title: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsInt() @Min(1)
  weekNumber?: number | null;
}

export class UpdateSectionDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the module a title.' }) @MaxLength(150)
  title?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsInt() @Min(1)
  weekNumber?: number | null;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}

export { ReorderEntryDto as ReorderItemDto, ReorderBodyDto as ReorderSectionsDto };
'@

Write-ProjectFile "src/sections/sections.controller.ts" @'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateSectionDto, UpdateSectionDto } from './sections.dto';
import { SectionsService } from './sections.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class SectionsController {
  constructor(
    private readonly sectionsService: SectionsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('courses/:courseId/sections')
  async list(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    await this.access.assertCourse(req.user, courseId);
    return this.sectionsService.findByCourse(courseId);
  }

  @Post('courses/:courseId/sections')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: CreateSectionDto) {
    await this.access.assertCourse(req.user, courseId);
    return this.sectionsService.create(courseId, dto);
  }

  @Patch('courses/:courseId/sections/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reorder(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: ReorderBodyDto) {
    await this.access.assertCourse(req.user, courseId);
    await this.sectionsService.reorder(courseId, dto.items);
  }

  @Patch('sections/:sectionId')
  async update(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: UpdateSectionDto) {
    await this.access.assertSection(req.user, sectionId);
    return this.sectionsService.update(sectionId, dto);
  }

  @Delete('sections/:sectionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    await this.access.assertSection(req.user, sectionId);
    await this.sectionsService.remove(sectionId);
  }
}
'@

# ---------------------------------------------------------------- Lessons
Write-ProjectFile "src/lessons/lessons.controller.ts" @'
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateLessonDto, UpdateLessonDto } from './lessons.dto';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class LessonsController {
  constructor(
    private readonly lessonsService: LessonsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('sections/:sectionId/lessons')
  async list(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    await this.access.assertSection(req.user, sectionId);
    return this.lessonsService.findBySection(sectionId);
  }

  /** The course comes from the module, not from the request body. */
  @Post('sections/:sectionId/lessons')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: CreateLessonDto) {
    const courseId = await this.access.assertSection(req.user, sectionId);
    return this.lessonsService.create(sectionId, courseId, dto);
  }

  @Patch('sections/:sectionId/lessons/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reorder(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: ReorderBodyDto) {
    await this.access.assertSection(req.user, sectionId);
    await this.lessonsService.reorder(sectionId, dto.items);
  }

  @Get('lessons/:lessonId')
  async findOne(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.findOne(lessonId);
  }

  @Patch('lessons/:lessonId')
  async update(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Body() dto: UpdateLessonDto) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.update(lessonId, dto);
  }

  @Delete('lessons/:lessonId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    await this.lessonsService.remove(lessonId);
  }

  @Post('lessons/:lessonId/upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 500 * 1024 * 1024 } }))
  async upload(
    @Req() req: AuthRequest,
    @Param('lessonId') lessonId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('type') type: string,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    if (type !== 'video' && type !== 'file') throw new BadRequestException('The upload type must be video or file.');
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.uploadFile(lessonId, file, type);
  }
}
'@

Write-ProjectFile "src/lessons/lessons.service.ts" @'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { ReorderEntryDto } from '../common/common.dto';
import { Enrollment } from '../enrollments/enrollment.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { Lesson, LessonDocument } from './lesson.schema';
import { CreateLessonDto, UpdateLessonDto } from './lessons.dto';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const CONTENT_FIELDS = ['videoUrl', 'textContent', 'fileUrl'];

@Injectable()
export class LessonsService {
  constructor(
    @InjectModel(Lesson.name) private readonly lessonModel: Model<LessonDocument>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  // ---------------------------------------------------------------- Staff (access is checked in the controller)

  async findBySection(sectionId: string): Promise<LessonDocument[]> {
    return this.lessonModel.find({ sectionId: oid(sectionId) }).sort({ order: 1 }).exec();
  }

  async findOne(id: string): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  async create(sectionId: string, courseId: string, dto: CreateLessonDto): Promise<LessonDocument> {
    return this.lessonModel.create({
      ...dto,
      sectionId: oid(sectionId),
      courseId: oid(courseId),
    });
  }

  async update(id: string, dto: UpdateLessonDto): Promise<LessonDocument> {
    if (dto.isPublished === true) {
      const existing = await this.lessonModel.findById(id).exec();
      if (!existing) throw new NotFoundException('This lesson does not exist.');
      const hasContent = [
        dto.videoUrl ?? existing.videoUrl,
        dto.textContent ?? existing.textContent,
        dto.fileUrl ?? existing.fileUrl,
      ].some((value) => typeof value === 'string' && value.trim() !== '');
      if (!hasContent) {
        throw new BadRequestException('Add content to the lesson before publishing it.');
      }
    }
    const lesson = await this.lessonModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  /** Deletes the lesson with its quiz, the quiz's questions and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const assessments = await this.assessmentModel.find({ lessonId: lesson._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.findByIdAndDelete(id).exec();
  }

  async reorder(sectionId: string, items: ReorderEntryDto[]): Promise<void> {
    await this.lessonModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id), sectionId: oid(sectionId) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadFile(lessonId: string, file: Express.Multer.File, fileType: 'video' | 'file'): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(lessonId).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: fileType === 'video' ? 'video' : 'raw', folder: `ai-bbi/lessons/${lessonId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    const updateData =
      fileType === 'video'
        ? { videoUrl: uploadResult.secure_url, videoDuration: Math.round(uploadResult.duration ?? 0) }
        : { fileUrl: uploadResult.secure_url };

    const updated = await this.lessonModel.findByIdAndUpdate(lessonId, { $set: updateData }, { new: true }).exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /**
   * Published lessons of a module. Content (video, text, file) is only included for
   * enrolled learners, free preview lessons, and staff.
   */
  async findPublishedForLearner(sectionId: string, userId: string, roles?: readonly string[]) {
    const lessons = await this.lessonModel.find({ sectionId: oid(sectionId), isPublished: true }).sort({ order: 1 }).lean().exec();
    if (lessons.length === 0) return [];

    const canSeeAll = hasAnyRole(roles, STAFF_ROLES) || (await this.isEnrolled(userId, lessons[0].courseId.toString()));
    return lessons.map((lesson) => (canSeeAll || lesson.isFree ? lesson : this.hideContent(lesson)));
  }

  async findOneForLearner(lessonId: string, userId: string, roles?: readonly string[]) {
    const lesson = await this.lessonModel.findById(lessonId).lean().exec();
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!lesson || (!lesson.isPublished && !staff)) {
      throw new NotFoundException('This lesson is not available.');
    }
    if (staff || lesson.isFree || (await this.isEnrolled(userId, lesson.courseId.toString()))) {
      return lesson;
    }
    return this.hideContent(lesson);
  }

  private async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    return Boolean(await this.enrollmentModel.exists({ userId: oid(userId), courseId: oid(courseId) }));
  }

  /** Removes the lesson content and marks it as locked. */
  private hideContent(lesson: object): Record<string, unknown> {
    const copy: Record<string, unknown> = { ...(lesson as Record<string, unknown>) };
    for (const field of CONTENT_FIELDS) delete copy[field];
    copy.contentLocked = true;
    return copy;
  }
}
'@

Write-ProjectFile "src/lessons/student-lessons.controller.ts" @'
import { Controller, Get, HttpCode, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard)
@Controller('sections')
export class StudentLessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':sectionId/lessons')
  @HttpCode(HttpStatus.OK)
  findBySection(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    return this.lessonsService.findPublishedForLearner(sectionId, req.user.sub, req.user.roles);
  }
}

@UseGuards(AuthGuard)
@Controller('lessons')
export class StudentLessonDetailsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':lessonId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    return this.lessonsService.findOneForLearner(lessonId, req.user.sub, req.user.roles);
  }
}
'@

# ---------------------------------------------------------------- Quizzes
Write-ProjectFile "src/assessments/assessments.controller.ts" @'
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { QuestionIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateAssessmentDto, CreateQuizQuestionDto, UpdateAssessmentDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class AssessmentsController {
  constructor(
    private readonly assessmentsService: AssessmentsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('lessons/:lessonId/assessment')
  async findByLesson(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    return this.assessmentsService.findByLesson(lessonId);
  }

  /** The course comes from the lesson, not from the request body. */
  @Post('lessons/:lessonId/assessment')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Body() dto: CreateAssessmentDto) {
    const courseId = await this.access.assertLesson(req.user, lessonId);
    return this.assessmentsService.create(lessonId, courseId, dto);
  }

  @Get('assessments/:assessmentId')
  async findOne(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.findOne(assessmentId);
  }

  @Patch('assessments/:assessmentId')
  async update(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: UpdateAssessmentDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.update(assessmentId, dto);
  }

  @Delete('assessments/:assessmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string) {
    await this.access.assertAssessment(req.user, assessmentId);
    await this.assessmentsService.remove(assessmentId);
  }

  @Post('assessments/:assessmentId/questions/add')
  async addQuestions(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: QuestionIdsDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.addQuestions(assessmentId, dto.questionIds);
  }

  @Post('assessments/:assessmentId/questions')
  @HttpCode(HttpStatus.CREATED)
  async createQuestion(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: CreateQuizQuestionDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.createQuestion(assessmentId, dto);
  }

  @Delete('assessments/:assessmentId/questions/:questionId')
  async removeQuestion(
    @Req() req: AuthRequest,
    @Param('assessmentId') assessmentId: string,
    @Param('questionId') questionId: string,
  ) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.removeQuestion(assessmentId, questionId);
  }
}
'@

Write-ProjectFile "src/assessments/assessments.service.ts" @'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Enrollment } from '../enrollments/enrollment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionDocument, QuestionType } from '../placement-questions/placement-question.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { Assessment, AssessmentDocument } from './assessment.schema';
import { CreateAssessmentDto, CreateQuizQuestionDto, UpdateAssessmentDto } from './assessments.dto';
import { QuizAttempt, QuizAttemptDocument } from './quiz-attempt.schema';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];

@Injectable()
export class AssessmentsService {
  constructor(
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<AssessmentDocument>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<PlacementQuestionDocument>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
  ) {}

  // ---------------------------------------------------------------- Staff (access is checked in the controller)

  async create(lessonId: string, courseId: string, dto: CreateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.exists({ lessonId: oid(lessonId) as any });
    if (existing) throw new BadRequestException('This lesson already has a quiz.');

    const assessment = await this.assessmentModel.create({
      ...dto,
      lessonId: oid(lessonId) as any,
      courseId: oid(courseId) as any,
    });
    await this.lessonModel.findByIdAndUpdate(lessonId, { $set: { assessmentId: assessment._id } }).exec();
    return assessment;
  }

  async findByLesson(lessonId: string): Promise<AssessmentDocument | null> {
    return this.assessmentModel.findOne({ lessonId: oid(lessonId) as any }).populate('questions').exec();
  }

  async findOne(id: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    return assessment;
  }

  async update(id: string, dto: UpdateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.findById(id).exec();
    if (!existing) throw new NotFoundException('This quiz does not exist.');

    const willBeRequired = dto.isRequired ?? existing.isRequired;
    if (willBeRequired && existing.questions.length === 0) {
      throw new BadRequestException('Add at least one question before making the quiz required.');
    }

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  /** Deletes the quiz, the questions written for it and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    await this.questionModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.attemptModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.lessonModel.findByIdAndUpdate(assessment.lessonId, { $unset: { assessmentId: '' } }).exec();
    await this.assessmentModel.findByIdAndDelete(id).exec();
  }

  async addQuestions(id: string, questionIds: string[]): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $addToSet: { questions: { $each: questionIds.map(oid) as any } } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async createQuestion(assessmentId: string, dto: CreateQuizQuestionDto): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const normalizedAnswer = (dto.correctAnswer ?? '').trim();
    let options: { id: string; text: string; isCorrect: boolean }[] = [];

    if (dto.questionType === 'multiple_choice' && dto.options) {
      options = dto.options.map((option) => ({
        id: option.id,
        text: option.text,
        isCorrect: option.id.toLowerCase() === normalizedAnswer.toLowerCase(),
      }));
    } else if (dto.questionType === 'true_false') {
      options = [
        { id: 'true', text: 'True', isCorrect: normalizedAnswer.toLowerCase() === 'true' },
        { id: 'false', text: 'False', isCorrect: normalizedAnswer.toLowerCase() === 'false' },
      ];
    }

    const questionType =
      dto.questionType === 'true_false'
        ? QuestionType.TRUE_FALSE
        : dto.questionType === 'fill_in_the_gap'
          ? QuestionType.FILL_IN_THE_GAP
          : QuestionType.MULTIPLE_CHOICE;

    const question = await this.questionModel.create({
      questionText: dto.questionText.trim(),
      questionType,
      options,
      correctAnswer: normalizedAnswer,
      explanation: dto.explanation?.trim() || undefined,
      assessmentId: oid(assessmentId) as any,
      isActive: true,
    });

    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $push: { questions: question._id } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async removeQuestion(assessmentId: string, questionId: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    if (assessment.isRequired && assessment.questions.length <= 1) {
      throw new BadRequestException('A required quiz needs at least one question. Make the quiz optional first, or add another question.');
    }

    await this.questionModel.deleteOne({ _id: oid(questionId), assessmentId: assessment._id } as any).exec();
    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $pull: { questions: oid(questionId) as any } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /** Only enrolled learners and staff can open or submit a course's quizzes. */
  private async assertCanTake(assessment: AssessmentDocument, userId: string, roles?: readonly string[]): Promise<void> {
    if (hasAnyRole(roles, STAFF_ROLES)) return;
    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: assessment.courseId });
    if (!enrolled) throw new ForbiddenException('Enroll in this course to take its quizzes.');
  }

  async getStudentQuiz(assessmentId: string, userId: string, roles?: readonly string[]) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, roles);

    // Never send correct answers or explanations before submission
    const questions = (assessment.questions as any[]).map((question) => ({
      _id: question._id.toString(),
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options || []).map((option: any) => ({ id: option.id, text: option.text })),
    }));

    return {
      _id: assessment._id.toString(),
      lessonId: assessment.lessonId?.toString(),
      courseId: assessment.courseId?.toString(),
      title: assessment.title,
      instructions: assessment.instructions,
      passMark: assessment.passMark,
      isRequired: assessment.isRequired,
      questions,
    };
  }

  async submitQuiz(
    assessmentId: string,
    userId: string,
    submittedAnswers: { questionId: string; answer: string }[],
    roles?: readonly string[],
  ) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, roles);

    const questions = (assessment.questions as any[]) || [];
    const answerMap = new Map<string, string>();
    for (const item of submittedAnswers || []) {
      if (item?.questionId) answerMap.set(item.questionId.toString(), item.answer ?? '');
    }

    let score = 0;
    const evaluatedAnswers: { questionId: string; correct: boolean; yourAnswer: string; correctAnswer: string; explanation?: string }[] = [];

    for (const question of questions) {
      const questionId = question._id.toString();
      const yourAnswer = (answerMap.get(questionId) ?? '').trim();
      const expectedAnswer = (question.correctAnswer ?? '').trim();
      let isCorrect = false;

      if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === expectedAnswer.toLowerCase();
      } else {
        const correctOption = (question.options || []).find((option: any) => option.isCorrect);
        const correctId = correctOption?.id ?? expectedAnswer;
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === correctId.toLowerCase();
      }
      if (isCorrect) score++;

      let displayCorrectAnswer = expectedAnswer;
      if (question.questionType === QuestionType.MULTIPLE_CHOICE && question.options) {
        const correctOption = question.options.find(
          (option: any) => option.isCorrect || option.id.toLowerCase() === expectedAnswer.toLowerCase(),
        );
        if (correctOption) displayCorrectAnswer = `${correctOption.id.toUpperCase()}: ${correctOption.text}`;
      } else if (question.questionType === QuestionType.TRUE_FALSE) {
        displayCorrectAnswer = expectedAnswer.toLowerCase() === 'true' ? 'True' : 'False';
      }

      evaluatedAnswers.push({
        questionId,
        correct: isCorrect,
        yourAnswer,
        correctAnswer: displayCorrectAnswer,
        explanation: question.explanation,
      });
    }

    const total = questions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 100;
    const passed = percentage >= assessment.passMark;

    const attempt = await this.attemptModel.create({
      userId: oid(userId),
      assessmentId: assessment._id,
      courseId: assessment.courseId as any,
      lessonId: assessment.lessonId as any,
      score,
      total,
      percentage,
      passed,
      answers: evaluatedAnswers,
      submittedAt: new Date(),
    } as any);

    return {
      attemptId: (attempt as any)._id.toString(),
      score,
      total,
      percentage,
      passed,
      passMark: assessment.passMark,
      answers: evaluatedAnswers,
    };
  }

  async getStudentAttempts(assessmentId: string, userId: string) {
    const attempts = await this.attemptModel
      .find({ assessmentId: oid(assessmentId) as any, userId: oid(userId) as any })
      .sort({ createdAt: -1 })
      .exec();

    return attempts.map((attempt) => ({
      _id: attempt._id.toString(),
      assessmentId: attempt.assessmentId.toString(),
      userId: attempt.userId.toString(),
      score: attempt.score,
      total: attempt.total,
      percentage: attempt.percentage,
      passed: attempt.passed,
      submittedAt: attempt.submittedAt?.toISOString() ?? (attempt as any).createdAt?.toISOString(),
    }));
  }
}
'@

Write-ProjectFile "src/assessments/student-quizzes.controller.ts" @'
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { SubmitQuizDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard)
@Controller('student/quizzes')
export class StudentQuizzesController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Get(':assessmentId')
  @HttpCode(HttpStatus.OK)
  getQuiz(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest) {
    return this.assessmentsService.getStudentQuiz(assessmentId, req.user.sub, req.user.roles);
  }

  @Post(':assessmentId/submit')
  @HttpCode(HttpStatus.OK)
  submitQuiz(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest, @Body() body: SubmitQuizDto) {
    return this.assessmentsService.submitQuiz(assessmentId, req.user.sub, body.answers, req.user.roles);
  }

  @Get(':assessmentId/attempts')
  @HttpCode(HttpStatus.OK)
  getAttempts(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest) {
    return this.assessmentsService.getStudentAttempts(assessmentId, req.user.sub);
  }
}
'@

# ---------------------------------------------------------------- App module
Write-ProjectFile "src/app.module.ts" @'
import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import { Connection } from 'mongoose';

import { AccessModule } from './access/access.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AssessmentsModule } from './assessments/assessments.module';
import { AuthModule } from './auth/auth.module';
import { CohortsModule } from './cohorts/cohorts.module';
import configuration from './config/configuration';
import { CountersModule } from './counters/counters.module';
import { CoursesModule } from './courses/courses.module';
import { EligibilityModule } from './eligibility/eligibility.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { LearnerLevelsModule } from './learner-levels/learner-levels.module';
import { LessonsModule } from './lessons/lessons.module';
import { PaymentsModule } from './payments/payments.module';
import { PlacementQuestionsModule } from './placement-questions/placement-questions.module';
import { ProgrammesModule } from './programmes/programmes.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { RewardsModule } from './rewards/rewards.module';
import { SectionsModule } from './sections/sections.module';
import { SettingsModule } from './settings/settings.module';
import { SkillMasteryModule } from './skill-mastery/skill-mastery.module';
import { SkillsModule } from './skills/skills.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('database.uri'),
        onConnectionCreate: (connection: Connection) => {
          const logger = new Logger('MongoDB');
          connection.on('connected', () => logger.log('Database connected'));
          connection.on('error', (err) => logger.error('Database connection error', err));
          connection.on('disconnected', () => logger.warn('Database disconnected'));
          return connection;
        },
      }),
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60 }],
      errorMessage: 'Too many attempts. Wait a minute and try again.',
    }),
    // Global modules first
    CountersModule,
    SettingsModule,
    UsersModule,
    AccessModule,
    // Features
    AuthModule,
    ProgrammesModule,
    CohortsModule,
    LearnerLevelsModule,
    PlacementQuestionsModule,
    CoursesModule,
    SectionsModule,
    LessonsModule,
    AssessmentsModule,
    EnrollmentsModule,
    PaymentsModule,
    RewardsModule,
    SkillsModule,
    SkillMasteryModule,
    EligibilityModule,
    RecommendationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
'@

Write-Host ""
Write-Host "Done. Restart with: npm run start:dev"