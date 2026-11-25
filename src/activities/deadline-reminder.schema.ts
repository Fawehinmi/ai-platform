import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DeadlineReminderDocument = HydratedDocument<DeadlineReminder>;

/** Records a reminder so each learner gets it once per activity */
@Schema({ timestamps: true })
export class DeadlineReminder {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Activity', required: true }) activityId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ required: true }) dueAt: Date;
}

export const DeadlineReminderSchema = SchemaFactory.createForClass(DeadlineReminder);
DeadlineReminderSchema.index({ activityId: 1, userId: 1, dueAt: 1 }, { unique: true });
