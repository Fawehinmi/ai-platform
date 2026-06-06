import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './users.schema';
import { UnverifiedUser, UnverifiedUserDocument } from './unverified-user.schema';

@Injectable()
export class UsersService {
    constructor(
        @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
        @InjectModel(UnverifiedUser.name) private readonly unverifiedUserModel: Model<UnverifiedUserDocument>,
    ) { }

    async findOne(email: string): Promise<UserDocument | null> {
        return this.userModel.findOne({ email }).exec();
    }

    async create(
        email: string,
        firstName?: string,
        lastName?: string,
    ): Promise<UserDocument> {
        const user = new this.userModel({ email, firstName, lastName });
        return user.save();
    }

    async createOrUpdateUnverified(
        email: string,
        firstName: string,
        lastName: string,
        otpHash: string,
        otpExpiresAt: Date,
    ): Promise<UnverifiedUserDocument> {
        return this.unverifiedUserModel
            .findOneAndUpdate(
                { email },
                {
                    $set: { firstName, lastName, otpHash, otpExpiresAt },
                    $setOnInsert: { createdAt: new Date() },
                    $inc: { resendCount: 1 },
                },
                { upsert: true, returnDocument: 'after' },
            )
            .exec();
    }

    async findUnverified(email: string): Promise<UnverifiedUserDocument | null> {
        return this.unverifiedUserModel.findOne({ email }).exec();
    }

    async deleteUnverified(email: string): Promise<any> {
        return this.unverifiedUserModel.deleteOne({ email }).exec();
    }
}