import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Payment, PaymentDocument, PaymentStatus, PaymentType } from './payment.schema';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class PaymentsService {
  constructor(@InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>) {}

  findByReference(reference: string): Promise<PaymentDocument | null> {
    return this.paymentModel.findOne({ reference }).exec();
  }

  /** Recorded when checkout starts, so the amount and buyer can be checked later. */
  createPending(userId: string, courseId: string, reference: string, amount: number): Promise<PaymentDocument> {
    return this.paymentModel.create({
      userId: oid(userId),
      courseId: oid(courseId),
      type: PaymentType.COURSE,
      reference,
      amount,
      currency: 'NGN',
      status: PaymentStatus.PENDING,
    });
  }

  /**
   * Marks a payment as paid. Returns true only for the call that actually changed it,
   * so follow-up work (like referral rewards) runs exactly once even if the redirect
   * and the webhook arrive at the same time.
   */
  async markSuccessful(reference: string, amountPaid: number): Promise<boolean> {
    const previous = await this.paymentModel
      .findOneAndUpdate(
        { reference, status: { $ne: PaymentStatus.SUCCESS } },
        { $set: { status: PaymentStatus.SUCCESS, amount: amountPaid, paidAt: new Date() } },
      )
      .exec();
    return previous !== null;
  }

  /** For payments started before pending records existed. Returns true if newly recorded. */
  async recordSuccessful(userId: string, courseId: string, reference: string, amountPaid: number): Promise<boolean> {
    try {
      await this.paymentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        type: PaymentType.COURSE,
        reference,
        amount: amountPaid,
        currency: 'NGN',
        status: PaymentStatus.SUCCESS,
        paidAt: new Date(),
      });
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return false;
      throw error;
    }
  }

  async markFailed(reference: string): Promise<void> {
    await this.paymentModel.updateOne({ reference, status: PaymentStatus.PENDING }, { $set: { status: PaymentStatus.FAILED } }).exec();
  }

  countSuccessful(userId: string): Promise<number> {
    return this.paymentModel.countDocuments({ userId: oid(userId), status: PaymentStatus.SUCCESS }).exec();
  }

  /** A learner's payments, most recent first. Unfinished checkouts are left out. */
  getMyPayments(userId: string): Promise<PaymentDocument[]> {
    return this.paymentModel
      .find({ userId: oid(userId), status: { $in: [PaymentStatus.SUCCESS, PaymentStatus.FAILED] } })
      .populate('courseId', 'title thumbnail')
      .sort({ createdAt: -1 })
      .exec();
  }

  /** Every payment on the platform, for admins. */
  getAllPayments(): Promise<PaymentDocument[]> {
    return this.paymentModel
      .find()
      .populate('userId', 'firstName lastName email')
      .populate('courseId', 'title')
      .sort({ createdAt: -1 })
      .exec();
  }
}
