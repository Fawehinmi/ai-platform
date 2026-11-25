import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'crypto';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../auth/auth-user';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/users.schema';
import { Certificate, CertificateDocument, CERTIFICATE_LABELS, CertificateStatus, CertificateType } from './certificate.schema';
import { AwardCertificateDto, ListCertificatesQueryDto } from './certificates.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAGE_SIZE = 25;

function newCode(): string {
  const chars = Array.from({ length: 10 }, () => CODE_LETTERS[randomInt(0, CODE_LETTERS.length)]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

export interface IssueInput {
  type: CertificateType;
  userId: Types.ObjectId | string;
  title: string;
  description?: string;
  courseId?: Types.ObjectId | null;
  programmeId?: Types.ObjectId | null;
  cohortId?: Types.ObjectId | null;
  levelId?: Types.ObjectId | null;
  grade?: number | null;
  issuedBy?: string | null;
}

@Injectable()
export class CertificatesService {
  constructor(
    @InjectModel(Certificate.name) private readonly certificateModel: Model<CertificateDocument>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async issue(input: IssueInput) {
    const user = await this.userModel.findById(input.userId).select('firstName lastName email studentId').lean().exec();
    if (!user) throw new NotFoundException('This learner does not exist.');
    const settings: any = await this.settings.get();
    const prefix = settings?.certificatePrefix || 'AIBBI-CERT';
    const year = new Date().getFullYear();
    const counter: any = await this.certificateModel.db
      .collection('counters')
      .findOneAndUpdate({ key: `certificate:${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    const seq = (counter?.value ?? counter)?.seq ?? 1;

    const certificate = await this.certificateModel.create({
      number: `${prefix}-${year}-${String(seq).padStart(4, '0')}`,
      code: newCode(),
      type: input.type,
      userId: oid(input.userId),
      recipientName: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email,
      studentId: user.studentId ?? '',
      title: input.title,
      description: input.description ?? '',
      courseId: input.courseId ?? null,
      programmeId: input.programmeId ?? null,
      cohortId: input.cohortId ?? null,
      levelId: input.levelId ?? null,
      grade: input.grade ?? null,
      issuedAt: new Date(),
      issuedBy: input.issuedBy ? oid(input.issuedBy) : null,
    });

    await this.notifications.notify({
      userIds: [certificate.userId],
      type: 'certificate_issued',
      title: `Your certificate: ${certificate.title}`,
      body: `${CERTIFICATE_LABELS[certificate.type]}, number ${certificate.number}`,
      link: `/certificates/${certificate.code}`,
      email: {
        subject: `Your AI-BBI certificate: ${certificate.title}`,
        paragraphs: [
          `Congratulations. Your ${CERTIFICATE_LABELS[certificate.type].toLowerCase()} for ${certificate.title} is ready.`,
          `Certificate number ${certificate.number}. Anyone can check it with the code ${certificate.code}.`,
        ],
        actionLabel: 'View your certificate',
      },
    });
    return certificate.toObject();
  }

  mine(userId: string) {
    return this.certificateModel.find({ userId: oid(userId) }).sort({ issuedAt: -1 }).lean().exec();
  }

  /** Public: what anyone checking a certificate may see */
  async verify(code: string) {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 10) throw new NotFoundException('No certificate has this code. Check it and try again.');
    const formatted = `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8)}`;
    const certificate = await this.certificateModel.findOne({ code: formatted }).lean().exec();
    if (!certificate) throw new NotFoundException('No certificate has this code. Check it and try again.');
    const settings: any = await this.settings.get();
    return {
      number: certificate.number,
      code: certificate.code,
      type: certificate.type,
      typeLabel: CERTIFICATE_LABELS[certificate.type],
      recipientName: certificate.recipientName,
      title: certificate.title,
      description: certificate.description,
      grade: certificate.grade ?? null,
      issuedAt: certificate.issuedAt,
      status: certificate.status,
      revokedReason: certificate.status === CertificateStatus.REVOKED ? certificate.revokedReason : '',
      institute: { name: settings?.instituteName || 'AI-BBI', logoUrl: settings?.logoUrl || '', address: settings?.address || '' },
    };
  }

  async list(query: ListCertificatesQueryDto) {
    const filter: Record<string, unknown> = {};
    if (query.type) filter.type = query.type;
    if (query.status) filter.status = query.status;
    if (query.search?.trim()) {
      const pattern = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ recipientName: pattern }, { number: pattern }, { title: pattern }, { studentId: pattern }];
    }
    const page = query.page ?? 1;
    const [items, total] = await Promise.all([
      this.certificateModel.find(filter as any).sort({ issuedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean().exec(),
      this.certificateModel.countDocuments(filter as any).exec(),
    ]);
    return { items, total, page, pageSize: PAGE_SIZE };
  }

  award(user: AuthUser, dto: AwardCertificateDto) {
    return this.issue({
      type: dto.type,
      userId: dto.userId,
      title: dto.title.trim(),
      description: dto.description?.trim(),
      courseId: dto.courseId ? oid(dto.courseId) : null,
      programmeId: dto.programmeId ? oid(dto.programmeId) : null,
      grade: dto.grade ?? null,
      issuedBy: user.sub,
    });
  }

  async revoke(id: string, reason: string) {
    const certificate = await this.certificateModel.findById(id).exec();
    if (!certificate) throw new NotFoundException('This certificate does not exist.');
    if (certificate.status === CertificateStatus.REVOKED) throw new BadRequestException('This certificate is already revoked.');
    certificate.status = CertificateStatus.REVOKED;
    certificate.revokedAt = new Date();
    certificate.revokedReason = reason.trim();
    await certificate.save();
    return certificate.toObject();
  }
}
