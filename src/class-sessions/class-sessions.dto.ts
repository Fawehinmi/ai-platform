import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AttendanceStatus } from './attendance-record.schema';
import { SessionMode, SessionStatus } from './class-session.schema';

/** An optional web address. An empty string clears it. */
function OptionalUrl() {
  return applyDecorators(
    IsOptional(),
    ValidateIf((_object, value) => value !== ''),
    IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Enter a full web address starting with https://' }),
  );
}

class SessionFieldsDto {
  @IsOptional() @IsMongoId()
  courseId?: string | null;

  @IsOptional() @IsString() @MaxLength(4000)
  description?: string;

  @IsOptional() @IsEnum(SessionMode)
  mode?: SessionMode;

  @OptionalUrl()
  meetingUrl?: string;

  @IsOptional() @IsString() @MaxLength(300)
  venue?: string;

  @OptionalUrl()
  materialsUrl?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsMongoId({ each: true })
  instructorIds?: string[];
}

export class CreateSessionDto extends SessionFieldsDto {
  @IsMongoId({ message: 'Choose a cohort.' })
  cohortId: string;

  @IsString() @IsNotEmpty({ message: 'Give the class a title.' }) @MaxLength(200)
  title: string;

  @IsDateString({}, { message: 'Enter a valid start time.' })
  startsAt: string;

  @IsDateString({}, { message: 'Enter a valid end time.' })
  endsAt: string;
}

export class UpdateSessionDto extends SessionFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the class a title.' }) @MaxLength(200)
  title?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid start time.' })
  startsAt?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid end time.' })
  endsAt?: string;

  @OptionalUrl()
  recordingUrl?: string;

  @IsOptional() @IsEnum(SessionStatus)
  status?: SessionStatus;

  @IsOptional() @IsString() @MaxLength(500)
  cancelReason?: string;
}

export class ListSessionsQueryDto {
  @IsOptional() @IsMongoId()
  cohortId?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

export class AttendanceEntryDto {
  @IsMongoId()
  userId: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

export class SaveAttendanceDto {
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => AttendanceEntryDto)
  records: AttendanceEntryDto[];
}

export class OpenCheckInDto {
  /** How long the code works, in minutes */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(180)
  minutes?: number;
}

export class CheckInDto {
  @Matches(/^\d{4}$/, { message: 'Enter the 4-digit code shown in class.' })
  code: string;
}
