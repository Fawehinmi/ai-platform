import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { EnquiryStatus, EnquiryTopic } from './enquiry.schema';
import { FaqGroup } from './site-content.schema';

class HeroDto {
  @IsString() @IsNotEmpty({ message: 'The headline cannot be empty.' }) @MaxLength(140) headline: string;
  @IsString() @MaxLength(400) intro: string;
}

class FaqDto {
  @IsString() @IsNotEmpty({ message: 'Every FAQ needs a question.' }) @MaxLength(200) question: string;
  @IsString() @IsNotEmpty({ message: 'Every FAQ needs an answer.' }) @MaxLength(3000) answer: string;
  @IsEnum(FaqGroup) group: FaqGroup;
}

class LegalDto {
  @IsString() @MaxLength(60000) privacy: string;
  @IsString() @MaxLength(60000) terms: string;
  @IsString() @MaxLength(60000) refunds: string;
}

export class UpdateSiteContentDto {
  @IsOptional() @ValidateNested() @Type(() => HeroDto) hero?: HeroDto;
  @IsOptional() @IsString() @MaxLength(30000) about?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => FaqDto) faqs?: FaqDto[];
  @IsOptional() @ValidateNested() @Type(() => LegalDto) legal?: LegalDto;
  @IsOptional() @IsBoolean() legalReviewed?: boolean;
}

export class CreateEnquiryDto {
  @IsString() @IsNotEmpty({ message: 'Tell us your name.' }) @MaxLength(100) name: string;
  @IsEmail({}, { message: 'Enter an email address we can reply to.' }) @MaxLength(200) email: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsEnum(EnquiryTopic) topic?: EnquiryTopic;
  @IsString() @IsNotEmpty({ message: 'Write your message.' }) @MaxLength(4000) message: string;
  /** Left empty by people. Bots fill it in. */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

export class ListEnquiriesQueryDto {
  @IsOptional() @IsEnum(EnquiryStatus) status?: EnquiryStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

export class UpdateEnquiryDto {
  @IsOptional() @IsIn(Object.values(EnquiryStatus)) status?: EnquiryStatus;
  @IsOptional() @IsString() @MaxLength(3000) staffNote?: string;
}
