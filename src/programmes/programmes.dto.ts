import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CertificateType, LearningMode } from './programme.schema';

class ProgrammeFieldsDto {
  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'The web address can only use lowercase letters, numbers and single dashes.' })
  @MaxLength(80)
  slug?: string;

  @IsOptional() @IsString() @MaxLength(300)
  summary?: string;

  @IsOptional() @IsString() @MaxLength(20000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(60)
  duration?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  targetAudience?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  entryRequirements?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(300, { each: true })
  learningOutcomes?: string[];

  @IsOptional() @IsEnum(CertificateType)
  certificateType?: CertificateType;

  @IsOptional() @IsArray() @ArrayNotEmpty({ message: 'Choose at least one learning mode.' }) @IsEnum(LearningMode, { each: true })
  learningModes?: LearningMode[];

  @IsOptional() @IsString() @MaxLength(500)
  coverImage?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsBoolean()
  selfPacedOpen?: boolean;

  @IsOptional() @IsNumber({}, { message: 'Enter the self-paced price as a number.' }) @Min(0)
  selfPacedPrice?: number;

  @IsOptional() @IsInt({ message: 'Enter the access period in whole months.' }) @Min(1) @Max(60)
  accessMonths?: number;

  @IsOptional() @IsNumber({}, { message: 'Enter the renewal price as a number.' }) @Min(0)
  renewalPrice?: number;
}

export class CreateProgrammeDto extends ProgrammeFieldsDto {
  @IsString() @IsNotEmpty({ message: 'Give the programme a title.' }) @MaxLength(150)
  title: string;
}

export class UpdateProgrammeDto extends ProgrammeFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the programme a title.' }) @MaxLength(150)
  title?: string;
}

export class ProgrammeLevelDto {
  @IsString() @IsNotEmpty({ message: 'Give the level a name.' }) @MaxLength(80)
  name: string;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;
}

export class UpdateProgrammeLevelDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the level a name.' }) @MaxLength(80)
  name?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;
}
