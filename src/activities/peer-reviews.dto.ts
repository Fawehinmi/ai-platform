import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { RubricScoreDto } from './submissions.dto';

export class CompletePeerReviewDto {
  @IsOptional() @IsArray() @ArrayMaxSize(15) @ValidateNested({ each: true }) @Type(() => RubricScoreDto)
  rubricScores?: RubricScoreDto[];

  /** Total marks, for projects without a rubric */
  @IsOptional() @IsNumber() @Min(0) @Max(10000)
  points?: number;

  @IsString() @MinLength(20, { message: 'Write at least a sentence or two of feedback for your classmate.' }) @MaxLength(5000)
  comment: string;
}
