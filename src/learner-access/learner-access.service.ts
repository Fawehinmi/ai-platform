import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { Enrollment, EnrollmentDocument, EnrollmentSource } from '../enrollments/enrollment.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { ProgrammeEnrollmentsService } from '../programme-enrollments/programme-enrollments.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);

export interface CourseAccessResult {
  allowed: boolean;
  enrollment: EnrollmentDocument | null;
  /** Why access was refused */
  reason?: 'not_enrolled' | 'programme_inactive';
}

/**
 * A learner can open a course when they:
 * - bought it or enrolled in it for free, or
 * - have an active or completed programme enrollment for the programme the course belongs to,
 *   and its access period hasn't ended.
 * Programme students get a course enrollment (for progress) the first time they open the course.
 */
@Injectable()
export class LearnerAccessService {
  constructor(
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    private readonly programmeEnrollments: ProgrammeEnrollmentsService,
  ) {}

  async check(userId: string, courseId: string): Promise<CourseAccessResult> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(courseId)) {
      return { allowed: false, enrollment: null, reason: 'not_enrolled' };
    }

    const enrollment = await this.enrollmentModel.findOne({ userId: oid(userId), courseId: oid(courseId) }).exec();
    if (enrollment && enrollment.source !== EnrollmentSource.PROGRAMME) {
      return { allowed: true, enrollment };
    }

    const course = await this.courseModel.findById(courseId).select('programmeId').lean().exec();
    if (course?.programmeId) {
      const candidates = await this.programmeEnrollmentModel
        .find({
          userId: oid(userId),
          programmeId: course.programmeId,
          status: {
            $in: [ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE, ProgrammeEnrollmentStatus.COMPLETED],
          },
        })
        .lean()
        .exec();
      const open = candidates.filter((candidate: any) => this.programmeEnrollments.givesCourseAccess(candidate));
      // A place they are still studying in comes before one they have completed
      const current = open.find((candidate: any) => candidate.status !== ProgrammeEnrollmentStatus.COMPLETED) ?? open[0];
      if (current) {
        let ensured = enrollment ?? (await this.createProgrammeCourseEnrollment(userId, courseId, current._id));
        // Keep the link pointing at the current programme enrollment (e.g. after upgrading to a cohort)
        if (ensured.programmeEnrollmentId?.toString() !== current._id.toString()) {
          ensured.programmeEnrollmentId = current._id;
          ensured = await ensured.save();
        }
        return { allowed: true, enrollment: ensured };
      }
    }

    return { allowed: false, enrollment, reason: enrollment ? 'programme_inactive' : 'not_enrolled' };
  }

  /** The cohort start date when the learner studies this course in a cohort, otherwise null (no weekly release) */
  async cohortStartFor(userId: string, courseId: string): Promise<Date | null> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(courseId)) return null;
    const enrollment = await this.enrollmentModel
      .findOne({ userId: oid(userId), courseId: oid(courseId) })
      .select('source programmeEnrollmentId')
      .lean()
      .exec();
    if (!enrollment || enrollment.source !== EnrollmentSource.PROGRAMME || !enrollment.programmeEnrollmentId) return null;

    const programmeEnrollment = await this.programmeEnrollmentModel
      .findById(enrollment.programmeEnrollmentId)
      .select('track cohortId')
      .lean()
      .exec();
    if (!programmeEnrollment || programmeEnrollment.track !== ProgrammeTrack.COHORT || !programmeEnrollment.cohortId) return null;

    const cohort = await this.cohortModel.findById(programmeEnrollment.cohortId).select('startDate').lean().exec();
    return cohort?.startDate ? new Date(cohort.startDate) : null;
  }

  private async createProgrammeCourseEnrollment(userId: string, courseId: string, programmeEnrollmentId: Types.ObjectId) {
    try {
      return await this.enrollmentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        progressPercentage: 0,
        completedLessons: [],
        source: EnrollmentSource.PROGRAMME,
        programmeEnrollmentId,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const existing = await this.enrollmentModel.findOne({ userId: oid(userId), courseId: oid(courseId) }).exec();
        if (existing) return existing;
      }
      throw error;
    }
  }
}
