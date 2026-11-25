import { BadRequestException, ForbiddenException, Injectable, NotFoundException, RawBodyRequest } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Model, Types } from 'mongoose';
import { Enrollment, EnrollmentDocument, EnrollmentStatus } from './enrollment.schema';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { PaymentsService } from '../payments/payments.service';
import { RewardsService } from '../rewards/rewards.service';
import { UsersService } from '../users/users.service';
import { EligibilityService } from '../eligibility/eligibility.service';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import * as crypto from 'crypto';

@Injectable()
export class EnrollmentsService {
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

    async enroll(userId: string, courseId: string): Promise<EnrollmentDocument> {
        const course = await this.courseModel
            .findOne({ _id: new Types.ObjectId(courseId), isPublished: true })
            .populate('requiredSkills', 'name category')
            .exec();
        if (!course) {
            throw new NotFoundException(`Published course ${courseId} not found`);
        }

        if (course.price > 0) {
            throw new BadRequestException('Payment required for this course');
        }

        // ── Skill gate ──────────────────────────────────────────────────────────
        const eligibility = await this.eligibilityService.canEnroll(userId, courseId);
        if (!eligibility.allowed) {
            throw new ForbiddenException({
                message: 'You have not mastered the required skills for this course',
                missingSkills: eligibility.missingSkills,
            });
        }

        const existing = await this.enrollmentModel.findOne({
            userId: new Types.ObjectId(userId) as any,
            courseId: new Types.ObjectId(courseId) as any,
        }).exec();

        if (existing) {
            return existing;
        }

        const enrollment = await this.enrollmentModel.create({
            userId: new Types.ObjectId(userId) as any,
            courseId: new Types.ObjectId(courseId) as any,
            progressPercentage: 0,
            completedLessons: [],
        });

        return enrollment;
    }

