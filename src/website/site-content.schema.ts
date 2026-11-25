import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SiteContentDocument = HydratedDocument<SiteContent>;

export enum FaqGroup {
  FEES = 'fees',
  LEARNING = 'learning',
  CERTIFICATES = 'certificates',
  ROBOTICS = 'robotics',
  GENERAL = 'general',
}

/** Words on the public website that admins can edit. There is one of these. */
@Schema({ timestamps: true, collection: 'sitecontents' })
export class SiteContent {
  @Prop({ default: 'site', unique: true })
  key: string;

  @Prop(raw({ headline: { type: String, default: '' }, intro: { type: String, default: '' } }))
  hero: { headline: string; intro: string };

  /** Markdown */
  @Prop({ default: '' })
  about: string;

  @Prop(
    raw([
      {
        question: { type: String, required: true },
        answer: { type: String, required: true },
        group: { type: String, enum: Object.values(FaqGroup), default: FaqGroup.GENERAL },
      },
    ]),
  )
  faqs: { _id?: unknown; question: string; answer: string; group: FaqGroup }[];

  @Prop(raw({ privacy: { type: String, default: '' }, terms: { type: String, default: '' }, refunds: { type: String, default: '' } }))
  legal: { privacy: string; terms: string; refunds: string };

  /** Set once a lawyer has checked the legal pages */
  @Prop({ default: false })
  legalReviewed: boolean;
}

export const SiteContentSchema = SchemaFactory.createForClass(SiteContent);
