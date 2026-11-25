import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PlatformSettings, PlatformSettingsDocument } from './platform-settings.schema';
import { UpdateSettingsDto } from './settings.dto';

@Injectable()
export class SettingsService {
  constructor(@InjectModel(PlatformSettings.name) private readonly settingsModel: Model<PlatformSettingsDocument>) {}

  /** The settings document, created with defaults the first time. */
  async get(): Promise<PlatformSettingsDocument> {
    const existing = await this.settingsModel.findOne({ key: 'global' }).exec();
    if (existing) return existing;
    try {
      return await this.settingsModel.create({ key: 'global' });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return (await this.settingsModel.findOne({ key: 'global' }).exec())!;
      }
      throw error;
    }
  }

  /** What the public website needs. Never includes internal settings. */
  async getPublic() {
    const settings = (await this.get()).toObject();
    return {
      instituteName: settings.instituteName,
      tagline: settings.tagline,
      logoUrl: settings.logoUrl,
      contactEmail: settings.contactEmail,
      phone: settings.phone,
      whatsapp: settings.whatsapp,
      address: settings.address,
      mapUrl: settings.mapUrl,
      socials: settings.socials ?? {},
      currency: settings.currency,
    };
  }

  async update(dto: UpdateSettingsDto): Promise<PlatformSettingsDocument> {
    if (dto.gradingWeights) {
      const { quizzes, assignments, project } = dto.gradingWeights;
      if (quizzes + assignments + project !== 100) {
        throw new BadRequestException('Grading weights must add up to 100.');
      }
    }

    const settings = await this.get();
    const current = settings.toObject();
    const { socials, gradingWeights, ...rest } = dto;

    settings.set(rest);
    if (socials) settings.set('socials', { ...(current.socials ?? {}), ...socials });
    if (gradingWeights) settings.set('gradingWeights', { ...gradingWeights });

    await settings.save();
    return settings;
  }
}
