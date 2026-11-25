import { applyDecorators } from '@nestjs/common';
import { IsBoolean, IsEnum, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength, Min, ValidateIf } from 'class-validator';
import { ReorderBodyDto, ReorderEntryDto } from '../common/common.dto';
import { AttachmentKind, ContentType } from './lesson.schema';

/** An optional web address. An empty string clears it. */
function OptionalUrl() {
  return applyDecorators(
    IsOptional(),
    ValidateIf((_object, value) => value !== ''),
    IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Enter a full web address starting with https://' }),
  );
}

class LessonFieldsDto {
  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsInt() @Min(1)
  estimatedDuration?: number;

  @IsOptional() @IsBoolean()
  isFree?: boolean;

  @IsOptional() @IsString() @MaxLength(200000)
  textContent?: string;

  @OptionalUrl()
  videoUrl?: string;

  @IsOptional() @IsInt() @Min(0)
  videoDuration?: number;

  @OptionalUrl()
  embedUrl?: string;

  @OptionalUrl()
  fileUrl?: string;

  @IsOptional() @IsString() @MaxLength(200)
  fileName?: string;

  @OptionalUrl()
  externalUrl?: string;

  @OptionalUrl()
  starterUrl?: string;

  @IsOptional() @IsString() @MaxLength(100000)
  solutionContent?: string;

  @OptionalUrl()
  solutionUrl?: string;
}

export class CreateLessonDto extends LessonFieldsDto {
  @IsString() @IsNotEmpty({ message: 'Give the lesson a title.' }) @MaxLength(200)
  title: string;

  @IsEnum(ContentType, { message: 'Choose a lesson type.' })
  contentType: ContentType;

  /** Ignored: the course comes from the module. Accepted so older clients still work. */
  @IsOptional() @IsMongoId()
  courseId?: string;
}

export class UpdateLessonDto extends LessonFieldsDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the lesson a title.' }) @MaxLength(200)
  title?: string;

  @IsOptional() @IsEnum(ContentType)
  contentType?: ContentType;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}

export class LessonAttachmentDto {
  @IsString() @IsNotEmpty({ message: 'Give the file a name.' }) @MaxLength(200)
  title: string;

  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Enter a full web address starting with https://' })
  url: string;

  @IsOptional() @IsEnum(AttachmentKind)
  kind?: AttachmentKind;

  @IsOptional() @IsInt() @Min(0)
  sizeBytes?: number;

  @IsOptional() @IsString() @MaxLength(20)
  format?: string;
}

export class UpdateLessonAttachmentDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the file a name.' }) @MaxLength(200)
  title?: string;

  @IsOptional() @IsEnum(AttachmentKind)
  kind?: AttachmentKind;
}

export { ReorderEntryDto as ReorderItemDto, ReorderBodyDto as ReorderLessonsDto };
