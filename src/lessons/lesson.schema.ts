import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type LessonDocument = HydratedDocument<Lesson>;

export enum ContentType {
  VIDEO = 'video',
  /** Reading */
  TEXT = 'text',
  /** Any download. Older lessons use this. */
  FILE = 'file',
  PDF = 'pdf',
  SLIDES = 'slides',
  CODING = 'coding',
  LAB = 'lab',
  LINK = 'link',
  PROJECT = 'project',
}

export enum AttachmentKind {
  DATASET = 'dataset',
  CODE = 'code',
  NOTES = 'notes',
  SLIDES = 'slides',
  LAB_MANUAL = 'lab_manual',
  OTHER = 'other',
}

@Schema({ timestamps: true })
export class LessonAttachment {
  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, trim: true })
  url: string;

  @Prop({ type: String, enum: Object.values(AttachmentKind), default: AttachmentKind.OTHER })
  kind: AttachmentKind;

  @Prop()
  sizeBytes?: number;

  /** File extension, e.g. "csv" */
  @Prop()
  format?: string;
}

export const LessonAttachmentSchema = SchemaFactory.createForClass(LessonAttachment);

@Schema({ timestamps: true })
export class Lesson {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Section', required: true })
  sectionId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, default: 1 })
  order: number;

  @Prop({ type: String, enum: Object.values(ContentType), required: true })
  contentType: ContentType;

  /** Uploaded video */
  @Prop()
  videoUrl?: string;

  /** Seconds */
  @Prop()
  videoDuration?: number;

  /** YouTube, Vimeo, Loom or Google Drive player address */
  @Prop()
  embedUrl?: string;

  /** Markdown: the reading, or the instructions for coding, lab and project lessons */
  @Prop()
  textContent?: string;

  /** The main file: PDF notes, slides, lab manual or download */
  @Prop()
  fileUrl?: string;

  @Prop()
  fileName?: string;

  /** For link lessons */
  @Prop()
  externalUrl?: string;

  /** Coding exercises: a starter notebook, Colab or GitHub link */
  @Prop()
  starterUrl?: string;

  /** Coding exercises: never sent with the lesson; requested separately */
  @Prop()
  solutionContent?: string;

  @Prop()
  solutionUrl?: string;

  @Prop({ type: [LessonAttachmentSchema], default: [] })
  attachments: (LessonAttachment & { _id: Types.ObjectId })[];

  @Prop({ default: false })
  isFree: boolean;

  @Prop({ default: false })
  isPublished: boolean;

  /** Minutes */
  @Prop()
  estimatedDuration?: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment' })
  assessmentId?: Types.ObjectId;
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
LessonSchema.index({ sectionId: 1, order: 1 });
LessonSchema.index({ courseId: 1 });
