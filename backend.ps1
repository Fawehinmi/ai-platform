
# AI-BBI - public website backend: home data, short courses, website words, enquiries
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
if (-not (Test-Path -LiteralPath (Join-Path $root "src/notifications/notifications.service.ts"))) { throw "Run the Phase 5 backend scripts first." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
function Update-ProjectFile([string]$RelativePath, [string]$Find, [string]$Replace) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  $text = [System.IO.File]::ReadAllText($full) -replace "`r`n", "`n"
  $Find = $Find -replace "`r`n", "`n"
  $Replace = $Replace -replace "`r`n", "`n"
  if ($text.Contains($Replace)) { Write-Host "  $RelativePath already updated"; return }
  if (-not $text.Contains($Find)) { throw "Could not update $RelativePath because the expected text was not found. Paste this message to Claude." }
  [System.IO.File]::WriteAllText($full, $text.Replace($Find, $Replace), $utf8)
  Write-Host "  updated $RelativePath"
}
Write-Host "Public website backend"

# ---------------------------------------------------------------- Website words
Write-ProjectFile "src/website/site-content.schema.ts" @'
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
'@

Write-ProjectFile "src/website/site-content.defaults.ts" @'
import { FaqGroup } from './site-content.schema';

const lines = (...parts: string[]) => parts.join('\n');

