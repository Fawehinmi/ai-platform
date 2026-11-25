import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ActivityDocument = HydratedDocument<Activity>;

export enum ActivityKind {
  QUIZ = 'quiz',
  TIMED_TEST = 'timed_test',
  FINAL_EXAM = 'final_exam',
  ASSIGNMENT = 'assignment',
  CODING = 'coding',
  LAB_REPORT = 'lab_report',
  PROJECT = 'project',
}

/** Activities answered with questions in the browser */
export const QUESTION_KINDS = [ActivityKind.QUIZ, ActivityKind.TIMED_TEST, ActivityKind.FINAL_EXAM];
/** Activities handed in as files, links or text */
export const SUBMISSION_KINDS = [ActivityKind.ASSIGNMENT, ActivityKind.CODING, ActivityKind.LAB_REPORT, ActivityKind.PROJECT];

export enum GradeCategory {
  QUIZZES = 'quizzes',
  ASSIGNMENTS = 'assignments',
  PROJECT = 'project',
  EXAM = 'exam',
}

export function defaultCategory(kind: ActivityKind): GradeCategory {
  if (kind === ActivityKind.QUIZ || kind === ActivityKind.TIMED_TEST) return GradeCategory.QUIZZES;
  if (kind === ActivityKind.FINAL_EXAM) return GradeCategory.EXAM;
  if (kind === ActivityKind.PROJECT) return GradeCategory.PROJECT;
  return GradeCategory.ASSIGNMENTS;
}

export enum QuestionKind {
  SINGLE_CHOICE = 'single_choice',
  MULTIPLE_CHOICE = 'multiple_choice',
  TRUE_FALSE = 'true_false',
  FILL_GAP = 'fill_gap',
  /** Marked by accepted answers or keywords; marked by staff if neither is set */
  SHORT_ANSWER = 'short_answer',
  /** Always marked by staff */
  LONG_ANSWER = 'long_answer',
}

export enum RevealPolicy {
  AFTER_SUBMIT = 'after_submit',
  /** After the due date (cohort) */
  AFTER_CLOSE = 'after_close',
  NEVER = 'never',
}

@Schema({ _id: false })
export class QuestionOption {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  text: string;

  @Prop({ default: false })
  isCorrect: boolean;
}
export const QuestionOptionSchema = SchemaFactory.createForClass(QuestionOption);

@Schema()
export class ActivityQuestion {
  @Prop({ type: String, enum: Object.values(QuestionKind), required: true })
  type: QuestionKind;

  @Prop({ required: true })
  text: string;

  @Prop({ type: [QuestionOptionSchema], default: [] })
  options: QuestionOption[];

  /** Fill-in-the-gap and short answers: any of these counts as correct (not case sensitive) */
  @Prop({ type: [String], default: [] })
  acceptedAnswers: string[];

  /** Short answers: full marks if every keyword appears */
  @Prop({ type: [String], default: [] })
  keywords: string[];

  @Prop({ default: 1, min: 0 })
  points: number;

  @Prop({ default: '' })
  explanation: string;
}
export const ActivityQuestionSchema = SchemaFactory.createForClass(ActivityQuestion);

@Schema({ _id: false })
export class RubricLevel {
  @Prop({ required: true })
  label: string;

  @Prop({ required: true, min: 0 })
  points: number;

  @Prop({ default: '' })
  description: string;
}
export const RubricLevelSchema = SchemaFactory.createForClass(RubricLevel);

@Schema()
export class RubricCriterion {
  @Prop({ required: true })
  title: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ required: true, min: 0 })
  maxPoints: number;

  @Prop({ type: [RubricLevelSchema], default: [] })
  levels: RubricLevel[];
}
export const RubricCriterionSchema = SchemaFactory.createForClass(RubricCriterion);

/** Something learners are graded on: a quiz, test, exam, assignment, lab report or project */
@Schema({ timestamps: true })
export class Activity {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  /** The module (week) it belongs to */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Section', required: true })
  sectionId: Types.ObjectId;

