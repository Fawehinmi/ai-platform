import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ProgrammeDocument = HydratedDocument<Programme>;

export enum CertificateType {
  COURSE_COMPLETION = 'course_completion',
  SEMESTER = 'semester',
  LEVEL = 'level',
  PROFESSIONAL_DIPLOMA = 'professional_diploma',
  FULL_PROGRAMME = 'full_programme',
  PROJECT_EXCELLENCE = 'project_excellence',
  MICRO_CREDENTIAL = 'micro_credential',
}

export enum LearningMode {
  ONLINE = 'online',
  HYBRID = 'hybrid',
  PHYSICAL = 'physical',
}

/** A stage of a programme, e.g. "Level 1". Courses can belong to a level. */
@Schema({ timestamps: true })
export class ProgrammeLevel {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ default: 1 })
  order: number;
}

export const ProgrammeLevelSchema = SchemaFactory.createForClass(ProgrammeLevel);

@Schema({ timestamps: true })
export class Programme {
  @Prop({ required: true, trim: true })
  title: string;

  /** Used in the web address, e.g. /programmes/applied-ai */
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug: string;

  /** One or two sentences for cards and search results */
  @Prop({ default: '' })
  summary: string;

  /** Full description, in Markdown */
  @Prop({ default: '' })
  description: string;

  /** e.g. "12 months" */
  @Prop({ default: '' })
  duration: string;

  @Prop({ default: '' })
  targetAudience: string;

  @Prop({ default: '' })
  entryRequirements: string;

  @Prop({ type: [String], default: [] })
  learningOutcomes: string[];

  @Prop({ type: String, enum: Object.values(CertificateType), default: CertificateType.COURSE_COMPLETION })
  certificateType: CertificateType;

  @Prop({ type: [String], enum: Object.values(LearningMode), default: [LearningMode.ONLINE] })
  learningModes: LearningMode[];

  @Prop({ default: '' })
  coverImage: string;

  /** Programme coordinators */
  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  coordinators: Types.ObjectId[];

  @Prop({ type: [ProgrammeLevelSchema], default: [] })
  levels: (ProgrammeLevel & { _id: Types.ObjectId })[];

  @Prop({ default: false })
  isPublished: boolean;

  @Prop({ default: 1 })
  order: number;

  // ---------------------------------------------------------------- Self-paced option

  /** When true, anyone can pay and start the programme on their own, without applying. */
  @Prop({ default: false })
  selfPacedOpen: boolean;

  /** Self-paced price in naira. 0 means free. */
  @Prop({ default: 0, min: 0 })
  selfPacedPrice: number;

  /** How long self-paced access lasts, in months */
  @Prop({ default: 12, min: 1, max: 60 })
  accessMonths: number;

  /** Price to extend access by another period once it ends. 0 means renewal isn't offered. */
  @Prop({ default: 0, min: 0 })
  renewalPrice: number;
}

export const ProgrammeSchema = SchemaFactory.createForClass(Programme);
ProgrammeSchema.index({ coordinators: 1 });
ProgrammeSchema.index({ isPublished: 1, order: 1 });