/** Starting drafts. Admins edit all of this in Settings. Anything only the institute can decide is in [square brackets]. */
export const DEFAULT_SITE_CONTENT = {
  hero: {
    headline: 'From your first line of Python to your first machine learning model.',
    intro:
      'Learn AI the practical way, online or at our lab in Lekki. A short placement test shows where you should start, live classes keep you moving, and you can pay in parts.',
  },
  about: lines(
    '## Why AI-BBI exists',
    '',
    'Artificial intelligence is changing how work gets done in Nigeria and everywhere else. Most people who want to learn it face the same problems: courses priced in foreign currency, material that assumes you already code, and nobody to ask when you get stuck.',
    '',
    'AI-BBI was set up to fix that. We teach AI from the ground up, priced in naira, with instructors who mark your work and live classes where you can ask questions.',
    '',
    '## How we teach',
    '',
    'Everyone starts with a short placement test, so you begin at the level that fits you instead of repeating what you know. Each week brings short videos, readings, exercises and a live class. You build real projects, get feedback on them, and finish with a certificate anyone can check.',
    '',
    '## Who is behind AI-BBI',
    '',
    '[Write a few sentences about the founder and the team: who you are, what you have built or taught before, and why you started AI-BBI.]',
    '',
    '## Our lab',
    '',
    'Our lab in Lekki, Lagos is where cohort lab days and the robotics bootcamp take place. [Add what learners will find there: equipment, opening hours, how to get there.]'
  ),
  faqs: [
    { group: FaqGroup.FEES, question: 'Can I pay in instalments?', answer: 'Yes. Cohort fees can be paid in up to three parts. The first part confirms your place and is due within 14 days of your offer. Each later part has its own due date, and we remind you before it is due.' },
    { group: FaqGroup.FEES, question: 'How do I pay?', answer: 'All payments go through Paystack, so you can pay by card, bank transfer or USSD. You get a receipt straight away and can see every payment on your Payments page.' },
    { group: FaqGroup.FEES, question: 'Can I get a refund?', answer: 'Read our refund policy for the full details. If you have a problem with a payment, contact us and we will help.' },
    { group: FaqGroup.LEARNING, question: 'Do I need to know how to code?', answer: 'No. AI Foundations starts from zero. If you already know some Python, the placement test notices and you start further along.' },
    { group: FaqGroup.LEARNING, question: 'What is the placement test?', answer: 'A short set of questions taken when you apply to a cohort. It checks what you already know so you start at the right level. You can skip it and start at the beginning.' },
    { group: FaqGroup.LEARNING, question: 'What is the difference between self-paced and a cohort?', answer: 'Self-paced means you learn on your own schedule with 12 months of access, and classmates review your projects. A cohort learns together week by week, with live classes, deadlines and instructors who mark your work.' },
    { group: FaqGroup.LEARNING, question: 'What do I need to take part?', answer: 'A laptop and an internet connection. You can watch lessons and read on a phone, but you will need a laptop for coding exercises and projects.' },
    { group: FaqGroup.LEARNING, question: 'What if I miss a live class?', answer: 'Recordings are added to your schedule after each class. Attendance still counts, so tell your coordinator if you have to miss one.' },
    { group: FaqGroup.CERTIFICATES, question: 'Do I get a certificate?', answer: 'Yes. When you complete a course or programme you receive a certificate with its own number. Employers can check it on our website.' },
    { group: FaqGroup.ROBOTICS, question: 'Who is the robotics bootcamp for?', answer: 'Anyone curious about building things with electronics and code, including secondary school students. No experience is needed. [Add any age limits and whether a parent needs to register younger learners.]' },
  ],
  legal: {
    privacy: lines(
      '## Privacy notice',
      '',
      'This notice explains what personal data AI-BBI collects, why, and your rights under the Nigeria Data Protection Act 2023.',
      '',
      '## What we collect',
      '',
      '- Your name, email address and phone number when you create an account or contact us.',
      '- What you tell us when you apply, such as your education and experience.',
      '- Your learning activity: lessons completed, work handed in, grades and attendance.',
      '- Payment records. Card details are handled by Paystack and never reach us.',
      '',
      '## Why we use it',
      '',
      'To run your account, teach and assess you, process payments, issue certificates, and contact you about your learning. We do not sell your data.',
      '',
      '## Who we share it with',
      '',
      'Only the services we need to run AI-BBI: Paystack for payments, Cloudinary for file storage, our email provider, and our hosting providers. [Confirm this list before publishing.]',
      '',
      '## How long we keep it',
      '',
      '[Say how long you keep account, learning and payment records. Certificate records are usually kept so they can always be checked.]',
      '',
      '## Your rights',
      '',
      'You can ask to see, correct or delete your data, or object to how we use it. Contact [privacy contact email]. You can also complain to the Nigeria Data Protection Commission.'
    ),
    terms: lines(
      '## Terms of use',
      '',
      'By creating an account or paying for a course or programme, you agree to these terms.',
      '',
      '## Your account',
      '',
      'Keep your sign-in details to yourself. You are responsible for what happens on your account.',
      '',
      '## Honest work',
      '',
      'Work you hand in must be your own. Copying, sharing answers to graded work, or getting someone else to do it can lead to a fail mark or removal from the programme. [Describe your process for handling this.]',
      '',
      '## Course material',
      '',
      'Lessons, videos and files are for your own learning. Do not share or resell them.',
      '',
      '## Fees and access',
      '',
      'Prices are in naira. Programme access lasts for the period shown when you pay. If an instalment is more than 14 days overdue, access to programme courses pauses until it is paid. Your progress is kept.',
      '',
      '## Changes',
      '',
      'We may update these terms and will tell you about important changes. [Add the governing law, the institute name as registered, and your registered address.]'
    ),
    refunds: lines(
      '## Refund policy',
      '',
      '[Decide your refund rules before publishing. Common choices are set out below; replace the brackets with your own.]',
      '',
      '## Short courses',
      '',
      'You can ask for a refund within [number] days of buying a course if you have completed less than [percentage] of it.',
      '',
      '## Programmes and cohorts',
      '',
      'Before the cohort starts: [full refund, or refund minus a fee of ...]. After the cohort starts: [rule]. Instalments not yet paid are not charged if you withdraw.',
      '',
      '## How to ask',
      '',
      'Contact us at [refunds contact email] with your name and payment reference. Approved refunds go back to the original payment method within [number] working days.'
    ),
  },
};
'@

