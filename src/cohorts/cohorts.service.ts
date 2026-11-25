import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { Application } from '../applications/application.schema';
import { AuthUser } from '../auth/auth-user';
import { ProgrammeEnrollment } from '../programme-enrollments/programme-enrollment.schema';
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
    @InjectModel(Application.name) private readonly applicationModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<any>,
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

  /** Only cohorts nobody has applied to can be deleted. Others can be cancelled. */
  async remove(id: string): Promise<void> {
    const cohort = await this.cohortModel.findById(id).select('_id').lean().exec();
    if (!cohort) throw new NotFoundException('This cohort does not exist.');

    const [applications, learners] = await Promise.all([
      this.applicationModel.countDocuments({ cohortId: cohort._id }).exec(),
      this.enrollmentModel.countDocuments({ cohortId: cohort._id }).exec(),
    ]);
    if (applications > 0 || learners > 0) {
      throw new BadRequestException(
        `This cohort has ${applications} application${applications === 1 ? '' : 's'} and ${learners} learner${learners === 1 ? '' : 's'}. Set its status to Cancelled instead, so their records are kept.`,
      );
    }

    await this.cohortModel.findByIdAndDelete(id).exec();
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
