import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../auth/auth-user';
import { CountersService } from '../counters/counters.service';
import { MailService } from '../mailer/mail.service';
import { SettingsService } from '../settings/settings.service';
import { AccountAccessService } from './account-access.service';
import { isStaff, LEARNER_FILTER, normalizeRoles, PRIVILEGED_ROLES, ROLE_LABELS, STAFF_ROLES, UserRole } from './roles';
import { InviteUserDto, ListUsersQueryDto, UpdateUserProfileDto } from './user-management.dto';
import { User, UserDocument } from './users.schema';

const SUMMARY_FIELDS = 'email firstName lastName roles role isActive isVerified studentId lastLogin createdAt';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toSummary(user: any) {
  return {
    _id: user._id.toString(),
    email: user.email,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    roles: normalizeRoles(user.roles, user.role),
    isActive: user.isActive !== false,
    isVerified: Boolean(user.isVerified),
    studentId: user.studentId ?? null,
    lastLogin: user.lastLogin ?? null,
    createdAt: user.createdAt ?? null,
  };
}

@Injectable()
export class UserManagementService {
  private readonly logger = new Logger(UserManagementService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly accountAccess: AccountAccessService,
    private readonly settingsService: SettingsService,
    private readonly countersService: CountersService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async list(query: ListUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const filter: Record<string, unknown> = {};

    if (query.search?.trim()) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ email: pattern }, { firstName: pattern }, { lastName: pattern }, { studentId: pattern }];
    }
    if (query.role) filter.roles = query.role === UserRole.STUDENT ? LEARNER_FILTER : query.role;
    if (query.status === 'active') filter.isActive = { $ne: false };
    if (query.status === 'inactive') filter.isActive = false;

    const [users, total, staffCounts, learnerCount] = await Promise.all([
      this.userModel
        .find(filter as any)
        .select(SUMMARY_FIELDS)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.userModel.countDocuments(filter as any).exec(),
      this.userModel
        .aggregate<{ _id: string; count: number }>([
          { $unwind: '$roles' },
          { $group: { _id: '$roles', count: { $sum: 1 } } },
          { $match: { _id: { $in: [...STAFF_ROLES] } } },
        ])
        .exec(),
      this.userModel.countDocuments({ roles: LEARNER_FILTER } as any).exec(),
    ]);

    return {
      items: users.map(toSummary),
      total,
      page,
      limit,
      roleCounts: {
        ...Object.fromEntries(staffCounts.map((entry) => [entry._id, entry.count])),
        [UserRole.STUDENT]: learnerCount,
      },
    };
  }

  /** Active people with a staff role, for pickers (e.g. choosing a course's instructors). */
  async listStaff(role: UserRole) {
    const users = await this.userModel
      .find({ roles: role, isActive: { $ne: false } } as any)
      .select('email firstName lastName roles role')
      .sort({ firstName: 1, email: 1 })
      .lean()
      .exec();
    return users.map((user) => ({
      _id: user._id.toString(),
      email: user.email,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      roles: normalizeRoles(user.roles, user.role),
    }));
  }

  async findOne(id: string) {
    const user = await this.userModel.findById(id).lean().exec();
    if (!user) throw new NotFoundException('This person does not exist.');
    return {
      ...toSummary(user),
      phone: user.phone ?? '',
      referralCode: user.referralCode ?? null,
      onboardingCompleted: Boolean(user.onboardingCompleted),
      streakCount: user.streakCount ?? 0,
      invitedAt: user.invitedAt ?? null,
      deactivatedAt: user.deactivatedAt ?? null,
    };
  }

  /** Adds staff, or gives an existing account more roles, and emails them. A learner's email is refused: staff need a separate one. */
  async invite(actor: AuthUser, dto: InviteUserDto) {
    const roles = normalizeRoles(dto.roles);
    this.assertCanChangePrivileged(actor, roles, []);

    const email = dto.email.trim();
    const existing = await this.userModel.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') }).exec();

    let user: UserDocument;
    let created = false;
    if (existing) {
      if (existing.roles.includes(UserRole.SUPER_ADMIN) && !this.isSuperAdmin(actor)) {
        throw new ForbiddenException("Only a super admin can change a super admin's roles.");
      }
      this.assertSeparateStaffEmail(normalizeRoles(existing.roles, existing.role), roles);
      const merged = normalizeRoles([...existing.roles, ...roles]);
      this.assertCanChangePrivileged(actor, merged, existing.roles);
      existing.roles = merged;
      if (!existing.firstName && dto.firstName) existing.firstName = dto.firstName.trim();
      if (!existing.lastName && dto.lastName) existing.lastName = dto.lastName.trim();
      existing.invitedAt = new Date();
      existing.invitedBy = new Types.ObjectId(actor.sub);
      user = await existing.save();
    } else {
      user = await this.userModel.create({
        email,
        firstName: dto.firstName?.trim(),
        lastName: dto.lastName?.trim(),
        roles,
        invitedAt: new Date(),
        invitedBy: new Types.ObjectId(actor.sub),
      });
      created = true;
    }
    this.accountAccess.invalidate(user._id.toString());

    let emailSent = false;
    try {
      const frontendUrl = (this.configService.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
      emailSent = await this.mailService.sendInvite(user.email, {
        firstName: user.firstName,
        roleLabels: user.roles.map((role) => ROLE_LABELS[role]),
        signInUrl: `${frontendUrl}/signin`,
      });
    } catch (error) {
      this.logger.warn(`The invitation to ${user.email} was not emailed: ${(error as Error).message}`);
    }

    return { user: toSummary(user), created, emailSent };
  }

  async updateRoles(actor: AuthUser, id: string, requested: UserRole[]) {
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new NotFoundException('This person does not exist.');

    const next = normalizeRoles(requested);
    const current = normalizeRoles(user.roles, user.role);

    if (current.includes(UserRole.SUPER_ADMIN) && !this.isSuperAdmin(actor)) {
      throw new ForbiddenException("Only a super admin can change a super admin's roles.");
    }
    this.assertCanChangePrivileged(actor, next, current);
    this.assertSeparateStaffEmail(current, next);

    if (current.includes(UserRole.SUPER_ADMIN) && !next.includes(UserRole.SUPER_ADMIN)) {
      if (user._id.toString() === actor.sub) {
        throw new BadRequestException("You can't remove your own super admin role.");
      }
      await this.assertAnotherSuperAdmin(user._id);
    }

    user.roles = next;
    await user.save();
    this.accountAccess.invalidate(user._id.toString());
    return toSummary(user);
  }

  async updateStatus(actor: AuthUser, id: string, isActive: boolean) {
    if (id === actor.sub) throw new BadRequestException("You can't deactivate your own account.");

    const user = await this.userModel.findById(id).exec();
    if (!user) throw new NotFoundException('This person does not exist.');

    const isSuper = normalizeRoles(user.roles, user.role).includes(UserRole.SUPER_ADMIN);
    if (isSuper && !this.isSuperAdmin(actor)) {
      throw new ForbiddenException('Only a super admin can change the status of a super admin.');
    }
    if (isSuper && !isActive) await this.assertAnotherSuperAdmin(user._id);

    user.isActive = isActive;
    user.deactivatedAt = isActive ? undefined : new Date();
    await user.save();
    this.accountAccess.invalidate(user._id.toString());
    return toSummary(user);
  }

  async updateProfile(id: string, dto: UpdateUserProfileDto) {
    const update: Record<string, string> = {};
    if (dto.firstName !== undefined) update.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) update.lastName = dto.lastName.trim();
    if (dto.phone !== undefined) update.phone = dto.phone.trim();

    const user = await this.userModel.findByIdAndUpdate(id, { $set: update }, { new: true }).lean().exec();
    if (!user) throw new NotFoundException('This person does not exist.');
    return toSummary(user);
  }

  /** Gives the person a student ID such as AIBBI/2027/0001, if they don't have one. */
  async issueStudentId(id: string) {
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new NotFoundException('This person does not exist.');
    if (user.studentId) return toSummary(user);

    const settings = await this.settingsService.get();
    const year = new Date().getFullYear();
    const sequence = await this.countersService.next(`studentId:${year}`);
    user.studentId = `${settings.studentIdPrefix}/${year}/${String(sequence).padStart(4, '0')}`;
    await user.save();
    return toSummary(user);
  }

  // ---------------------------------------------------------------- Rules

  private isSuperAdmin(actor: AuthUser): boolean {
    return actor.roles.includes(UserRole.SUPER_ADMIN);
  }

  /** Staff and learners use separate accounts, so a learner's account can't be given staff roles. */
  private assertSeparateStaffEmail(current: UserRole[], next: UserRole[]) {
    if (!isStaff(current) && isStaff(next)) {
      throw new BadRequestException('This email belongs to a learner account. Staff need a separate email.');
    }
  }

  /** Giving or removing admin or super admin access needs a super admin. */
  private assertCanChangePrivileged(actor: AuthUser, next: readonly UserRole[], current: readonly UserRole[]): void {
    const changesPrivileged = PRIVILEGED_ROLES.some((role) => next.includes(role) !== current.includes(role));
    if (changesPrivileged && !this.isSuperAdmin(actor)) {
      throw new ForbiddenException('Only a super admin can give or remove admin access.');
    }
  }

  /** There must always be at least one active super admin. */
  private async assertAnotherSuperAdmin(excludeId: Types.ObjectId): Promise<void> {
    const others = await this.userModel
      .countDocuments({ _id: { $ne: excludeId }, roles: UserRole.SUPER_ADMIN, isActive: { $ne: false } } as any)
      .exec();
    if (others === 0) {
      throw new BadRequestException('There must always be at least one active super admin.');
    }
  }
}