# ---------------------------------------------------------------- Enquiries
Write-ProjectFile "src/website/enquiry.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type EnquiryDocument = HydratedDocument<Enquiry>;

export enum EnquiryTopic {
  PROGRAMMES = 'programmes',
  SHORT_COURSES = 'short_courses',
  ROBOTICS = 'robotics',
  PAYMENTS = 'payments',
  PARTNERSHIP = 'partnership',
  OTHER = 'other',
}

export enum EnquiryStatus {
  NEW = 'new',
  REPLIED = 'replied',
  CLOSED = 'closed',
}

/** A message sent from the contact form */
@Schema({ timestamps: true })
export class Enquiry {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true, trim: true, lowercase: true }) email: string;
  @Prop({ default: '' }) phone: string;
  @Prop({ type: String, enum: Object.values(EnquiryTopic), default: EnquiryTopic.OTHER }) topic: EnquiryTopic;
  @Prop({ required: true }) message: string;
  @Prop({ type: String, enum: Object.values(EnquiryStatus), default: EnquiryStatus.NEW }) status: EnquiryStatus;
  @Prop({ default: '' }) staffNote: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null }) handledBy?: Types.ObjectId | null;
  @Prop() handledAt?: Date;
  createdAt?: Date;
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ status: 1, createdAt: -1 });
EnquirySchema.index({ email: 1, createdAt: -1 });
'@

Write-ProjectFile "src/website/website.dto.ts" @'
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { EnquiryStatus, EnquiryTopic } from './enquiry.schema';
import { FaqGroup } from './site-content.schema';

class HeroDto {
  @IsString() @IsNotEmpty({ message: 'The headline cannot be empty.' }) @MaxLength(140) headline: string;
  @IsString() @MaxLength(400) intro: string;
}

class FaqDto {
  @IsString() @IsNotEmpty({ message: 'Every FAQ needs a question.' }) @MaxLength(200) question: string;
  @IsString() @IsNotEmpty({ message: 'Every FAQ needs an answer.' }) @MaxLength(3000) answer: string;
  @IsEnum(FaqGroup) group: FaqGroup;
}

class LegalDto {
  @IsString() @MaxLength(60000) privacy: string;
  @IsString() @MaxLength(60000) terms: string;
  @IsString() @MaxLength(60000) refunds: string;
}

export class UpdateSiteContentDto {
  @IsOptional() @ValidateNested() @Type(() => HeroDto) hero?: HeroDto;
  @IsOptional() @IsString() @MaxLength(30000) about?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => FaqDto) faqs?: FaqDto[];
  @IsOptional() @ValidateNested() @Type(() => LegalDto) legal?: LegalDto;
  @IsOptional() @IsBoolean() legalReviewed?: boolean;
}