    async initializePayment(userId: string, email: string, courseId: string, callbackUrl: string) {
        const course = await this.courseModel.findOne({ _id: new Types.ObjectId(courseId), isPublished: true }).exec();
        if (!course) {
            throw new NotFoundException(`Published course ${courseId} not found`);
        }

        if (course.price <= 0) {
            throw new BadRequestException('Course is free, use regular enroll');
        }

        const secretKey = this.configService.get<string>('paystack.secretKey');
        if (!secretKey) {
            throw new Error('Paystack secret key not configured');
        }

        try {
            const response = await axios.post(
                'https://api.paystack.co/transaction/initialize',
                {
                    email,
                    amount: course.price * 100, // convert NGN to kobo
                    callback_url: callbackUrl,
                    metadata: {
                        userId,
                        courseId,
                    },
                },
                {
                    headers: {
                        Authorization: `Bearer ${secretKey}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            if (!response.data.status) {
                throw new BadRequestException('Failed to initialize payment');
            }

            return {
                authorization_url: response.data.data.authorization_url,
                reference: response.data.data.reference,
            };
        } catch (error: any) {
            throw new BadRequestException(`Payment initialization failed: ${error.response?.data?.message || error.message}`);
        }
    }

    async verifyAndEnroll(userId: string, courseId: string, reference: string) {
        const course = await this.courseModel.findOne({ _id: new Types.ObjectId(courseId), isPublished: true }).exec();
        if (!course) {
            throw new NotFoundException(`Published course ${courseId} not found`);
        }

        const secretKey = this.configService.get<string>('paystack.secretKey');
        if (!secretKey) throw new Error('Paystack secret key not configured');

        try {
            const response = await axios.get(`https://api.paystack.co/transaction/verify/${reference}`, {
                headers: { Authorization: `Bearer ${secretKey}` },
            });
            const data = response.data.data;
            if (data.status !== 'success') {
                throw new BadRequestException('Payment was not successful');
            }
            const amountPaid = data.amount / 100;

            // Record payment (idempotent)
            await this.paymentsService.recordPayment(userId, courseId, reference, amountPaid);

            // Check if this is the user's first payment and credit referral reward
            await this.handleReferralReward(userId, amountPaid);

            // Find or create enrollment
            const existing = await this.enrollmentModel.findOne({
                userId: new Types.ObjectId(userId) as any,
                courseId: new Types.ObjectId(courseId) as any,
            }).exec();

            if (existing) return existing;

            return this.enrollmentModel.create({
                userId: new Types.ObjectId(userId) as any,
                courseId: new Types.ObjectId(courseId) as any,
                progressPercentage: 0,
                completedLessons: [],
            });
        } catch (error: any) {
            if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
            throw new BadRequestException(`Payment verification failed: ${error.message}`);
        }
    }

    async handlePaystackWebhook(signature: string, req: RawBodyRequest<Request>) {
        const secretKey = this.configService.get<string>('paystack.secretKey');
        if (!secretKey) {
            throw new Error('Paystack secret key not configured');
        }

        // Verify signature
        const hash = crypto.createHmac('sha512', secretKey).update(req.rawBody as Buffer).digest('hex');
        if (hash !== signature) {
            throw new BadRequestException('Invalid signature');
        }

        const body = req.body as any;
        const event = body.event;

        if (event === 'charge.success') {
            const data = body.data;
            const reference = data.reference;
            const amountPaid = data.amount / 100; // convert kobo to NGN
            const userId = data.metadata?.userId;
            const courseId = data.metadata?.courseId;

            if (!userId || !courseId) {
                // If metadata is missing, we cannot enroll the user, just return
                return { status: 'ignored', reason: 'Missing metadata' };
            }

            // Record the payment (idempotent)
            await this.paymentsService.recordPayment(userId, courseId, reference, amountPaid);

            // Credit referral reward if applicable
            await this.handleReferralReward(userId, amountPaid);

            // Check if enrollment exists
            const existing = await this.enrollmentModel.findOne({
                userId: new Types.ObjectId(userId) as any,
                courseId: new Types.ObjectId(courseId) as any,
            }).exec();

            if (!existing) {
                // Create enrollment
                await this.enrollmentModel.create({
                    userId: new Types.ObjectId(userId) as any,
                    courseId: new Types.ObjectId(courseId) as any,
                    progressPercentage: 0,
                    completedLessons: [],
                });
            }
        }

        return { status: 'success' };
    }

    async findMyEnrollments(userId: string): Promise<EnrollmentDocument[]> {
        return this.enrollmentModel.find({ userId: new Types.ObjectId(userId) as any })
            .populate('courseId')
            .sort({ enrolledAt: -1 })
            .exec();
    }

    async findByCourse(userId: string, courseId: string): Promise<EnrollmentDocument> {
        const enrollment = await this.enrollmentModel.findOne({
            userId: new Types.ObjectId(userId) as any,
            courseId: new Types.ObjectId(courseId) as any,
        }).exec();

        if (!enrollment) {
            throw new NotFoundException(`Enrollment for course ${courseId} not found`);
        }
        return enrollment;
    }

    async markLessonComplete(userId: string, courseId: string, lessonId: string): Promise<EnrollmentDocument> {
        const enrollment = await this.findByCourse(userId, courseId);

        const lesson = await this.lessonModel.findById(lessonId).exec();
        if (!lesson) {
            throw new NotFoundException(`Lesson ${lessonId} not found`);
        }

        // Validate quiz requirement if lesson has an assessment
        if (lesson.assessmentId) {
            const assessment = await this.assessmentModel.findById(lesson.assessmentId).exec();
            if (assessment && assessment.isRequired && assessment.questions?.length > 0) {
                const passedAttempt = await this.quizAttemptModel.findOne({
                    assessmentId: assessment._id,
                    userId: new Types.ObjectId(userId) as any,
                    passed: true,
                }).exec();

                if (!passedAttempt) {
                    throw new BadRequestException('You must pass the quiz before completing this lesson');
                }
            }
        }

        const lessonObjId = new Types.ObjectId(lessonId) as any;

        // If already completed, just return
        if (enrollment.completedLessons.includes(lessonObjId)) {
            return enrollment;
        }

        // Add to completed lessons
        enrollment.completedLessons.push(lessonObjId);

        // Recalculate progress
        const totalLessons = await this.lessonModel.countDocuments({ courseId: new Types.ObjectId(courseId) as any }).exec();

        if (totalLessons > 0) {
            enrollment.progressPercentage = Math.round((enrollment.completedLessons.length / totalLessons) * 100);
        } else {
            enrollment.progressPercentage = 100;
        }

        if (enrollment.progressPercentage >= 100) {
            enrollment.status = EnrollmentStatus.COMPLETED;
            enrollment.progressPercentage = 100;

            // ── Auto-grant grantedSkills on course completion ──────────────────
            const course = await this.courseModel
                .findById(courseId)
                .populate('grantedSkills', '_id')
                .exec();
            if (course) {
                const grantedSkillIds = ((course.grantedSkills ?? []) as any[]).map(
                    (s: any) => s._id.toString(),
                );
                await this.skillMasteryService.grantSkillsOnCourseCompletion(
                    userId,
                    courseId,
                    grantedSkillIds,
                );
            }
        }

        await enrollment.save();
        return enrollment;
    }

    /**
     * If the user was referred and this is their first payment,
     * credit the referrer with 10% of the purchase amount.
     * Idempotent — won't double-credit.
     */
    private async handleReferralReward(userId: string, amountPaid: number): Promise<void> {
        try {
            // Only trigger on first payment
            const allPayments = await this.paymentsService.getMyPayments(userId);
            if (allPayments.length !== 1) return; // not the first payment

            const user = await this.usersService.findById(userId);
            if (!user?.referredBy) return; // not a referred user

            const referrerId = user.referredBy.toString();

            // Check if reward already exists (idempotency guard)
            const alreadyRewarded = await this.rewardsService.referralRewardExists(referrerId, userId);
            if (alreadyRewarded) return;

            const rewardAmount = Math.round(amountPaid * 0.1 * 100) / 100; // 10%
            await this.rewardsService.creditReferralReward(referrerId, userId, rewardAmount);
        } catch (err) {
            // Log but don't fail the payment flow
            console.error('Referral reward error:', err);
        }
    }
}
