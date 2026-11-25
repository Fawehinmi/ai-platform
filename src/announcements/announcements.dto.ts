import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AnnouncementScope } from './announcement.schema';

export class CreateAnnouncementDto {
  @IsString() @IsNotEmpty({ message: 'Give the announcement a title.' }) @MaxLength(150)
  title: string;

  @IsString() @IsNotEmpty({ message: 'Write the announcement.' }) @MaxLength(20000)
  body: string;

  @IsEnum(AnnouncementScope, { message: 'Choose who the announcement is for.' })
  scope: AnnouncementScope;

  @IsOptional() @IsMongoId()
  courseId?: string;

  @IsOptional() @IsMongoId()
  cohortId?: string;

  @IsOptional() @IsMongoId()
  programmeId?: string;

  /** Defaults to true */
  @IsOptional() @IsBoolean()
  sendEmail?: boolean;

  @IsOptional() @IsBoolean()
  pinned?: boolean;
}

export class UpdateAnnouncementDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the announcement a title.' }) @MaxLength(150)
  title?: string;

  @IsOptional() @IsString() @IsNotEmpty({ message: 'Write the announcement.' }) @MaxLength(20000)
  body?: string;

  @IsOptional() @IsBoolean()
  pinned?: boolean;
}

export class ListAnnouncementsQueryDto {
  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsMongoId() programmeId?: string;
  @IsOptional() @IsDateString() before?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}
