import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ActivityKind, GradeCategory, QuestionKind, RevealPolicy } from './activity.schema';

export class QuestionOptionDto {
  @IsString() @IsNotEmpty() @MaxLength(10)
  id: string;

  @IsString() @IsNotEmpty({ message: 'Every option needs text.' }) @MaxLength(1000)
  text: string;

  @IsBoolean()
  isCorrect: boolean;
}

export class QuestionDto {
  @IsEnum(QuestionKind)
  type: QuestionKind;

  @IsString() @IsNotEmpty({ message: 'Write the question.' }) @MaxLength(5000)
  text: string;

  @IsOptional() @IsArray() @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => QuestionOptionDto)
  options?: QuestionOptionDto[];

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(500, { each: true })
  acceptedAnswers?: string[];

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(100, { each: true })
  keywords?: string[];

  @IsOptional() @IsNumber() @Min(0) @Max(1000)
  points?: number;

  @IsOptional() @IsString() @MaxLength(3000)
  explanation?: string;
}

export class RubricLevelDto {
  @IsString() @IsNotEmpty() @MaxLength(80)
  label: string;

  @IsNumber() @Min(0) @Max(1000)
  points: number;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;
}

export class RubricCriterionDto {
  @IsOptional() @IsMongoId()
  _id?: string;

  @IsString() @IsNotEmpty({ message: 'Every rubric criterion needs a title.' }) @MaxLength(150)
  title: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsNumber() @Min(0) @Max(1000)
  maxPoints: number;

  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => RubricLevelDto)
  levels?: RubricLevelDto[];
}

export class RubricDto {
  @IsArray() @ArrayMaxSize(15) @ValidateNested({ each: true }) @Type(() => RubricCriterionDto)
  criteria: RubricCriterionDto[];
}

export class SubmissionSettingsDto {
  @IsOptional() @IsBoolean() allowFiles?: boolean;
  @IsOptional() @IsBoolean() allowLinks?: boolean;
  @IsOptional() @IsBoolean() allowText?: boolean;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(10, { each: true })
  acceptedFormats?: string[];

  @IsOptional() @IsInt() @Min(1) @Max(10)
  maxFiles?: number;
}

export class LatePolicyDto {
  @IsOptional() @IsBoolean() allowLate?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(100) penaltyPerDay?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) maxPenalty?: number;
}

class ActivityFieldsDto {
  @IsOptional() @IsString() @MaxLength(50000)
  instructions?: string;

  @IsOptional() @IsEnum(GradeCategory)
  category?: GradeCategory;

  @IsOptional() @IsMongoId()
  lessonId?: string | null;

  @IsOptional() @IsBoolean()
  isRequired?: boolean;

  @IsOptional() @IsNumber() @Min(0) @Max(10000)
  maxPoints?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(100)
  passPercent?: number;

  @IsOptional() @IsInt() @Min(1) @Max(600)
  timeLimitMinutes?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(20)
  maxAttempts?: number;

  @IsOptional() @IsBoolean()
  shuffleQuestions?: boolean;

  @IsOptional() @IsEnum(RevealPolicy)
  revealAnswers?: RevealPolicy;

  @IsOptional() @IsInt() @Min(1) @Max(104)
  opensWeek?: number | null;

  @IsOptional() @IsInt() @Min(1) @Max(104)
  dueWeek?: number | null;

  @IsOptional() @IsInt() @Min(0) @Max(6)
  dueDayOffset?: number;

  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Enter the due time as HH:MM, for example 23:59.' })
  dueTime?: string;

  @IsOptional() @ValidateNested() @Type(() => SubmissionSettingsDto)
  submission?: SubmissionSettingsDto;

  @IsOptional() @ValidateNested() @Type(() => LatePolicyDto)
  latePolicy?: LatePolicyDto;

  @IsOptional() @IsBoolean()
  allowResubmission?: boolean;

  @IsOptional() @IsBoolean()
  selfPacedPeerReview?: boolean;

  @IsOptional() @IsBoolean()
  holdGrades?: boolean;
}

export class CreateActivityDto extends ActivityFieldsDto {
  @IsMongoId({ message: 'Choose the module.' })
  sectionId: string;

  @IsString() @IsNotEmpty({ message: 'Give the activity a title.' }) @MaxLength(200)
  title: string;

  @IsEnum(ActivityKind, { message: 'Choose what kind of activity it is.' })
  kind: ActivityKind;
}

export class UpdateActivityDto extends ActivityFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the activity a title.' }) @MaxLength(200)
  title?: string;

  @IsOptional() @IsMongoId()
  sectionId?: string;
}

export class ReorderIdsDto {
  @IsArray() @ArrayMaxSize(500) @IsMongoId({ each: true })
  ids: string[];
}

export class ActivityListQueryDto {
  @IsMongoId()
  courseId: string;
}

class WeightsDto {
  @IsInt() @Min(0) @Max(100) quizzes: number;
  @IsInt() @Min(0) @Max(100) assignments: number;
  @IsInt() @Min(0) @Max(100) project: number;
  @IsInt() @Min(0) @Max(100) exam: number;
}

export class CourseGradingDto {
  @ValidateNested() @Type(() => WeightsDto)
  weights: WeightsDto;

  @IsInt() @Min(1) @Max(100)
  passMark: number;
}
