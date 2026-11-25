import {
    IsArray,
    IsBoolean,
    IsEnum,
    IsMongoId,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    Max,
    Min,
    ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GradingStrategy, QuestionType } from './placement-question.schema';

export class QuestionOptionDto {
    @IsString()
    @IsNotEmpty()
    id: string;

    @IsString()
    @IsNotEmpty()
    text: string;

    @IsBoolean()
    @IsOptional()
    isCorrect?: boolean;
}

export class CreatePlacementQuestionDto {
    @IsMongoId()
    @IsNotEmpty()
    levelId: string;

    @IsString()
    @IsNotEmpty()
    questionText: string;

    @IsEnum(QuestionType)
    questionType: QuestionType;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => QuestionOptionDto)
    @IsOptional()
    options?: QuestionOptionDto[];

    @IsString()
    @IsOptional()
    correctAnswer?: string;

    @IsEnum(GradingStrategy)
    @IsOptional()
    gradingStrategy?: GradingStrategy;

    @IsString()
    @IsOptional()
    explanation?: string;

    @IsNumber()
    @Min(1)
    @Max(5)
    @IsOptional()
    difficultyEstimate?: number;

    @IsBoolean()
    @IsOptional()
    isActive?: boolean;
}

export class UpdatePlacementQuestionDto {
    @IsString()
    @IsOptional()
    questionText?: string;

    @IsEnum(QuestionType)
    @IsOptional()
    questionType?: QuestionType;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => QuestionOptionDto)
    @IsOptional()
    options?: QuestionOptionDto[];

    @IsString()
    @IsOptional()
    correctAnswer?: string;

    @IsEnum(GradingStrategy)
    @IsOptional()
    gradingStrategy?: GradingStrategy;

    @IsString()
    @IsOptional()
    explanation?: string;

    @IsNumber()
    @Min(1)
    @Max(5)
    @IsOptional()
    difficultyEstimate?: number;

    @IsBoolean()
    @IsOptional()
    isActive?: boolean;
}

export class GenerateQuestionsDto {
    @IsMongoId()
    @IsNotEmpty()
    levelId: string;

    @IsNumber()
    @Min(1)
    @Max(20)
    count: number;

    @IsArray()
    @IsEnum(QuestionType, { each: true })
    questionTypes: QuestionType[];
}
