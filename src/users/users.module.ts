import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MailService } from '../mailer/mail.service';
import { AccountAccessService } from './account-access.service';
import { AdminUsersController } from './admin-users.controller';
import { UnverifiedUser, UnverifiedUserSchema } from './unverified-user.schema';
import { UserManagementService } from './user-management.service';
import { UsersController } from './users.controller';
import { User, UserSchema } from './users.schema';
import { UsersService } from './users.service';

/**
 * Global, because AuthGuard (used by every module) needs AccountAccessService,
 * and programme enrollments issue student IDs through UserManagementService.
 */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: UnverifiedUser.name, schema: UnverifiedUserSchema },
    ]),
  ],
  providers: [UsersService, AccountAccessService, UserManagementService, MailService],
  controllers: [UsersController, AdminUsersController],
  exports: [UsersService, AccountAccessService, UserManagementService, MailService],
})
export class UsersModule {}
