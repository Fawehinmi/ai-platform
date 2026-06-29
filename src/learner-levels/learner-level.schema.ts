import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LearnerLevelDocument = HydratedDocument<LearnerLevel>;

@Schema({ timestamps: true })
export class LearnerLevel {
    @Prop({ required: true, trim: true })
    name: string;

    @Prop({ required: true, trim: true })
    description: string;

    @Prop({ required: true, default: 1 })
    order: number;

    @Prop({ default: true })
    isActive: boolean;
}

export const LearnerLevelSchema = SchemaFactory.createForClass(LearnerLevel);
LearnerLevelSchema.index({ order: 1 });
