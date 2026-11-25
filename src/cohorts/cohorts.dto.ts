import { IsDateString, IsEnum, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { LearningMode } from '../programmes/programme.schema';
import { CohortStatus } from './cohort.schema';

class CohortFieldsDto {
  @IsOptional() @IsDateString({}, { message: 'Enter a valid end date.' })
  endDate?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid application deadline.' })
  applicationDeadline?: string;

  @IsOptional() @IsEnum(LearningMode)
  mode?: LearningMode;

  @IsOptional() @IsString() @MaxLength(300)
  venue?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  meetingInfo?: string;

  @IsOptional() @IsInt() @Min(1)
  capacity?: number;

  @IsOptional() @IsEnum(CohortStatus)
  status?: CohortStatus;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsNumber({}, { message: 'Enter the price as a number.' }) @Min(0)
  price?: number;

  @IsOptional() @IsInt() @Min(1) @Max(3, { message: 'A place can be paid in at most 3 instalments.' })
  instalmentCount?: number;
}

export class CreateCohortDto extends CohortFieldsDto {
  @IsMongoId({ message: 'Choose a programme.' })
  programmeId: string;

  @IsString() @IsNotEmpty({ message: 'Give the cohort a name.' }) @MaxLength(80)
  name: string;

  @IsDateString({}, { message: 'Enter a valid start date.' })
  startDate: string;
}

export class UpdateCohortDto extends CohortFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the cohort a name.' }) @MaxLength(80)
  name?: string;

  @IsOptional() @IsDateString({}, { message: 'Enter a valid start date.' })
  startDate?: string;
}

export class CohortListQueryDto {
  @IsOptional() @IsMongoId()
  programmeId?: string;
}
