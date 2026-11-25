import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsInt, IsMongoId, Min, ValidateNested } from 'class-validator';

export class ReorderEntryDto {
  @IsMongoId()
  id: string;

  @IsInt()
  @Min(0)
  order: number;
}

export class ReorderBodyDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderEntryDto)
  items: ReorderEntryDto[];
}

export class UserIdsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  userIds: string[];
}

export class QuestionIdsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsMongoId({ each: true })
  questionIds: string[];
}
