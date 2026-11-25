import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type CertificateDocument = HydratedDocument<Certificate>;

export enum CertificateType {
  COURSE_COMPLETION = 'course_completion',
  SEMESTER = 'semester',
  LEVEL = 'level',
  PROFESSIONAL_DIPLOMA = 'professional_diploma',
  FULL_PROGRAMME = 'full_programme',
  PROJECT_EXCELLENCE = 'project_excellence',
  MICRO_CREDENTIAL = 'micro_credential',
}

export const CERTIFICATE_LABELS: Record<CertificateType, string> = {
  course_completion: 'Certificate of completion',
  semester: 'Semester certificate',
  level: 'Level certificate',
  professional_diploma: 'Professional diploma',
  full_programme: 'Programme certificate',
  project_excellence: 'Certificate of project excellence',
  micro_credential: 'Micro-credential',
};

export enum CertificateStatus {
  VALID = 'valid',
  REVOKED = 'revoked',
}

@Schema({ timestamps: true })
export class Certificate {
  @Prop({ required: true, unique: true }) number: string;
  /** Private code printed on the certificate. Checking needs it, so numbers can't be guessed in order. */
  @Prop({ required: true, unique: true }) code: string;
  @Prop({ type: String, enum: Object.values(CertificateType), required: true }) type: CertificateType;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  /** The name as it was when issued */
  @Prop({ required: true }) recipientName: string;
  @Prop({ default: '' }) studentId: string;
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) description: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null }) courseId?: Types.ObjectId | null;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', default: null }) programmeId?: Types.ObjectId | null;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null }) cohortId?: Types.ObjectId | null;
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null }) levelId?: Types.ObjectId | null;
  @Prop({ type: Number, default: null }) grade?: number | null;
  @Prop({ required: true }) issuedAt: Date;
  /** Empty when issued automatically */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null }) issuedBy?: Types.ObjectId | null;
  @Prop({ type: String, enum: Object.values(CertificateStatus), default: CertificateStatus.VALID }) status: CertificateStatus;
  @Prop() revokedAt?: Date;
  @Prop({ default: '' }) revokedReason: string;
}

export const CertificateSchema = SchemaFactory.createForClass(Certificate);
CertificateSchema.index({ userId: 1, issuedAt: -1 });
CertificateSchema.index({ userId: 1, courseId: 1, type: 1 });
CertificateSchema.index({ userId: 1, programmeId: 1, levelId: 1, type: 1 });
