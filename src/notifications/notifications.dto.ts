import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, Max, Min, ValidateNested } from 'class-validator';

export class ListNotificationsQueryDto {
  /** Show notifications older than this */
  @IsOptional() @IsDateString()
  before?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  limit?: number;
}

class EmailPreferencesDto {
  @IsOptional() @IsBoolean() grades?: boolean;
  @IsOptional() @IsBoolean() deadlines?: boolean;
  @IsOptional() @IsBoolean() announcements?: boolean;
  @IsOptional() @IsBoolean() discussion?: boolean;
  @IsOptional() @IsBoolean() classes?: boolean;
  @IsOptional() @IsBoolean() admissions?: boolean;
  @IsOptional() @IsBoolean() payments?: boolean;
}

export class UpdatePreferencesDto {
  @ValidateNested() @Type(() => EmailPreferencesDto)
  email: EmailPreferencesDto;
}
