import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type SkillDocument = HydratedDocument<Skill>;

@Schema({ timestamps: true })
export class Skill {
    @Prop({ required: true, trim: true, unique: true })
    name: string;

    @Prop({ required: true, trim: true })
    category: string;

    @Prop({ trim: true })
    description?: string;

    /** Skills automatically considered mastered if this skill is mastered */
    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
    impliesSkills: Types.ObjectId[];
}

export const SkillSchema = SchemaFactory.createForClass(Skill);
SkillSchema.index({ category: 1 });

