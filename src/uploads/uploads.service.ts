import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IsEnum, IsMongoId, IsOptional } from 'class-validator';
import { v2 as cloudinary } from 'cloudinary';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';

export enum UploadPurpose {
  LESSON_VIDEO = 'lesson-video',
  LESSON_FILE = 'lesson-file',
  LESSON_ATTACHMENT = 'lesson-attachment',
  COURSE_THUMBNAIL = 'course-thumbnail',
  PROGRAMME_COVER = 'programme-cover',
  SITE_LOGO = 'site-logo',
}

export class SignUploadDto {
  @IsEnum(UploadPurpose)
  purpose: UploadPurpose;

  @IsOptional() @IsMongoId()
  lessonId?: string;

  @IsOptional() @IsMongoId()
  courseId?: string;

  @IsOptional() @IsMongoId()
  programmeId?: string;
}

const MB = 1024 * 1024;

/**
 * Signs a one-off upload so the browser can send a file straight to Cloudinary.
 * The file never passes through this server. The signature is only valid for the given folder.
 */
@Injectable()
export class UploadsService {
  constructor(
    private readonly config: ConfigService,
    private readonly access: CourseAccessService,
  ) {}

  async sign(user: AuthUser, dto: SignUploadDto) {
    const cloudName = this.config.get<string>('cloudinary.cloudName');
    const apiKey = this.config.get<string>('cloudinary.apiKey');
    const apiSecret = this.config.get<string>('cloudinary.apiSecret');
    if (!cloudName || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('File uploads are not configured yet.');
    }

    const maxVideo = Number(process.env.UPLOAD_MAX_VIDEO_MB ?? 2000) * MB;
    const maxFile = Number(process.env.UPLOAD_MAX_FILE_MB ?? 100) * MB;
    const maxImage = 10 * MB;

    let folder: string;
    let resourceType: 'video' | 'raw' | 'image';
    let maxBytes: number;

    switch (dto.purpose) {
      case UploadPurpose.LESSON_VIDEO:
      case UploadPurpose.LESSON_FILE:
      case UploadPurpose.LESSON_ATTACHMENT:
        if (!dto.lessonId) throw new BadRequestException('Choose the lesson the file belongs to.');
        await this.access.assertLesson(user, dto.lessonId);
        folder = `ai-bbi/lessons/${dto.lessonId}`;
        resourceType = dto.purpose === UploadPurpose.LESSON_VIDEO ? 'video' : 'raw';
        maxBytes = dto.purpose === UploadPurpose.LESSON_VIDEO ? maxVideo : maxFile;
        break;
      case UploadPurpose.COURSE_THUMBNAIL:
        if (!dto.courseId) throw new BadRequestException('Choose the course the image belongs to.');
        await this.access.assertCourse(user, dto.courseId);
        folder = `ai-bbi/courses/${dto.courseId}`;
        resourceType = 'image';
        maxBytes = maxImage;
        break;
      case UploadPurpose.PROGRAMME_COVER:
        if (!this.access.isAdmin(user)) throw new ForbiddenException('Only an admin can upload programme images.');
        folder = `ai-bbi/programmes/${dto.programmeId ?? 'general'}`;
        resourceType = 'image';
        maxBytes = maxImage;
        break;
      case UploadPurpose.SITE_LOGO:
        if (!this.access.isAdmin(user)) throw new ForbiddenException('Only an admin can change the logo.');
        folder = 'ai-bbi/site';
        resourceType = 'image';
        maxBytes = maxImage;
        break;
      default:
        throw new BadRequestException('Unknown upload type.');
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = cloudinary.utils.api_sign_request({ folder, timestamp }, apiSecret);

    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
      apiKey,
      timestamp,
      signature,
      folder,
      resourceType,
      maxBytes,
      /** Files larger than this are sent in pieces */
      chunkBytes: 20 * MB,
    };
  }
}
