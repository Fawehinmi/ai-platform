import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type LessonDocument = HydratedDocument<Lesson>;

export enum ContentType {
    VIDEO = 'video',
    TEXT = 'text',
    FILE = 'file',
}

@Schema({ timestamps: true })
export class Lesson {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Section', required: true })
    sectionId: MongooseSchema.Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
    courseId: MongooseSchema.Types.ObjectId;

    @Prop({ required: true, trim: true })
    title: string;

    @Prop({ required: true, default: 1 })
    order: number;

    @Prop({
        type: String,
        enum: Object.values(ContentType),
        required: true,
    })
    contentType: ContentType;

    @Prop()
    videoUrl?: string;

    @Prop()
    videoDuration?: number; // seconds

    @Prop()
    textContent?: string; // rich text HTML / markdown

    @Prop()
    fileUrl?: string;

    @Prop({ default: false })
    isFree: boolean;

    @Prop({ default: false })
    isPublished: boolean;

    @Prop()
    estimatedDuration?: number; // minutes

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment' })
    assessmentId?: MongooseSchema.Types.ObjectId;
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
LessonSchema.index({ sectionId: 1, order: 1 });
LessonSchema.index({ courseId: 1 });
