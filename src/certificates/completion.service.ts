import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { GradebookService } from '../activities/gradebook.service';
import { PeerReview } from '../activities/peer-review.schema';
import { Submission } from '../activities/submission.schema';
import { Course } from '../courses/course.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { Certificate, CertificateStatus, CertificateType } from './certificate.schema';
import { CertificatesService } from './certificates.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const REVIEWS_REQUIRED = Math.max(1, Number(process.env.PEER_REVIEWS_REQUIRED ?? 2));
/** Self-paced learners must finish their peer reviews to complete a course. Set REQUIRE_PEER_REVIEWS=false to drop this. */
const REQUIRE_REVIEWS = process.env.REQUIRE_PEER_REVIEWS !== 'false';

export interface CompletionCheck {
  key: string;
  label: string;
  done: boolean;
  detail: string;
}

@Injectable()
export class CompletionService {
  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(Certificate.name) private readonly certificateModel: Model<any>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<any>,
    @InjectModel(PeerReview.name) private readonly reviewModel: Model<any>,
    private readonly gradebook: GradebookService,
    private readonly certificates: CertificatesService,
  ) {}

  /** What a learner still needs to do to complete a course */
  async checklist(userId: string, courseId: string) {
    const course = await this.courseModel.findById(courseId).select('title grantedSkills programmeId').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    const [enrollment, existing, lessonIds] = await Promise.all([
      this.enrollmentModel.findOne({ userId: oid(userId), courseId: course._id }).lean().exec(),
      this.certificateModel
        .findOne({ userId: oid(userId), courseId: course._id, type: CertificateType.COURSE_COMPLETION, status: CertificateStatus.VALID })
        .lean()
        .exec(),
      this.lessonModel.find({ courseId: course._id, isPublished: true }).distinct('_id').exec(),
    ]);

    const checks: CompletionCheck[] = [];
    const done = new Set((enrollment?.completedLessons ?? []).map(String));
    const lessonsDone = lessonIds.filter((id: Types.ObjectId) => done.has(id.toString())).length;
    checks.push({ key: 'lessons', label: 'Finish every lesson', done: lessonIds.length > 0 && lessonsDone === lessonIds.length, detail: `${lessonsDone} of ${lessonIds.length} lessons` });

    let grade: number | null = null;
    const grades = await this.gradebook.myCourse(userId, courseId).catch(() => null);
    if (grades && grades.items.length) {
      grade = grades.grade;
      const waiting = grades.items.filter((item) => ['pending', 'returned', 'none'].includes(item.cell.status));
      checks.push({
        key: 'work',
        label: 'Hand in every activity and get it marked',
        done: waiting.length === 0,
        detail: waiting.length ? `Still to do or waiting for marking: ${waiting.map((item) => item.title).join(', ')}` : 'Everything is marked',
      });
      const required = grades.items.filter((item) => item.isRequired);
      if (required.length) {
        const failed = required.filter((item) => item.cell.status === 'missing' || (item.cell.status === 'graded' && (item.cell.percent ?? 0) < item.passPercent));
        const open = required.filter((item) => !['graded', 'missing'].includes(item.cell.status));
        checks.push({
          key: 'required',
          label: 'Pass every required activity',
          done: failed.length === 0 && open.length === 0,
          detail: failed.length ? `Below the pass mark: ${failed.map((item) => item.title).join(', ')}` : `${required.length} required`,
        });
      }
      checks.push({
        key: 'grade',
        label: `Reach the pass mark of ${grades.grading.passMark}%`,
        done: grades.grade !== null && grades.grade >= grades.grading.passMark,
        detail: grades.grade === null ? 'No marks yet' : `Your course grade is ${grades.grade}%`,
      });
    }

    if (REQUIRE_REVIEWS) {
      const peerWork = await this.submissionModel.find({ userId: oid(userId), courseId: course._id, reviewMode: 'peer' }).select('activityId').lean().exec();
      if (peerWork.length) {
        const counts = await Promise.all(
          peerWork.map((item: any) => this.reviewModel.countDocuments({ activityId: item.activityId, reviewerId: oid(userId), status: 'completed' }).exec()),
        );
        const short = counts.filter((count) => count < REVIEWS_REQUIRED).length;
        checks.push({
          key: 'reviews',
          label: `Review ${REVIEWS_REQUIRED} classmates' projects`,
          done: short === 0,
          detail: short ? `Reviews done: ${Math.min(...counts)} of ${REVIEWS_REQUIRED}` : 'Reviews done',
        });
      }
    }

    return {
      course: { _id: course._id, title: course.title },
      enrolled: Boolean(enrollment),
      eligible: Boolean(enrollment) && checks.every((check) => check.done),
      grade,
      certificate: existing ? { code: existing.code, number: existing.number, issuedAt: existing.issuedAt } : null,
      checks,
    };
  }

  /** Issues the course certificate, marks the course complete and awards its skills */
  async claim(userId: string, courseId: string) {
    const status = await this.checklist(userId, courseId);
    if (status.certificate) return status;
    if (!status.eligible) throw new BadRequestException("You haven't finished everything yet. The list on this page shows what's left.");
    const course = await this.courseModel.findById(courseId).select('title grantedSkills programmeId').lean().exec();

    await this.certificates.issue({
      type: CertificateType.COURSE_COMPLETION,
      userId,
      title: course.title,
      courseId: course._id,
      programmeId: course.programmeId ?? null,
      grade: status.grade,
    });
    await this.enrollmentModel.updateOne({ userId: oid(userId), courseId: course._id }, { $set: { status: 'COMPLETED', progressPercentage: 100 } }).exec();

    const masteries = this.courseModel.db.collection('learnerskillmasteries');
    const now = new Date();
    for (const skillId of course.grantedSkills ?? []) {
      await masteries.updateOne(
        { learnerId: oid(userId), skillId },
        { $setOnInsert: { learnerId: oid(userId), skillId, source: 'course_completion', sourceCourseId: course._id, masteredAt: now, createdAt: now, updatedAt: now } },
        { upsert: true },
      );
    }
    return this.checklist(userId, courseId);
  }
}
