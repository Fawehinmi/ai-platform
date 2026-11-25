import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Course } from '../courses/course.schema';
import { EligibilityService } from '../eligibility/eligibility.service';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { Lesson } from '../lessons/lesson.schema';
import { PaymentStatus } from '../payments/payment.schema';
import { PaymentsService } from '../payments/payments.service';
import { PaystackService, PaystackTransaction } from '../paystack/paystack.service';
import { ProgrammeCheckoutService } from '../programme-enrollments/programme-checkout.service';
import { RewardsService } from '../rewards/rewards.service';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { UsersService } from '../users/users.service';
import { Enrollment, EnrollmentDocument, EnrollmentSource, EnrollmentStatus } from './enrollment.schema';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name);

  constructor(
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly quizAttemptModel: Model<any>,
    private readonly paymentsService: PaymentsService,
    private readonly rewardsService: RewardsService,
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
    private readonly eligibilityService: EligibilityService,
    private readonly skillMasteryService: SkillMasteryService,
    private readonly paystack: PaystackService,
    private readonly learnerAccess: LearnerAccessService,
    private readonly programmeCheckout: ProgrammeCheckoutService,
  ) {}

  // ---------------------------------------------------------------- Enrolling in a single course

  /** Free courses. Programme students get "programme students only" courses through their programme. */
  async enroll(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');

    const access = await this.learnerAccess.check(userId, courseId);
    if (access.allowed && access.enrollment) return access.enrollment;

    if (course.programmeOnly) {
      throw new ForbiddenException('This course is only for students of its programme.');
    }
    if (course.price > 0) {
      throw new BadRequestException('This course needs payment before you can enroll.');
    }
    await this.assertEligible(userId, courseId);
    return this.ensureEnrollment(userId, courseId, EnrollmentSource.FREE);
  }

  async initializePayment(userId: string, email: string, courseId: string) {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (course.programmeOnly) throw new ForbiddenException('This course is only for students of its programme.');
    if (!(course.price > 0)) throw new BadRequestException('This course is free. Enroll without paying.');

    const access = await this.learnerAccess.check(userId, courseId);
    if (access.allowed) throw new BadRequestException('You already have access to this course.');
    await this.assertEligible(userId, courseId);

    const frontendUrl = (this.configService.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    const checkout = await this.paystack.initialize({
      email,
      amountKobo: Math.round(course.price * 100),
      callbackUrl: `${frontendUrl}/learn/${courseId}`,
      metadata: { kind: 'course', userId, courseId },
    });

    await this.paymentsService.createPending(userId, courseId, checkout.reference, course.price);
    return { authorization_url: checkout.authorizationUrl, reference: checkout.reference };
  }

  /** Called when Paystack redirects the learner back after buying a course. */
  async verifyAndEnroll(userId: string, courseId: string, reference: string): Promise<EnrollmentDocument> {
    const payment = await this.paymentsService.findByReference(reference);
    if (payment && (payment.userId.toString() !== userId || String(payment.courseId) !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }
    if (payment?.status === PaymentStatus.SUCCESS) {
      return this.ensureEnrollment(userId, courseId, EnrollmentSource.PURCHASE);
    }
    const transaction = await this.paystack.verify(reference);
    return this.completeCoursePayment(transaction, { userId, courseId });
  }

  /** The single Paystack webhook, for course and programme payments. */
  async handlePaystackWebhook(signature: string, req: RawBodyRequest<Request>) {
    if (!req.rawBody) throw new BadRequestException('Missing request body');
    if (!this.paystack.isValidSignature(req.rawBody, signature)) {
      throw new BadRequestException('Invalid signature');
    }

    const body = req.body as { event?: string; data?: PaystackTransaction };
    if (body.event !== 'charge.success' || !body.data) return { status: 'ignored' };

    try {
      const metadata = this.paystack.readMetadata(body.data.metadata);
      if (metadata.kind === 'programme') await this.programmeCheckout.completeFromTransaction(body.data);
      else await this.completeCoursePayment(body.data);
    } catch (error) {
      // Answer 200 anyway so Paystack doesn't retry a payment we deliberately rejected
      this.logger.warn(`Webhook payment ${body.data.reference} was not applied: ${(error as Error).message}`);
      return { status: 'rejected' };
    }
    return { status: 'success' };
  }

  // ---------------------------------------------------------------- Reading enrollments and progress

  async findMyEnrollments(userId: string): Promise<EnrollmentDocument[]> {
    const enrollments = await this.enrollmentModel
      .find({ userId: oid(userId) })
      .populate('courseId')
      .sort({ enrolledAt: -1 })
      .exec();
    return enrollments.filter((enrollment) => Boolean(enrollment.courseId));
  }

  /** The learner's enrollment in a course, if they may open it now. */
  async findByCourse(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const access = await this.learnerAccess.check(userId, courseId);
    if (!access.allowed || !access.enrollment) {
      throw new NotFoundException(
        access.reason === 'programme_inactive'
          ? 'Your programme access is paused or has ended. Check your dashboard to continue.'
          : "You're not enrolled in this course.",
      );
    }
    return access.enrollment;
  }

  async markLessonComplete(userId: string, courseId: string, lessonId: string): Promise<EnrollmentDocument> {
    const enrollment = await this.findByCourse(userId, courseId);

    const lesson = await this.lessonModel.findOne({ _id: oid(lessonId), courseId: oid(courseId), isPublished: true }).exec();
    if (!lesson) throw new NotFoundException('This lesson is not part of the course.');

    if (lesson.assessmentId) {
      const assessment = await this.assessmentModel.findById(lesson.assessmentId).exec();
      if (assessment && assessment.isRequired && assessment.questions?.length > 0) {
        const passedAttempt = await this.quizAttemptModel
          .exists({ assessmentId: assessment._id, userId: oid(userId), passed: true })
          .exec();
        if (!passedAttempt) throw new BadRequestException('Pass the quiz before completing this lesson.');
      }
    }

    if (!enrollment.completedLessons.some((id) => id.toString() === lessonId)) {
      enrollment.completedLessons.push(oid(lessonId));
    }
    await this.recalculateProgress(enrollment, courseId, userId);
    await enrollment.save();
    return enrollment;
  }

  // ---------------------------------------------------------------- Helpers

  private async recalculateProgress(enrollment: EnrollmentDocument, courseId: string, userId: string): Promise<void> {
    const published = await this.lessonModel.find({ courseId: oid(courseId), isPublished: true }).select('_id').lean().exec();
    const publishedIds = new Set(published.map((lesson: { _id: Types.ObjectId }) => lesson._id.toString()));
    const completedCount = enrollment.completedLessons.filter((id) => publishedIds.has(id.toString())).length;
    const total = publishedIds.size;

    if (enrollment.status === EnrollmentStatus.COMPLETED) {
      enrollment.progressPercentage = 100;
      return;
    }

    enrollment.progressPercentage = total > 0 ? Math.round((completedCount / total) * 100) : 0;
    if (total > 0 && completedCount >= total) {
      enrollment.status = EnrollmentStatus.COMPLETED;
      enrollment.progressPercentage = 100;
      const course = await this.courseModel.findById(courseId).select('grantedSkills').lean().exec();
      const grantedSkillIds = ((course?.grantedSkills ?? []) as Types.ObjectId[]).map((id) => id.toString());
      await this.skillMasteryService.grantSkillsOnCourseCompletion(userId, courseId, grantedSkillIds);
    }
  }

  /** Checks a course payment and, only if everything matches, records it and enrolls the learner. */
  private async completeCoursePayment(
    transaction: PaystackTransaction,
    expected?: { userId: string; courseId: string },
  ): Promise<EnrollmentDocument> {
    const metadata = this.paystack.readMetadata(transaction.metadata);
    const userId: string | undefined = metadata.userId;
    const courseId: string | undefined = metadata.courseId;
    if (!userId || !courseId) throw new BadRequestException('This payment is missing its course details.');
    if (expected && (expected.userId !== userId || expected.courseId !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }

    const payment = await this.paymentsService.findByReference(transaction.reference);
    if (payment && (payment.userId.toString() !== userId || String(payment.courseId) !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }
    if (transaction.status !== 'success') {
      if (payment) await this.paymentsService.markFailed(transaction.reference);
      throw new BadRequestException("The payment didn't go through.");
    }
    if (transaction.currency !== 'NGN') throw new BadRequestException('This payment was made in the wrong currency.');

    let expectedKobo: number;
    if (payment) {
      expectedKobo = Math.round(payment.amount * 100);
    } else {
      const course = await this.courseModel.findById(courseId).exec();
      if (!course) throw new NotFoundException('This course no longer exists.');
      expectedKobo = Math.round(course.price * 100);
    }
    if (transaction.amount < expectedKobo) {
      throw new BadRequestException('The amount paid is less than the course price.');
    }

    const amountPaid = transaction.amount / 100;
    const newlyCompleted = payment
      ? await this.paymentsService.markSuccessful(transaction.reference, amountPaid)
      : await this.paymentsService.recordSuccessful(userId, courseId, transaction.reference, amountPaid);

    const enrollment = await this.ensureEnrollment(userId, courseId, EnrollmentSource.PURCHASE);
    if (newlyCompleted) await this.handleReferralReward(userId, amountPaid);
    return enrollment;
  }

  private findEnrollment(userId: string, courseId: string): Promise<EnrollmentDocument | null> {
    return this.enrollmentModel.findOne({ userId: oid(userId), courseId: oid(courseId) }).exec();
  }

  /**
   * Creates the enrollment if it doesn't exist. A course bought on its own after being opened
   * through a programme becomes a purchase, so it stays available if programme access ends.
   */
  private async ensureEnrollment(userId: string, courseId: string, source: EnrollmentSource): Promise<EnrollmentDocument> {
    const existing = await this.findEnrollment(userId, courseId);
    if (existing) {
      if (existing.source === EnrollmentSource.PROGRAMME && source !== EnrollmentSource.PROGRAMME) {
        existing.source = source;
        existing.programmeEnrollmentId = null;
        await existing.save();
      }
      return existing;
    }
    try {
      return await this.enrollmentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        progressPercentage: 0,
        completedLessons: [],
        source,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const created = await this.findEnrollment(userId, courseId);
        if (created) return created;
      }
      throw error;
    }
  }

  private async assertEligible(userId: string, courseId: string): Promise<void> {
    const eligibility = await this.eligibilityService.canEnroll(userId, courseId);
    if (!eligibility.allowed) {
      throw new ForbiddenException({
        message: "You haven't mastered the skills this course needs yet.",
        missingSkills: eligibility.missingSkills,
      });
    }
  }

  /** Pays the referrer once, on the referred learner's first successful purchase. */
  private async handleReferralReward(userId: string, amountPaid: number): Promise<void> {
    try {
      if ((await this.paymentsService.countSuccessful(userId)) !== 1) return;
      const user = await this.usersService.findById(userId);
      if (!user?.referredBy) return;

      const percent = this.configService.get<number>('referralRewardPercent') ?? 10;
      const reward = Math.round(amountPaid * percent) / 100;
      if (reward <= 0) return;
      await this.rewardsService.creditReferralReward(user.referredBy.toString(), userId, reward, percent);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return;
      this.logger.error('Referral reward failed', (error as Error)?.stack);
    }
  }
}
