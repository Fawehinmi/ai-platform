import { BadRequestException, Injectable, NotFoundException, RawBodyRequest } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Model, Types } from 'mongoose';
import { Enrollment, EnrollmentDocument, EnrollmentStatus } from './enrollment.schema';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PaymentsService } from '../payments/payments.service';
import * as crypto from 'crypto';

@Injectable()
export class EnrollmentsService {
    constructor(
        @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
        @InjectModel(Course.name) private readonly courseModel: Model<any>,
        @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
        private readonly paymentsService: PaymentsService,
        private readonly configService: ConfigService,
    ) {}

    async enroll(userId: string, courseId: string): Promise<EnrollmentDocument> {
        const course = await this.courseModel.findOne({ _id: new Types.ObjectId(courseId), isPublished: true }).exec();
        if (!course) {
            throw new NotFoundException(`Published course ${courseId} not found`);
        }

        if (course.price > 0) {
            throw new BadRequestException('Payment required for this course');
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
        }

        await enrollment.save();
        return enrollment;
    }
}
