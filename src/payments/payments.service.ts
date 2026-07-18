import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Payment, PaymentDocument, PaymentStatus, PaymentType } from './payment.schema';

@Injectable()
export class PaymentsService {
    constructor(
        @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    ) {}

    /**
     * Record a successful payment. Idempotent — if the reference already exists
     * for this user, we return the existing record rather than throwing.
     */
    async recordPayment(
        userId: string,
        courseId: string,
        reference: string,
        amount: number,
        type: PaymentType = PaymentType.COURSE,
    ): Promise<PaymentDocument> {
        const existing = await this.paymentModel.findOne({ reference }).exec();
        if (existing) {
            return existing;
        }

        return this.paymentModel.create({
            userId: new Types.ObjectId(userId) as any,
            courseId: new Types.ObjectId(courseId) as any,
            type,
            reference,
            amount,
            status: PaymentStatus.SUCCESS,
        });
    }

    /**
     * Return all payments for a user, most recent first, with course title populated.
     */
    async getMyPayments(userId: string): Promise<PaymentDocument[]> {
        return this.paymentModel
            .find({ userId: new Types.ObjectId(userId) as any })
            .populate('courseId', 'title thumbnail')
            .sort({ createdAt: -1 })
            .exec();
    }

    /**
     * Return ALL payments across all users (admin only), most recent first.
     */
    async getAllPayments(): Promise<PaymentDocument[]> {
        return this.paymentModel
            .find()
            .populate('userId', 'name email')
            .populate('courseId', 'title')
            .sort({ createdAt: -1 })
            .exec();
    }
}
