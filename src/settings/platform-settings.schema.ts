import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PlatformSettingsDocument = HydratedDocument<PlatformSettings>;

export interface SocialLinks {
  facebook?: string;
  instagram?: string;
  x?: string;
  linkedin?: string;
  youtube?: string;
  tiktok?: string;
}

export interface GradingWeights {
  quizzes: number;
  assignments: number;
  project: number;
}

/** One document holds the settings for the whole platform. */
@Schema({ timestamps: true, collection: 'platform_settings' })
export class PlatformSettings {
  @Prop({ default: 'global', unique: true })
  key: string;

  // Institute details, shown on the public website
  @Prop({ default: 'AI-BBI' })
  instituteName: string;

  @Prop({ default: '' })
  tagline: string;

  @Prop({ default: '' })
  logoUrl: string;

  @Prop({ default: '' })
  contactEmail: string;

  @Prop({ default: '' })
  phone: string;

  /** WhatsApp number in international format, e.g. 2348012345678 */
  @Prop({ default: '' })
  whatsapp: string;

  @Prop({ default: '' })
  address: string;

  /** Google Maps embed or share link */
  @Prop({ default: '' })
  mapUrl: string;

  @Prop(
    raw({
      facebook: { type: String, default: '' },
      instagram: { type: String, default: '' },
      x: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      youtube: { type: String, default: '' },
      tiktok: { type: String, default: '' },
    }),
  )
  socials: SocialLinks;

  // Teaching defaults
  @Prop({ default: 'NGN' })
  currency: string;

  /** Course pass mark, in percent */
  @Prop({ default: 60 })
  defaultPassMark: number;

  /** Default course grade weights, in percent. Must add up to 100. */
  @Prop(
    raw({
      quizzes: { type: Number, default: 20 },
      assignments: { type: Number, default: 40 },
      project: { type: Number, default: 40 },
    }),
  )
  gradingWeights: GradingWeights;

  // Numbering
  @Prop({ default: 'AIBBI' })
  studentIdPrefix: string;

  @Prop({ default: 'AIBBI-CERT' })
  certificatePrefix: string;
}

export const PlatformSettingsSchema = SchemaFactory.createForClass(PlatformSettings);
