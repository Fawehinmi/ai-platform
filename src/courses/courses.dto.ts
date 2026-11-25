import { IsArray, IsBoolean, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ReorderBodyDto, ReorderEntryDto } from '../common/common.dto';

export class CreateCourseDto {
  @IsMongoId({ message: 'Choose a difficulty.' })
  levelId: string;

  @IsString() @IsNotEmpty({ message: 'Give the course a title.' }) @MaxLength(150)
  title: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(500)
  thumbnail?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsNumber() @Min(0)
  price?: number;

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  requiredSkills?: string[];

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  grantedSkills?: string[];

  @IsOptional() @IsMongoId()
  programmeId?: string;

  @IsOptional() @IsMongoId()
  programmeLevelId?: string;
}

export class UpdateCourseDto {
  @IsOptional() @IsMongoId({ message: 'Choose a difficulty.' })
  levelId?: string;

  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give the course a title.' }) @MaxLength(150)
  title?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(500)
  thumbnail?: string;

  @IsOptional() @IsInt() @Min(1)
  order?: number;

  @IsOptional() @IsNumber() @Min(0)
  price?: number;

  @IsOptional() @IsBoolean()
  isPublished?: boolean;

  /** Only students of the course's programme can take it */
  @IsOptional() @IsBoolean()
  programmeOnly?: boolean;

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  requiredSkills?: string[];

  @IsOptional() @IsArray() @IsMongoId({ each: true })
  grantedSkills?: string[];
}

/** Moves a course into a programme level, or out of programmes (null). */
export class CoursePlacementDto {
  @IsOptional() @IsMongoId()
  programmeId?: string | null;

  @IsOptional() @IsMongoId()
  programmeLevelId?: string | null;
}

export class CourseListQueryDto {
  @IsOptional() @IsMongoId()
  levelId?: string;

  @IsOptional() @IsMongoId()
  programmeId?: string;
}

export { ReorderEntryDto as ReorderItemDto, ReorderBodyDto as ReorderCoursesDto };
