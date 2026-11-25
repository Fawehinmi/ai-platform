import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApplicationStatus, ProgrammingExperience } from './application.schema';

export class ApplicationAnswersDto {
  @IsString() @IsNotEmpty({ message: 'Enter your phone number.' }) @MaxLength(40)
  phone: string;

  @IsString() @IsNotEmpty({ message: 'Enter your city and state.' }) @MaxLength(120)
  location: string;

  @IsString() @IsNotEmpty({ message: 'Enter your highest qualification.' }) @MaxLength(200)
  education: string;

  @IsOptional() @IsString() @MaxLength(200)
  occupation?: string;

  @IsEnum(ProgrammingExperience, { message: 'Choose your programming experience.' })
  programmingExperience: ProgrammingExperience;

  @IsString()
  @MinLength(30, { message: 'Tell us a little more about why you want to join (at least 30 characters).' })
  @MaxLength(3000)
  motivation: string;

  @IsOptional() @IsString() @MaxLength(200)
  howHeard?: string;
}

export class CreateApplicationDto {
  @IsMongoId({ message: 'Choose a cohort.' })
  cohortId: string;

  @ValidateNested()
  @Type(() => ApplicationAnswersDto)
  answers: ApplicationAnswersDto;
}

export class PlacementAnswerDto {
  @IsMongoId()
  questionId: string;

  @IsString() @MaxLength(500)
  answer: string;
}

export class PlacementSkillAnswersDto {
  @IsMongoId()
  skillId: string;

  @IsArray() @ValidateNested({ each: true }) @Type(() => PlacementAnswerDto)
  answers: PlacementAnswerDto[];
}

export class SubmitPlacementDto {
  /** Skills the applicant chose to skip are simply left out */
  @IsArray() @ValidateNested({ each: true }) @Type(() => PlacementSkillAnswersDto)
  results: PlacementSkillAnswersDto[];
}

export class ListApplicationsQueryDto {
  @IsOptional() @IsMongoId()
  programmeId?: string;

  @IsOptional() @IsMongoId()
  cohortId?: string;

  @IsOptional() @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit?: number;
}

export class AdmitApplicationDto {
  /** Defaults to the level the placement test suggested */
  @IsOptional() @IsMongoId()
  startLevelId?: string;

  /** Included in the offer email */
  @IsOptional() @IsString() @MaxLength(2000)
  message?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  note?: string;
}

export class ApplicationDecisionDto {
  @IsOptional() @IsString() @MaxLength(2000)
  message?: string;

  @IsOptional() @IsString() @MaxLength(4000)
  note?: string;
}

export class StaffNoteDto {
  @IsString() @MaxLength(4000)
  note: string;
}
