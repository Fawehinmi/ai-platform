import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class SubmittedFileDto {
  @IsUrl({ require_protocol: true, protocols: ['https'] })
  url: string;

  @IsString() @IsNotEmpty() @MaxLength(200)
  name: string;

  @IsOptional() @IsInt() @Min(0)
  sizeBytes?: number;

  @IsOptional() @IsString() @MaxLength(10)
  format?: string;
}

export class SubmittedLinkDto {
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Enter full links starting with https://' })
  url: string;

  @IsOptional() @IsString() @MaxLength(100)
  label?: string;
}

export class SubmitWorkDto {
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => SubmittedFileDto)
  files?: SubmittedFileDto[];

  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => SubmittedLinkDto)
  links?: SubmittedLinkDto[];

  @IsOptional() @IsString() @MaxLength(50000)
  text?: string;
}

export class SignSubmissionUploadDto {
  @IsString() @IsNotEmpty() @MaxLength(200)
  fileName: string;
}

export class RubricScoreDto {
  @IsMongoId()
  criterionId: string;

  @IsNumber() @Min(0) @Max(1000)
  points: number;

  @IsOptional() @IsString() @MaxLength(2000)
  comment?: string;
}

export class GradeSubmissionDto {
  @IsOptional() @IsArray() @ArrayMaxSize(15) @ValidateNested({ each: true }) @Type(() => RubricScoreDto)
  rubricScores?: RubricScoreDto[];

  /** Total marks, for activities without a rubric */
  @IsOptional() @IsNumber() @Min(0) @Max(10000)
  points?: number;

  @IsOptional() @IsString() @MaxLength(10000)
  feedback?: string;

  @IsOptional() @IsBoolean()
  waivePenalty?: boolean;
}

export class ReturnSubmissionDto {
  @IsString() @IsNotEmpty({ message: 'Tell the learner what to change.' }) @MaxLength(5000)
  note: string;
}

export class GradingQueueQueryDto {
  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsMongoId() activityId?: string;
  @IsOptional() @IsIn(['submission', 'attempt']) type?: 'submission' | 'attempt';
}
