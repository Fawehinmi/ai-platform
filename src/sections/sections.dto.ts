import { Type } from 'class-transformer';
import {
    IsArray,
    IsBoolean,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Min,
    ValidateNested,
} from 'class-validator';

export class CreateSectionDto {
    @IsString()
    @IsNotEmpty()
    title: string;

    @IsString()
    @IsOptional()
    description?: string;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsBoolean()
    @IsOptional()
    isPublished?: boolean;
}

export class UpdateSectionDto {
    @IsString()
    @IsOptional()
    title?: string;

    @IsString()
    @IsOptional()
    description?: string;

    @IsNumber()
    @Min(1)
    @IsOptional()
    order?: number;

    @IsBoolean()
    @IsOptional()
    isPublished?: boolean;
}

export class ReorderItemDto {
    @IsString()
    id: string;

    @IsNumber()
    @Min(1)
    order: number;
}

export class ReorderSectionsDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ReorderItemDto)
    items: ReorderItemDto[];
}
