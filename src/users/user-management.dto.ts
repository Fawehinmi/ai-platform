import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { UserRole } from './roles';

export class ListUsersQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional() @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
}

export class StaffQueryDto {
  @IsOptional() @IsEnum(UserRole)
  role?: UserRole;
}

export class InviteUserDto {
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;

  @IsOptional() @IsString() @MaxLength(60)
  firstName?: string;

  @IsOptional() @IsString() @MaxLength(60)
  lastName?: string;

  @IsArray() @ArrayNotEmpty({ message: 'Choose at least one role.' }) @IsEnum(UserRole, { each: true })
  roles: UserRole[];
}

export class UpdateRolesDto {
  @IsArray() @ArrayNotEmpty({ message: 'Choose at least one role.' }) @IsEnum(UserRole, { each: true })
  roles: UserRole[];
}

export class UpdateStatusDto {
  @IsBoolean()
  isActive: boolean;
}

export class UpdateUserProfileDto {
  @IsOptional() @IsString() @MaxLength(60)
  firstName?: string;

  @IsOptional() @IsString() @MaxLength(60)
  lastName?: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string;
}
