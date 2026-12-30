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
import { DEFAULT_SITE_CONTENT, withoutRetiredWording } from './site-content.defaults';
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
    if (existing) {
      return {
        ...existing,
        hero: { ...existing.hero, intro: withoutRetiredWording(existing.hero?.intro ?? '') },
        about: withoutRetiredWording(existing.about ?? ''),
      };
    }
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
