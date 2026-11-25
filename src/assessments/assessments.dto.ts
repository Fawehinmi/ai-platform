import {
    ArrayNotEmpty,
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
import { AssessmentType } from './assessment.schema';

export class CreateAssessmentDto {
    @IsEnum(AssessmentType)
    type: AssessmentType;

    @IsString()
    @IsNotEmpty()
    title: string;

    @IsString()
    @IsOptional()
    instructions?: string;

    @IsNumber()
    @Min(0)
    @Max(100)
    @IsOptional()
    passMark?: number;

    @IsBoolean()
    @IsOptional()
    isRequired?: boolean;

    @IsNumber()
    @Min(1)
    @IsOptional()
    dueInDays?: number;
}

export class UpdateAssessmentDto {
    @IsEnum(AssessmentType)
    @IsOptional()
    type?: AssessmentType;

    @IsString()
    @IsOptional()
    title?: string;

    @IsString()
    @IsOptional()
    instructions?: string;

    @IsNumber()
    @Min(0)
    @Max(100)
    @IsOptional()
    passMark?: number;

    @IsBoolean()
    @IsOptional()
    isRequired?: boolean;

    @IsNumber()
    @Min(1)
    @IsOptional()
    dueInDays?: number;
}

export class AddQuestionsDto {
    @IsArray()
    @ArrayNotEmpty()
    @IsMongoId({ each: true })
    questionIds: string[];
}

export class QuizQuestionOptionDto {
    @IsString()
    @IsNotEmpty()
    id: string;

    @IsString()
    @IsNotEmpty()
    text: string;
}

export class CreateQuizQuestionDto {
    @IsString()
    @IsNotEmpty()
    questionText: string;

    @IsString()
    @IsNotEmpty()
    questionType: string;

    @IsArray()
    @IsOptional()
    @ValidateNested({ each: true })
    @Type(() => QuizQuestionOptionDto)
    options?: QuizQuestionOptionDto[];

    @IsString()
    @IsNotEmpty()
    correctAnswer: string;

    @IsString()
    @IsOptional()
    explanation?: string;
}

export class SubmitQuizAnswerItemDto {
    @IsString()
    @IsNotEmpty()
    questionId: string;

    @IsString()
    answer: string;
}

export class SubmitQuizDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => SubmitQuizAnswerItemDto)
    answers: SubmitQuizAnswerItemDto[];
}
