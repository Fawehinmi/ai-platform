import {
    IsBoolean,
    IsMongoId,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    IsUrl,
    Min,
} from 'class-validator';

export class CreateCourseDto {
    @IsMongoId()
    @IsNotEmpty()
    levelId: string;

    @IsString()
    @IsNotEmpty()
    title: string;

    @IsString()
    @IsOptional()
    description?: string;

    @IsUrl()
    @IsOptional()
    thumbnail?: string;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsNumber()
    @Min(0)
    @IsOptional()
    price?: number;
}

export class UpdateCourseDto {
    @IsMongoId()
    @IsOptional()
    levelId?: string;

    @IsString()
    @IsOptional()
    title?: string;

    @IsString()
    @IsOptional()
    description?: string;

    @IsString()
    @IsOptional()
    thumbnail?: string;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsNumber()
    @Min(0)
    @IsOptional()
    price?: number;

    @IsBoolean()
    @IsOptional()
    isPublished?: boolean;
}

export class ReorderItemDto {
    @IsMongoId()
    id: string;

    @IsNumber()
    @Min(1)
    order: number;
}

export class ReorderCoursesDto {
    items: ReorderItemDto[];
}
