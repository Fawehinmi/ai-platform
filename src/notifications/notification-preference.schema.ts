import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type NotificationPreferenceDocument = HydratedDocument<NotificationPreference>;

/** Which kinds of notification a person also wants by email */
@Schema({ timestamps: true })
export class NotificationPreference {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop(
    raw({
      grades: { type: Boolean },
      deadlines: { type: Boolean },
      announcements: { type: Boolean },
      discussion: { type: Boolean },
      classes: { type: Boolean },
      admissions: { type: Boolean },
      payments: { type: Boolean },
    }),
  )
  email: Partial<Record<string, boolean>>;
}

export const NotificationPreferenceSchema = SchemaFactory.createForClass(NotificationPreference);
