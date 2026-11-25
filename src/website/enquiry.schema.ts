import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type EnquiryDocument = HydratedDocument<Enquiry>;

export enum EnquiryTopic {
  PROGRAMMES = 'programmes',
  SHORT_COURSES = 'short_courses',
  ROBOTICS = 'robotics',
  PAYMENTS = 'payments',
  PARTNERSHIP = 'partnership',
  OTHER = 'other',
}

export enum EnquiryStatus {
  NEW = 'new',
  REPLIED = 'replied',
  CLOSED = 'closed',
}

/** A message sent from the contact form */
@Schema({ timestamps: true })
export class Enquiry {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true, trim: true, lowercase: true }) email: string;
  @Prop({ default: '' }) phone: string;
  @Prop({ type: String, enum: Object.values(EnquiryTopic), default: EnquiryTopic.OTHER }) topic: EnquiryTopic;
  @Prop({ required: true }) message: string;
  @Prop({ type: String, enum: Object.values(EnquiryStatus), default: EnquiryStatus.NEW }) status: EnquiryStatus;
  @Prop({ default: '' }) staffNote: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null }) handledBy?: Types.ObjectId | null;
  @Prop() handledAt?: Date;
  createdAt?: Date;
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ status: 1, createdAt: -1 });
EnquirySchema.index({ email: 1, createdAt: -1 });
