import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ReorderBodyDto, ReorderEntryDto } from '../common/common.dto';

export class CreateSectionDto {
  @IsString() @IsNotEmpty({ message: 'Give the module a title.' }) @MaxLength(150)
  title: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsInt() @Min(1)
  weekNumber?: number | null;
}

export class UpdateSectionDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the module a title.' }) @MaxLength(150)
  title?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsInt() @Min(1)
  weekNumber?: number | null;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;
}

export { ReorderEntryDto as ReorderItemDto, ReorderBodyDto as ReorderSectionsDto };
