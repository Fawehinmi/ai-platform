import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Reward, RewardDocument, RewardStatus, RewardType } from './reward.schema';

@Injectable()
export class RewardsService {
    constructor(
        @InjectModel(Reward.name) private readonly rewardModel: Model<RewardDocument>,
    ) {}

    /**
     * Credit a referral reward to the referrer.
     * Should be called once — on the referred user's first successful payment.
     */
    async creditReferralReward(
        referrerId: string,
        referredUserId: string,
        amount: number,
    ): Promise<RewardDocument> {
        return this.rewardModel.create({
            userId: new Types.ObjectId(referrerId),
            type: RewardType.REFERRAL,
            amount,
            description: `10% referral commission from referred user's first purchase`,
            referredUserId: new Types.ObjectId(referredUserId),
            status: RewardStatus.CREDITED,
        });
    }

    /**
     * Check if a referral reward has already been credited for a given referrer/referred pair.
     * Prevents double-crediting on webhook + redirect-back race conditions.
     */
    async referralRewardExists(referrerId: string, referredUserId: string): Promise<boolean> {
        const existing = await this.rewardModel.findOne({
            userId: new Types.ObjectId(referrerId),
            type: RewardType.REFERRAL,
            referredUserId: new Types.ObjectId(referredUserId),
        });
        return !!existing;
    }

    /**
     * Return all rewards for a user, most recent first.
     */
    async getUserRewards(userId: string): Promise<RewardDocument[]> {
        return this.rewardModel
            .find({ userId: new Types.ObjectId(userId) })
            .populate('referredUserId', 'firstName lastName email')
            .sort({ createdAt: -1 })
            .exec();
    }

    /**
     * Return a summary of a user's rewards: total earned, count, and the list.
     */
    async getRewardSummary(userId: string): Promise<{
        totalEarned: number;
        rewardCount: number;
        rewards: RewardDocument[];
    }> {
        const rewards = await this.getUserRewards(userId);
        const totalEarned = rewards.reduce((sum, r) => sum + (r.amount || 0), 0);
        return {
            totalEarned,
            rewardCount: rewards.length,
            rewards,
        };
    }
}
