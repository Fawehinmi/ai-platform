import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Course } from '../courses/course.schema';
import { EligibilityService } from '../eligibility/eligibility.service';
import { Lesson } from '../lessons/lesson.schema';
import { PaymentStatus } from '../payments/payment.schema';
import { PaymentsService } from '../payments/payments.service';
import { RewardsService } from '../rewards/rewards.service';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { UsersService } from '../users/users.service';
import { Enrollment, EnrollmentDocument, EnrollmentStatus } from './enrollment.schema';

const oid = (id: string) => new Types.ObjectId(id);

interface PaystackTransaction {
  status: string;
  reference: string;
  /** In kobo */
  amount: number;
  currency: string;
  metadata?: { userId?: string; courseId?: string } | string | null;
}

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
  ) {}

  // ---------------------------------------------------------------------------
  // Enrolling
  // ---------------------------------------------------------------------------

  /** Free courses only. Paid courses go through initializePayment. */
  async enroll(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');

    const existing = await this.findEnrollment(userId, courseId);
    if (existing) return existing;

    if (course.price > 0) {
      throw new BadRequestException('This course needs payment before you can enroll.');
    }
    await this.assertEligible(userId, courseId);
    return this.ensureEnrollment(userId, courseId);
  }

  async initializePayment(userId: string, email: string, courseId: string) {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (!(course.price > 0)) throw new BadRequestException('This course is free. Enroll without paying.');
    if (await this.findEnrollment(userId, courseId)) {
      throw new BadRequestException("You're already enrolled in this course.");
    }
    await this.assertEligible(userId, courseId);

    const frontendUrl = (this.configService.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    let checkout: { authorization_url: string; reference: string };
    try {
      const response = await axios.post(
        'https://api.paystack.co/transaction/initialize',
        {
          email,
          amount: Math.round(course.price * 100),
          currency: 'NGN',
          callback_url: `${frontendUrl}/learn/${courseId}`,
          metadata: { userId, courseId },
        },
        { headers: { Authorization: `Bearer ${this.paystackKey()}`, 'Content-Type': 'application/json' } },
      );
      if (!response.data?.status) throw new Error(response.data?.message ?? 'Paystack refused the request');
      checkout = response.data.data;
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment page didn't open: ${error.response?.data?.message ?? error.message}`);
    }

    await this.paymentsService.createPending(userId, courseId, checkout.reference, course.price);
    return { authorization_url: checkout.authorization_url, reference: checkout.reference };
  }

  /** Called when Paystack redirects the learner back. */
  async verifyAndEnroll(userId: string, courseId: string, reference: string): Promise<EnrollmentDocument> {
    const payment = await this.paymentsService.findByReference(reference);
    if (payment && (payment.userId.toString() !== userId || String(payment.courseId) !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }
    if (payment?.status === PaymentStatus.SUCCESS) {
      return this.ensureEnrollment(userId, courseId);
    }

    const transaction = await this.fetchTransaction(reference);
    return this.completePayment(transaction, { userId, courseId });
  }

  async handlePaystackWebhook(signature: string, req: RawBodyRequest<Request>) {
    const secretKey = this.paystackKey();
    if (!req.rawBody) throw new BadRequestException('Missing request body');

    const expected = createHmac('sha512', secretKey).update(req.rawBody).digest('hex');
    if (!this.safeEqual(expected, signature)) {
      throw new BadRequestException('Invalid signature');
    }

    const body = req.body as { event?: string; data?: PaystackTransaction };
    if (body.event !== 'charge.success' || !body.data) {
      return { status: 'ignored' };
    }

    try {
      await this.completePayment(body.data);
    } catch (error) {
      // Answer 200 anyway so Paystack doesn't retry a payment we have deliberately rejected.
      this.logger.warn(`Webhook payment ${body.data.reference} was not applied: ${(error as Error).message}`);
      return { status: 'rejected' };
    }
    return { status: 'success' };
  }

  // ---------------------------------------------------------------------------
  // Reading enrollments and progress
  // ---------------------------------------------------------------------------

  async findMyEnrollments(userId: string): Promise<EnrollmentDocument[]> {
    const enrollments = await this.enrollmentModel
      .find({ userId: oid(userId) })
      .populate('courseId')
      .sort({ enrolledAt: -1 })
      .exec();
    // Leave out enrollments whose course has been deleted
    return enrollments.filter((enrollment) => Boolean(enrollment.courseId));
  }

  async findByCourse(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const enrollment = await this.findEnrollment(userId, courseId);
    if (!enrollment) throw new NotFoundException("You're not enrolled in this course.");
    return enrollment;
  }

  async markLessonComplete(userId: string, courseId: string, lessonId: string): Promise<EnrollmentDocument> {
    const enrollment = await this.findByCourse(userId, courseId);

    // The lesson must be a published lesson of this course
    const lesson = await this.lessonModel.findOne({ _id: oid(lessonId), courseId: oid(courseId), isPublished: true }).exec();
    if (!lesson) {
      throw new NotFoundException('This lesson is not part of the course.');
    }

    // A required quiz must be passed first
    if (lesson.assessmentId) {
      const assessment = await this.assessmentModel.findById(lesson.assessmentId).exec();
      if (assessment && assessment.isRequired && assessment.questions?.length > 0) {
        const passedAttempt = await this.quizAttemptModel
          .exists({ assessmentId: assessment._id, userId: oid(userId), passed: true })
          .exec();
        if (!passedAttempt) {
          throw new BadRequestException('Pass the quiz before completing this lesson.');
        }
      }
    }

    if (!enrollment.completedLessons.some((id) => id.toString() === lessonId)) {
      enrollment.completedLessons.push(oid(lessonId));
    }

    await this.recalculateProgress(enrollment, courseId, userId);
    await enrollment.save();
    return enrollment;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /** Progress counts only lessons that are published and still exist. */
  private async recalculateProgress(enrollment: EnrollmentDocument, courseId: string, userId: string): Promise<void> {
    const published = await this.lessonModel.find({ courseId: oid(courseId), isPublished: true }).select('_id').lean().exec();
    const publishedIds = new Set(published.map((lesson: { _id: Types.ObjectId }) => lesson._id.toString()));
    const completedCount = enrollment.completedLessons.filter((id) => publishedIds.has(id.toString())).length;
    const total = publishedIds.size;

    const alreadyCompleted = enrollment.status === EnrollmentStatus.COMPLETED;
    if (alreadyCompleted) {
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

  /** Checks a Paystack transaction and, only if everything matches, records it and enrolls the learner. */
  private async completePayment(
    transaction: PaystackTransaction,
    expected?: { userId: string; courseId: string },
  ): Promise<EnrollmentDocument> {
    const metadata = this.readMetadata(transaction.metadata);
    const userId = metadata.userId;
    const courseId = metadata.courseId;
    if (!userId || !courseId) {
      throw new BadRequestException('This payment is missing its course details.');
    }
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
    if (transaction.currency !== 'NGN') {
      throw new BadRequestException('This payment was made in the wrong currency.');
    }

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

    const enrollment = await this.ensureEnrollment(userId, courseId);
    if (newlyCompleted) {
      await this.handleReferralReward(userId, amountPaid);
    }
    return enrollment;
  }

  private async fetchTransaction(reference: string): Promise<PaystackTransaction> {
    try {
      const response = await axios.get(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${this.paystackKey()}` },
      });
      return response.data.data as PaystackTransaction;
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment couldn't be checked: ${error.response?.data?.message ?? error.message}`);
    }
  }

  private readMetadata(raw: PaystackTransaction['metadata']): { userId?: string; courseId?: string } {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return {};
      }
    }
    return raw;
  }

  private paystackKey(): string {
    const key = this.configService.get<string>('paystack.secretKey');
    if (!key) throw new ServiceUnavailableException('Payments are not configured yet.');
    return key;
  }

  private safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  private findEnrollment(userId: string, courseId: string): Promise<EnrollmentDocument | null> {
    return this.enrollmentModel.findOne({ userId: oid(userId), courseId: oid(courseId) }).exec();
  }

  /** Creates the enrollment if it doesn't exist. Safe if called twice at the same moment. */
  private async ensureEnrollment(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const existing = await this.findEnrollment(userId, courseId);
    if (existing) return existing;
    try {
      return await this.enrollmentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        progressPercentage: 0,
        completedLessons: [],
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
      if ((error as { code?: number }).code === 11000) return; // already credited
      this.logger.error('Referral reward failed', (error as Error)?.stack);
    }
  }
}
