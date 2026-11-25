import { Injectable } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { User } from '../users/users.schema';
import {
  ProgrammeEnrollment,
  ProgrammeEnrollmentDocument,
  ProgrammeEnrollmentStatus,
  ProgrammeTrack,
} from './programme-enrollment.schema';
import { ProgrammeEnrollmentsService } from './programme-enrollments.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const MAX_ROWS = 5000;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class ListProgrammeLearnersDto {
  @IsOptional() @IsMongoId()
  programmeId?: string;

  @IsOptional() @IsMongoId()
  cohortId?: string;

  @IsOptional() @IsEnum(ProgrammeTrack)
  track?: ProgrammeTrack;

  @IsOptional() @IsEnum(ProgrammeEnrollmentStatus)
  status?: ProgrammeEnrollmentStatus;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
}

@Injectable()
export class ProgrammeLearnersService {
  constructor(
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<ProgrammeEnrollmentDocument>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly enrollments: ProgrammeEnrollmentsService,
  ) {}

  /**
   * Everyone in a programme, with their current status worked out.
   * Status depends on today's date (overdue, expired), so filtering by status happens after loading.
   */
  async list(user: AuthUser, query: ListProgrammeLearnersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const filter: Record<string, unknown> = {
      status: { $nin: [ProgrammeEnrollmentStatus.WITHDRAWN, ProgrammeEnrollmentStatus.UPGRADED] },
    };
    if (query.programmeId) filter.programmeId = oid(query.programmeId);
    if (query.cohortId) filter.cohortId = oid(query.cohortId);
    if (query.track) filter.track = query.track;
    if (query.search?.trim()) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      const people = await this.userModel
        .find({ $or: [{ email: pattern }, { firstName: pattern }, { lastName: pattern }, { studentId: pattern }] })
        .select('_id')
        .limit(1000)
        .lean()
        .exec();
      filter.userId = { $in: people.map((person: any) => person._id) };
    }

    const scope = await this.staffScope(user);
    const rows = await this.enrollmentModel
      .find({ $and: [scope, filter] } as any)
      .populate('userId', 'firstName lastName email studentId phone')
      .populate('programmeId', 'title slug')
      .populate('cohortId', 'name startDate')
      .sort({ createdAt: -1 })
      .limit(MAX_ROWS)
      .lean()
      .exec();

    const now = new Date();
    const withStatus = rows.map((row: any) => {
      const unpaid = [...(row.instalments ?? [])].sort((a: any, b: any) => a.number - b.number).find((item: any) => !item.paidAt) ?? null;
      return { ...row, status: this.enrollments.effectiveStatus(row, now), nextInstalment: unpaid };
    });

    const statusCounts: Record<string, number> = {};
    let paid = 0;
    let outstanding = 0;
    for (const row of withStatus) {
      statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1;
      paid += row.amountPaid ?? 0;
      if (row.status !== ProgrammeEnrollmentStatus.AWAITING_PAYMENT) outstanding += Math.max(0, (row.totalPrice ?? 0) - (row.amountPaid ?? 0));
    }

    const filtered = query.status ? withStatus.filter((row) => row.status === query.status) : withStatus;
    return {
      items: filtered.slice((page - 1) * limit, page * limit),
      total: filtered.length,
      page,
      limit,
      statusCounts,
      totals: { paid: Math.round(paid), outstanding: Math.round(outstanding) },
      truncated: rows.length === MAX_ROWS,
    };
  }

  /** Admins see everyone; coordinators see their programmes and cohorts */
  private async staffScope(user: AuthUser): Promise<Record<string, unknown>> {
    if (this.access.isAdmin(user)) return {};
    const programmes = await this.access.coordinatedProgrammeIds(user);
    const cohorts = await this.cohortModel.find({ coordinators: oid(user.sub) }).select('_id').lean().exec();
    return { $or: [{ programmeId: { $in: programmes } }, { cohortId: { $in: cohorts.map((cohort: any) => cohort._id) } }] };
  }
}
