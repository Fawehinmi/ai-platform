import { IsEnum, IsIn, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { ReportReason, ReportStatus } from './discussion-report.schema';

export class CreateReportDto {
  @IsMongoId()
  threadId: string;

  @IsOptional() @IsMongoId()
  replyId?: string;

  @IsEnum(ReportReason, { message: 'Choose why you are reporting this post.' })
  reason: ReportReason;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class ListReportsQueryDto {
  @IsOptional() @IsEnum(ReportStatus)
  status?: ReportStatus;
}

export class ResolveReportDto {
  @IsIn(['hide', 'dismiss'])
  action: 'hide' | 'dismiss';

  /** Shown to the author when hiding */
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}
