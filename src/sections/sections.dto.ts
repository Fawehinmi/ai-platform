import {
    IsBoolean,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Min,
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
    items: ReorderItemDto[];
}
