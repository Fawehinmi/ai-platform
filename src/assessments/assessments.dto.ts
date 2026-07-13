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
} from 'class-validator';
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
