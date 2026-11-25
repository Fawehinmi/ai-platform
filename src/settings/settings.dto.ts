import { Type } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export class SocialLinksDto {
  @IsOptional() @IsString() @MaxLength(300) facebook?: string;
  @IsOptional() @IsString() @MaxLength(300) instagram?: string;
  @IsOptional() @IsString() @MaxLength(300) x?: string;
  @IsOptional() @IsString() @MaxLength(300) linkedin?: string;
  @IsOptional() @IsString() @MaxLength(300) youtube?: string;
  @IsOptional() @IsString() @MaxLength(300) tiktok?: string;
}

export class GradingWeightsDto {
  @IsInt() @Min(0) @Max(100) quizzes: number;
  @IsInt() @Min(0) @Max(100) assignments: number;
  @IsInt() @Min(0) @Max(100) project: number;
}

export class UpdateSettingsDto {
  @IsOptional() @IsString() @MaxLength(120)
  instituteName?: string;

  @IsOptional() @IsString() @MaxLength(300)
  tagline?: string;

  @IsOptional() @IsString() @MaxLength(500)
  logoUrl?: string;

  @IsOptional()
  @ValidateIf((dto: UpdateSettingsDto) => dto.contactEmail !== '')
  @IsEmail({}, { message: 'Enter a valid contact email.' })
  contactEmail?: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(40)
  whatsapp?: string;

  @IsOptional() @IsString() @MaxLength(300)
  address?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  mapUrl?: string;

  @IsOptional() @ValidateNested() @Type(() => SocialLinksDto)
  socials?: SocialLinksDto;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  defaultPassMark?: number;

  @IsOptional() @ValidateNested() @Type(() => GradingWeightsDto)
  gradingWeights?: GradingWeightsDto;

  @IsOptional() @Matches(/^[A-Z0-9-]{2,12}$/, { message: 'The student ID prefix can use 2 to 12 capital letters, digits or dashes.' })
  studentIdPrefix?: string;

  @IsOptional() @Matches(/^[A-Z0-9-]{2,16}$/, { message: 'The certificate prefix can use 2 to 16 capital letters, digits or dashes.' })
  certificatePrefix?: string;
}
