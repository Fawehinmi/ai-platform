import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { normalizeRoles, UserRole } from './roles';
import { User, UserDocument } from './users.schema';

export interface AccountAccess {
  roles: UserRole[];
  isActive: boolean;
}

const CACHE_MS = 30_000;

/**
 * Current roles and active status for a user, cached for 30 seconds.
 * Lets role changes and deactivation take effect without waiting for tokens to expire.
 */
@Injectable()
export class AccountAccessService {
  private readonly cache = new Map<string, { value: AccountAccess | null; expiresAt: number }>();

  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>) {}

  async get(userId: string): Promise<AccountAccess | null> {
    const cached = this.cache.get(userId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (!Types.ObjectId.isValid(userId)) return null;

    const user = await this.userModel.findById(userId).select('roles role isActive').lean().exec();
    const value: AccountAccess | null = user
      ? { roles: normalizeRoles(user.roles, user.role), isActive: user.isActive !== false }
      : null;

    this.cache.set(userId, { value, expiresAt: Date.now() + CACHE_MS });
    if (this.cache.size > 5000) this.prune();
    return value;
  }

  /** Call after changing a user's roles or status */
  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) this.cache.delete(key);
    }
  }
}
