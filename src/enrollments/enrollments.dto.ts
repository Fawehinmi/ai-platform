import { IsNotEmpty, IsMongoId } from 'class-validator';

export class CompleteLessonDto {
    @IsNotEmpty()
    @IsMongoId()
    lessonId: string;
}