export class CreateEnquiryDto {
  @IsString() @IsNotEmpty({ message: 'Tell us your name.' }) @MaxLength(100) name: string;
  @IsEmail({}, { message: 'Enter an email address we can reply to.' }) @MaxLength(200) email: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsEnum(EnquiryTopic) topic?: EnquiryTopic;
  @IsString() @IsNotEmpty({ message: 'Write your message.' }) @MaxLength(4000) message: string;
  /** Left empty by people. Bots fill it in. */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

export class ListEnquiriesQueryDto {
  @IsOptional() @IsEnum(EnquiryStatus) status?: EnquiryStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

export class UpdateEnquiryDto {
  @IsOptional() @IsIn(Object.values(EnquiryStatus)) status?: EnquiryStatus;
  @IsOptional() @IsString() @MaxLength(3000) staffNote?: string;
}
'@

# ---------------------------------------------------------------- Services
Write-ProjectFile "src/website/website.service.ts" @'
import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgrammeEnrollmentsService } from '../programme-enrollments/programme-enrollments.service';
import { Programme } from '../programmes/programme.schema';
import { Section } from '../sections/section.schema';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/users.schema';
import { Enquiry, EnquiryDocument, EnquiryStatus } from './enquiry.schema';
import { DEFAULT_SITE_CONTENT } from './site-content.defaults';
import { SiteContent, SiteContentDocument } from './site-content.schema';
import { CreateEnquiryDto, ListEnquiriesQueryDto, UpdateEnquiryDto, UpdateSiteContentDto } from './website.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const DAY_MS = 24 * 60 * 60 * 1000;
const ENQUIRY_PAGE = 25;

@Injectable()
export class WebsiteService {
  constructor(
    @InjectModel(SiteContent.name) private readonly contentModel: Model<SiteContentDocument>,
    @InjectModel(Enquiry.name) private readonly enquiryModel: Model<EnquiryDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly settings: SettingsService,
    private readonly enrollments: ProgrammeEnrollmentsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- Website words

  /** Fills itself with the starting drafts the first time it is read */
  async content() {
    const existing = await this.contentModel.findOne({ key: 'site' }).lean().exec();
    if (existing) return existing;
    try {
      return (await this.contentModel.create({ key: 'site', ...DEFAULT_SITE_CONTENT })).toObject();
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return this.contentModel.findOne({ key: 'site' }).lean().exec();
      throw error;
    }
  }

  async updateContent(dto: UpdateSiteContentDto) {
    await this.content();
    const set: Record<string, unknown> = {};
    if (dto.hero) set.hero = { headline: dto.hero.headline.trim(), intro: dto.hero.intro.trim() };
    if (dto.about !== undefined) set.about = dto.about.trim();
    if (dto.faqs) set.faqs = dto.faqs.map((faq) => ({ question: faq.question.trim(), answer: faq.answer.trim(), group: faq.group }));
    if (dto.legal) set.legal = dto.legal;
    if (dto.legalReviewed !== undefined) set.legalReviewed = dto.legalReviewed;
    await this.contentModel.updateOne({ key: 'site' }, { $set: set }).exec();
    return this.content();
  }

  /** Institute details and website words, for every public page */
  async site() {
    const [institute, content] = await Promise.all([this.settings.getPublic(), this.content()]);
    return { institute, content };
  }

  // ---------------------------------------------------------------- Public catalogue

  /** Everything the home page needs, in one call */
  async home() {
    const programmes = await this.programmeModel
      .find({ isPublished: true })
      .select('title slug summary duration certificateType learningModes levels selfPacedOpen selfPacedPrice accessMonths order coverImage')
      .sort({ order: 1, createdAt: 1 })
      .lean()
      .exec();
    const featured: any = programmes[0] ?? null;

    let path: any[] | null = null;
    if (featured) {
      const courses = await this.courseModel
        .find({ programmeId: featured._id, isPublished: true })
        .select('title programmeLevelId order')
        .sort({ order: 1 })
        .lean()
        .exec();
      path = [...(featured.levels ?? [])]
        .sort((a: any, b: any) => a.order - b.order)
        .map((level: any) => ({
          _id: level._id,
          name: level.name,
          description: level.description,
          courses: courses.filter((course: any) => course.programmeLevelId?.toString() === level._id.toString()).map((course: any) => course.title),
        }));
    }

    const [cohorts, shortCourses] = await Promise.all([this.upcomingCohorts(), this.shortCourses(3)]);
    const featuredCohort = featured ? cohorts.find((cohort) => cohort.programme.slug === featured.slug) ?? null : null;
    const cheapest = shortCourses.reduce<number | null>((low, course) => (course.price > 0 && (low === null || course.price < low) ? course.price : low), null);

    return {
      featured: featured
        ? {
            title: featured.title,
            slug: featured.slug,
            summary: featured.summary,
            duration: featured.duration,
            selfPacedOpen: featured.selfPacedOpen,
            selfPacedPrice: featured.selfPacedPrice,
            accessMonths: featured.accessMonths,
            path,
          }
        : null,
      prices: {
        shortCourseFrom: cheapest,
        selfPaced: featured?.selfPacedOpen ? featured.selfPacedPrice : null,
        cohort: featuredCohort ? { price: featuredCohort.price, instalmentCount: featuredCohort.instalmentCount } : null,
      },
      cohorts: cohorts.slice(0, 4),
      programmes: programmes.map((programme: any) => ({
        title: programme.title,
        slug: programme.slug,
        summary: programme.summary,
        duration: programme.duration,
        certificateType: programme.certificateType,
        learningModes: programme.learningModes,
        levels: (programme.levels ?? []).length,
      })),
      shortCourses,
    };
  }

  /** Cohorts taking applications, soonest first */
  async upcomingCohorts() {
    const programmes = await this.programmeModel.find({ isPublished: true }).select('title slug').lean().exec();
    const bySlug = new Map(programmes.map((programme: any) => [programme._id.toString(), programme]));
    const now = Date.now();
    const cohorts = await this.cohortModel
      .find({ status: 'open', programmeId: { $in: programmes.map((programme: any) => programme._id) } })
      .select('programmeId name startDate endDate applicationDeadline mode venue price instalmentCount capacity')
      .sort({ startDate: 1 })
      .lean()
      .exec();
    const open = cohorts.filter((cohort: any) => !cohort.applicationDeadline || new Date(cohort.applicationDeadline).getTime() + DAY_MS > now);
    return Promise.all(
      open.map(async (cohort: any) => {
        const programme: any = bySlug.get(cohort.programmeId.toString());
        return {
          _id: cohort._id,
          name: cohort.name,
          programme: { title: programme?.title ?? '', slug: programme?.slug ?? '' },
          startDate: cohort.startDate,
          endDate: cohort.endDate ?? null,
          applicationDeadline: cohort.applicationDeadline ?? null,
          mode: cohort.mode,
          venue: cohort.venue,
          price: cohort.price ?? 0,
          instalmentCount: cohort.instalmentCount ?? 1,
          placesLeft: cohort.capacity ? Math.max(0, cohort.capacity - (await this.enrollments.takenPlaces(cohort._id))) : null,
        };
      }),
    );
  }

  /** Published courses anyone can buy on their own */
  async shortCourses(limit?: number) {
    const query = this.courseModel
      .find({ isPublished: true, programmeOnly: { $ne: true } })
      .select('title description thumbnail price levelId grantedSkills instructors programmeId order')
      .sort({ order: 1, createdAt: 1 });
    if (limit) query.limit(limit);
    const courses = await query.lean().exec();
    return this.describeCourses(courses);
  }

  /** One short course with its outline. Lesson content is never included. */
  async shortCourse(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('This course is not available.');
    const course = await this.courseModel.findOne({ _id: oid(id), isPublished: true, programmeOnly: { $ne: true } }).lean().exec();
    if (!course) throw new NotFoundException('This course is not available.');
    const [described] = await this.describeCourses([course]);
    const [sections, lessons] = await Promise.all([
      this.sectionModel.find({ courseId: course._id, isPublished: true }).select('title description order weekNumber').sort({ order: 1 }).lean().exec(),
      this.lessonModel.find({ courseId: course._id, isPublished: true }).select('sectionId title contentType estimatedDuration isFree order').sort({ order: 1 }).lean().exec(),
    ]);
    return {
      ...described,
      outline: sections.map((section: any) => ({
        _id: section._id,
        title: section.title,
        description: section.description ?? '',
        lessons: lessons
          .filter((lesson: any) => lesson.sectionId.toString() === section._id.toString())
          .map((lesson: any) => ({ _id: lesson._id, title: lesson.title, contentType: lesson.contentType, minutes: lesson.estimatedDuration ?? null, isFree: lesson.isFree })),
      })),
    };
  }

  private async describeCourses(courses: any[]) {
    if (!courses.length) return [];
    const db = this.courseModel.db;
    const ids = courses.map((course) => course._id);
    const [stats, levels, skills, instructors, programmes] = await Promise.all([
      this.lessonModel
        .aggregate([
          { $match: { courseId: { $in: ids }, isPublished: true } },
          { $group: { _id: '$courseId', lessons: { $sum: 1 }, minutes: { $sum: { $ifNull: ['$estimatedDuration', 0] } } } },
        ])
        .exec(),
      db.collection('learnerlevels').find({ _id: { $in: courses.map((course) => course.levelId).filter(Boolean) } }).project({ name: 1 }).toArray(),
      db.collection('skills').find({ _id: { $in: courses.flatMap((course) => course.grantedSkills ?? []) } }).project({ name: 1 }).toArray(),
      this.userModel.find({ _id: { $in: courses.flatMap((course) => course.instructors ?? []) } }).select('firstName lastName').lean().exec(),
      this.programmeModel.find({ _id: { $in: courses.map((course) => course.programmeId).filter(Boolean) } }).select('title slug').lean().exec(),
    ]);
    const statById = new Map(stats.map((row: any) => [row._id.toString(), row]));
    const levelById = new Map(levels.map((level: any) => [level._id.toString(), level.name]));
    const skillById = new Map(skills.map((skill: any) => [skill._id.toString(), skill.name]));
    const personById = new Map(instructors.map((person: any) => [person._id.toString(), [person.firstName, person.lastName].filter(Boolean).join(' ')]));
    const programmeById = new Map(programmes.map((programme: any) => [programme._id.toString(), { title: programme.title, slug: programme.slug }]));

    return courses.map((course) => {
      const stat: any = statById.get(course._id.toString());
      return {
        _id: course._id,
        title: course.title,
        description: course.description ?? '',
        thumbnail: course.thumbnail ?? null,
        price: course.price ?? 0,
        level: course.levelId ? levelById.get(course.levelId.toString()) ?? null : null,
        lessons: stat?.lessons ?? 0,
        minutes: stat?.minutes ?? 0,
        skills: (course.grantedSkills ?? []).map((id: Types.ObjectId) => skillById.get(id.toString())).filter(Boolean),
        instructors: (course.instructors ?? []).map((id: Types.ObjectId) => personById.get(id.toString())).filter(Boolean),
        programme: course.programmeId ? programmeById.get(course.programmeId.toString()) ?? null : null,
      };
    });
  }

  // ---------------------------------------------------------------- Enquiries

  async createEnquiry(dto: CreateEnquiryDto) {
    // A filled-in hidden field means a bot. Pretend all is well and keep nothing.
    if (dto.website?.trim()) return { received: true };

    const email = dto.email.trim().toLowerCase();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [fromThisEmail, recent] = await Promise.all([
      this.enquiryModel.countDocuments({ email, createdAt: { $gt: hourAgo } }).exec(),
      this.enquiryModel.countDocuments({ createdAt: { $gt: new Date(Date.now() - 10 * 60 * 1000) } }).exec(),
    ]);
    if (fromThisEmail >= 3) throw new HttpException("We've already received your messages. We'll reply soon.", HttpStatus.TOO_MANY_REQUESTS);
    if (recent >= 30) throw new HttpException('We are receiving a lot of messages right now. Please try again in a few minutes.', HttpStatus.TOO_MANY_REQUESTS);

    const enquiry = await this.enquiryModel.create({
      name: dto.name.trim(),
      email,
      phone: dto.phone?.trim() ?? '',
      topic: dto.topic,
      message: dto.message.trim(),
    });

    const admins = await this.userModel.find({ roles: { $in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: { $ne: false } }).distinct('_id').exec();
    if (admins.length) {
      await this.notifications.notify({
        userIds: admins,
        type: 'general',
        title: `New enquiry from ${enquiry.name}`,
        body: enquiry.message.slice(0, 140),
        link: '/admin/enquiries',
      });
    }
    return { received: true };
  }

  async listEnquiries(query: ListEnquiriesQueryDto) {
    const page = query.page ?? 1;
    const filter = query.status ? { status: query.status } : {};
    const [items, total, counts] = await Promise.all([
      this.enquiryModel
        .find(filter)
        .populate('handledBy', 'firstName lastName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * ENQUIRY_PAGE)
        .limit(ENQUIRY_PAGE)
        .lean()
        .exec(),
      this.enquiryModel.countDocuments(filter).exec(),
      this.enquiryModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
    ]);
    return { items, total, page, pageSize: ENQUIRY_PAGE, statusCounts: Object.fromEntries(counts.map((row) => [row._id, row.count])) };
  }

  async updateEnquiry(user: AuthUser, id: string, dto: UpdateEnquiryDto) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('This enquiry does not exist.');
    const set: Record<string, unknown> = { handledBy: oid(user.sub), handledAt: new Date() };
    if (dto.status) set.status = dto.status;
    if (dto.staffNote !== undefined) set.staffNote = dto.staffNote.trim();
    const updated = await this.enquiryModel
      .findByIdAndUpdate(id, { $set: set }, { new: true })
      .populate('handledBy', 'firstName lastName')
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('This enquiry does not exist.');
    return updated;
  }

  newEnquiryCount() {
    return this.enquiryModel.countDocuments({ status: EnquiryStatus.NEW }).exec();
  }
}
'@

Write-ProjectFile "src/website/website.controller.ts" @'
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CreateEnquiryDto, ListEnquiriesQueryDto, UpdateEnquiryDto, UpdateSiteContentDto } from './website.dto';
import { WebsiteService } from './website.service';

/** The public website. No sign-in, nothing private. */
@Controller('public')
export class PublicWebsiteController {
  constructor(private readonly website: WebsiteService) {}

