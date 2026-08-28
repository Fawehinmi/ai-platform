import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type CourseDocument = HydratedDocument<Course>;

@Schema({ timestamps: true })
export class Course {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'LearnerLevel', required: true })
    levelId: Types.ObjectId;

    @Prop({ required: true, trim: true })
    title: string;

    @Prop({ trim: true })
    description?: string;

    @Prop()
    thumbnail?: string;

    @Prop({ required: true, default: 1 })
    order: number;

    @Prop({ default: 0 })
    price: number;

    @Prop({ default: false })
    isPublished: boolean;

    /** Skills a learner must have mastered before enrolling */
    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
    requiredSkills: Types.ObjectId[];

    /** Skills automatically granted to the learner on course completion */
    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
    grantedSkills: Types.ObjectId[];
}

export const CourseSchema = SchemaFactory.createForClass(Course);
CourseSchema.index({ levelId: 1, order: 1 });
