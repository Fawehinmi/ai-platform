import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CertificateType } from './certificate.schema';

export class AwardCertificateDto {
  @IsMongoId({ message: 'Choose the learner.' }) userId: string;
  @IsEnum(CertificateType) type: CertificateType;
  @IsString() @IsNotEmpty({ message: 'Give the certificate a title.' }) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() programmeId?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) grade?: number;
}

export class RevokeCertificateDto {
  @IsString() @IsNotEmpty({ message: 'Say why the certificate is revoked.' }) @MaxLength(500) reason: string;
}

export class ListCertificatesQueryDto {
  @IsOptional() @IsEnum(CertificateType) type?: CertificateType;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(['valid', 'revoked']) status?: 'valid' | 'revoked';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

export class ProgressionQueryDto {
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsMongoId() programmeId?: string;
}