  @Get('site')
  site() {
    return this.website.site();
  }

  @Get('home')
  home() {
    return this.website.home();
  }

  @Get('cohorts')
  cohorts() {
    return this.website.upcomingCohorts();
  }

  @Get('courses')
  courses() {
    return this.website.shortCourses();
  }

  @Get('courses/:id')
  course(@Param('id') id: string) {
    return this.website.shortCourse(id);
  }

  @Post('enquiries')
  @HttpCode(HttpStatus.CREATED)
  enquire(@Body() dto: CreateEnquiryDto) {
    return this.website.createEnquiry(dto);
  }
}

/** Admins: website words */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/site-content')
export class AdminSiteContentController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  get() {
    return this.website.content();
  }

  @Put()
  update(@Body() dto: UpdateSiteContentDto) {
    return this.website.updateContent(dto);
  }
}

/** Admins and coordinators: the contact form inbox */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/enquiries')
export class AdminEnquiriesController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  list(@Query() query: ListEnquiriesQueryDto) {
    return this.website.listEnquiries(query);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateEnquiryDto) {
    return this.website.updateEnquiry(req.user, id, dto);
  }
}
'@

Write-ProjectFile "src/website/website.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../users/users.schema';
import { Enquiry, EnquirySchema } from './enquiry.schema';
import { SiteContent, SiteContentSchema } from './site-content.schema';
import { AdminEnquiriesController, AdminSiteContentController, PublicWebsiteController } from './website.controller';
import { WebsiteService } from './website.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SiteContent.name, schema: SiteContentSchema },
      { name: Enquiry.name, schema: EnquirySchema },
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [WebsiteService],
  controllers: [PublicWebsiteController, AdminSiteContentController, AdminEnquiriesController],
  exports: [WebsiteService],
})
export class WebsiteModule {}
'@

Update-ProjectFile "src/app.module.ts" `
  "import { DiscussionsModule } from './discussions/discussions.module';" `
  "import { DiscussionsModule } from './discussions/discussions.module';`nimport { WebsiteModule } from './website/website.module';"
Update-ProjectFile "src/app.module.ts" `
  "    DiscussionsModule," `
  "    DiscussionsModule,`n    WebsiteModule,"

Write-Host ""
Write-Host "Done. Restart with: npm run start:dev"