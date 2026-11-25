import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type RewardDocument = HydratedDocument<Reward>;

export enum RewardType {
  REFERRAL = 'referral',
  DAILY_LOGIN = 'daily_login',
}

export enum RewardStatus {
  PENDING = 'pending',
  CREDITED = 'credited',
}

@Schema({ timestamps: true })
export class Reward {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(RewardType),
    required: true,
  })
  type: RewardType;

  @Prop({ type: Number, required: true, default: 0 })
  amount: number;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  referredUserId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(RewardStatus),
    default: RewardStatus.CREDITED,
  })
  status: RewardStatus;
}

export const RewardSchema = SchemaFactory.createForClass(Reward);
RewardSchema.index({ userId: 1, createdAt: -1 });
// A referred learner can only ever earn their referrer one referral reward.
RewardSchema.index(
  { referredUserId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: RewardType.REFERRAL } },
);