  /** Optional: shown at the end of this lesson */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Lesson', default: null })
  lessonId?: Types.ObjectId | null;

  @Prop({ required: true, trim: true })
  title: string;

  /** Markdown */
  @Prop({ default: '' })
  instructions: string;

  @Prop({ type: String, enum: Object.values(ActivityKind), required: true })
  kind: ActivityKind;

  @Prop({ type: String, enum: Object.values(GradeCategory), required: true })
  category: GradeCategory;

  @Prop({ default: 1 })
  order: number;

  @Prop({ default: false })
  isPublished: boolean;

  /** Must be passed (questions) or graded (submissions) to complete the course */
  @Prop({ default: false })
  isRequired: boolean;

  /** Total marks. For question activities this is the sum of the question points. */
  @Prop({ default: 100, min: 0 })
  maxPoints: number;

  /** Percentage needed to pass this activity */
  @Prop({ default: 60, min: 0, max: 100 })
  passPercent: number;

  // ---------------------------------------------------------------- Questions (quiz, timed test, final exam)

  @Prop({ type: [ActivityQuestionSchema], default: [] })
  questions: (ActivityQuestion & { _id: Types.ObjectId })[];

  /** Empty means no time limit */
  @Prop({ type: Number, default: null })
  timeLimitMinutes?: number | null;

  /** 0 means unlimited attempts */
  @Prop({ default: 0, min: 0 })
  maxAttempts: number;

  @Prop({ default: false })
  shuffleQuestions: boolean;

  @Prop({ type: String, enum: Object.values(RevealPolicy), default: RevealPolicy.AFTER_SUBMIT })
  revealAnswers: RevealPolicy;

  // ---------------------------------------------------------------- Dates for cohort learners (relative to the cohort start)

  /** Opens at the start of this teaching week. Empty means open straight away. */
  @Prop({ type: Number, default: null })
  opensWeek?: number | null;

  /** Due in this teaching week. Empty means no deadline. */
  @Prop({ type: Number, default: null })
  dueWeek?: number | null;

  /** Days after the start of the due week: 0 = first day, 4 = fifth day */
  @Prop({ default: 4, min: 0, max: 6 })
  dueDayOffset: number;

  /** Local time, HH:MM */
  @Prop({ default: '23:59' })
  dueTime: string;

  // ---------------------------------------------------------------- Submissions (assignment, coding, lab report, project)

  @Prop(
    raw({
      allowFiles: { type: Boolean, default: true },
      allowLinks: { type: Boolean, default: true },
      allowText: { type: Boolean, default: true },
      acceptedFormats: { type: [String], default: [] },
      maxFiles: { type: Number, default: 5 },
    }),
  )
  submission: { allowFiles: boolean; allowLinks: boolean; allowText: boolean; acceptedFormats: string[]; maxFiles: number };

  @Prop({ type: [RubricCriterionSchema], default: [] })
  rubric: (RubricCriterion & { _id: Types.ObjectId })[];

  @Prop(
    raw({
      allowLate: { type: Boolean, default: true },
      penaltyPerDay: { type: Number, default: 10 },
      maxPenalty: { type: Number, default: 50 },
    }),
  )
  latePolicy: { allowLate: boolean; penaltyPerDay: number; maxPenalty: number };

  /** Staff can return work once for changes */
  @Prop({ default: true })
  allowResubmission: boolean;

  /** Self-paced learners' work is reviewed by two other learners instead of an instructor */
  @Prop({ default: false })
  selfPacedPeerReview: boolean;

  /** Keep grades hidden until staff release them all together */
  @Prop({ default: false })
  holdGrades: boolean;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const ActivitySchema = SchemaFactory.createForClass(Activity);
ActivitySchema.index({ courseId: 1, sectionId: 1, order: 1 });
ActivitySchema.index({ lessonId: 1 });
