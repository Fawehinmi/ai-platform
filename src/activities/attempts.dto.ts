import { Type } from 'class-transformer';
import { Allow, ArrayMaxSize, IsArray, IsMongoId, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class AnswerDto {
  @IsMongoId()
  questionId: string;

  /** A string, or a list of option ids. Checked in the service. */
  @Allow()
  value: unknown;
}

export class SaveAnswersDto {
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => AnswerDto)
  answers: AnswerDto[];
}

export class SubmitAttemptDto {
  @IsOptional() @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => AnswerDto)
  answers?: AnswerDto[];
}

export class QuestionMarkDto {
  @IsMongoId()
  questionId: string;

  @IsNumber() @Min(0) @Max(1000)
  points: number;

  @IsOptional() @IsString() @MaxLength(3000)
  feedback?: string;
}

export class MarkAttemptDto {
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => QuestionMarkDto)
  marks: QuestionMarkDto[];
}
