import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { UserRole } from '../users/roles';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);

/**
 * Who can run a cohort's classes and attendance: admins, the programme's coordinators,
 * the cohort's coordinators, and instructors who teach a course in the programme.
 */
@Injectable()
export class CohortAccessService {
  constructor(
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    private readonly access: CourseAccessService,
  ) {}

  /** Cohorts this person may manage, or "all" for admins */
  async manageableCohortIds(user: AuthUser): Promise<Types.ObjectId[] | 'all'> {
    if (this.access.isAdmin(user)) return 'all';

    const programmeIds = new Set((await this.access.coordinatedProgrammeIds(user)).map((id) => id.toString()));
    if (user.roles.includes(UserRole.INSTRUCTOR)) {
      const taught = await this.courseModel
        .find({ instructors: oid(user.sub), programmeId: { $ne: null } })
        .select('programmeId')
        .lean()
        .exec();
      for (const course of taught) programmeIds.add(course.programmeId.toString());
    }

    const cohorts = await this.cohortModel
      .find({ $or: [{ programmeId: { $in: [...programmeIds].map(oid) } }, { coordinators: oid(user.sub) }] })
      .select('_id')
      .lean()
      .exec();
    return cohorts.map((cohort: any) => cohort._id);
  }

  /** The cohorts themselves, newest first, for pickers */
  async listManageable(user: AuthUser) {
    const allowed = await this.manageableCohortIds(user);
    const filter = allowed === 'all' ? {} : { _id: { $in: allowed } };
    return this.cohortModel
      .find(filter)
      .select('name programmeId startDate endDate mode venue meetingInfo status')
      .populate('programmeId', 'title')
      .sort({ startDate: -1 })
      .lean()
      .exec();
  }

  async assertCohort(user: AuthUser, cohortId: string | Types.ObjectId) {
    const cohort = await this.cohortModel.findById(cohortId).lean().exec();
    if (!cohort) throw new NotFoundException('This cohort does not exist.');
    const allowed = await this.manageableCohortIds(user);
    if (allowed !== 'all' && !allowed.some((id) => id.toString() === cohort._id.toString())) {
      throw new ForbiddenException("You don't teach or coordinate this cohort.");
    }
    return cohort;
  }
}
