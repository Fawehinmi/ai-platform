import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DiscussionReplyDocument = HydratedDocument<DiscussionReply>;

@Schema({ timestamps: true })
export class DiscussionReply {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'DiscussionThread', required: true })
  threadId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  /** Markdown */
  @Prop({ required: true })
  body: string;

  @Prop({ type: String, default: null })
  staffLabel: string | null;

  /** People who marked it helpful */
  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  helpfulBy: Types.ObjectId[];

  @Prop({ default: 0 })
  helpfulCount: number;

  @Prop({ default: false })
  hidden: boolean;

  @Prop({ default: '' })
  hiddenReason: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  hiddenBy?: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  editedAt?: Date | null;

  createdAt?: Date;
}

export const DiscussionReplySchema = SchemaFactory.createForClass(DiscussionReply);
DiscussionReplySchema.index({ threadId: 1, createdAt: 1 });
DiscussionReplySchema.index({ authorId: 1, createdAt: -1 });
