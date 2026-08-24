import { Type } from 'class-transformer';
import {
    IsArray,
    IsBoolean,
    IsEnum,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Min,
    ValidateIf,
    ValidateNested,
} from 'class-validator';
import { ContentType } from './lesson.schema';

export class CreateLessonDto {
    @IsString()
    @IsNotEmpty()
    title: string;

    @IsEnum(ContentType)
    contentType: ContentType;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsNumber()
    @Min(0)
    @IsOptional()
    estimatedDuration?: number;

    @IsBoolean()
    @IsOptional()
    isFree?: boolean;

    @IsString()
    @IsOptional()
    textContent?: string;

    @IsString()
    @IsOptional()
    videoUrl?: string;

    @IsNumber()
    @Min(0)
    @IsOptional()
    videoDuration?: number;

    @IsString()
    @IsOptional()
    fileUrl?: string;
}

export class UpdateLessonDto {
    @IsString()
    @IsOptional()
    title?: string;

    @IsEnum(ContentType)
    @IsOptional()
    contentType?: ContentType;

    @IsString()
    @IsOptional()
    videoUrl?: string;

    @IsNumber()
    @Min(0)
    @IsOptional()
    videoDuration?: number;

    @IsString()
    @IsOptional()
    textContent?: string;

    @IsString()
    @IsOptional()
    fileUrl?: string;

    @IsBoolean()
    @IsOptional()
    isFree?: boolean;

    @IsBoolean()
    @IsOptional()
    isPublished?: boolean;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsNumber()
    @Min(0)
    @IsOptional()
    estimatedDuration?: number;
}

export class ReorderItemDto {
    @IsString()
    id: string;

    @IsNumber()
    @Min(1)
    order: number;
}

export class ReorderLessonsDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ReorderItemDto)
    items: ReorderItemDto[];
}
