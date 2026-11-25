import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DiscussionSpace, ThreadKind } from './discussion-thread.schema';

export class SpacesQueryDto {
  @IsMongoId()
  courseId: string;
}

export class ListThreadsQueryDto {
  @IsEnum(DiscussionSpace)
  space: DiscussionSpace;

  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsMongoId() lessonId?: string;
  @IsOptional() @IsMongoId() activityId?: string;

  @IsOptional() @IsIn(['recent', 'unanswered', 'active'])
  sort?: 'recent' | 'unanswered' | 'active';

  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  page?: number;
}

export class CreateThreadDto {
  @IsEnum(DiscussionSpace)
  space: DiscussionSpace;

  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsMongoId() lessonId?: string;
  @IsOptional() @IsMongoId() activityId?: string;

  @IsEnum(ThreadKind, { message: 'Choose whether this is a question or a discussion.' })
  kind: ThreadKind;

  @IsString() @IsNotEmpty({ message: 'Give your post a title.' }) @MaxLength(200)
  title: string;

  @IsString() @IsNotEmpty({ message: 'Write your post.' }) @MaxLength(20000)
  body: string;
}

export class UpdateThreadDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Give your post a title.' }) @MaxLength(200)
  title?: string;

  @IsOptional() @IsString() @IsNotEmpty({ message: 'Write your post.' }) @MaxLength(20000)
  body?: string;
}

export class ReplyDto {
  @IsString() @IsNotEmpty({ message: 'Write your reply.' }) @MaxLength(20000)
  body: string;
}

export class AcceptAnswerDto {
  /** Empty clears the accepted answer */
  @IsOptional() @IsMongoId()
  replyId?: string | null;
}

export class ModerateThreadDto {
  @IsOptional() @IsBoolean() pinned?: boolean;
  @IsOptional() @IsBoolean() locked?: boolean;
  @IsOptional() @IsBoolean() hidden?: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class ModerateReplyDto {
  @IsBoolean()
  hidden: boolean;

  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}
