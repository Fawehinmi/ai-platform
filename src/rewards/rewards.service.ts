import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Reward, RewardDocument, RewardStatus, RewardType } from './reward.schema';

@Injectable()
export class RewardsService {
  constructor(@InjectModel(Reward.name) private readonly rewardModel: Model<RewardDocument>) {}

  /**
   * Credits the referrer. A unique index guarantees this can only happen once
   * per referred learner; a second attempt throws a duplicate-key error.
   */
  creditReferralReward(referrerId: string, referredUserId: string, amount: number, percent = 10): Promise<RewardDocument> {
    return this.rewardModel.create({
      userId: new Types.ObjectId(referrerId),
      type: RewardType.REFERRAL,
      amount,
      description: `${percent}% of a referred learner's first course purchase`,
      referredUserId: new Types.ObjectId(referredUserId),
      status: RewardStatus.CREDITED,
    });
  }

  async referralRewardExists(referrerId: string, referredUserId: string): Promise<boolean> {
    const existing = await this.rewardModel.exists({
      userId: new Types.ObjectId(referrerId),
      type: RewardType.REFERRAL,
      referredUserId: new Types.ObjectId(referredUserId),
    });
    return Boolean(existing);
  }

  getUserRewards(userId: string): Promise<RewardDocument[]> {
    return this.rewardModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('referredUserId', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .exec();
  }

  async getRewardSummary(userId: string): Promise<{ totalEarned: number; rewardCount: number; rewards: RewardDocument[] }> {
    const rewards = await this.getUserRewards(userId);
    const totalEarned = rewards.reduce((sum, reward) => sum + (reward.amount || 0), 0);
    return { totalEarned, rewardCount: rewards.length, rewards };
  }
}
