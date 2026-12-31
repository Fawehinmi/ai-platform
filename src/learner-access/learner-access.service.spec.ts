import { Types } from 'mongoose';
import { ProgrammeEnrollmentStatus } from '../programme-enrollments/programme-enrollment.schema';
import { ProgrammeEnrollmentsService } from '../programme-enrollments/programme-enrollments.service';
import { LearnerAccessService } from './learner-access.service';

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);

const userId = new Types.ObjectId();
const courseId = new Types.ObjectId();
const programmeId = new Types.ObjectId();

const query = (value: unknown) => {
  const chain: any = { select: () => chain, lean: () => chain, exec: () => Promise.resolve(value) };
  return chain;
};

function place(status: ProgrammeEnrollmentStatus, extra: Record<string, unknown> = {}) {
  return { _id: new Types.ObjectId(), userId, programmeId, status, accessExpiresAt: inDays(100), instalments: [], ...extra };
}

/** A course enrollment the learner got through the programme, linked to `linkedTo` */
function courseEnrollment(linkedTo: Types.ObjectId, source = 'programme') {
  const document: any = { userId, courseId, source, programmeEnrollmentId: linkedTo };
  document.save = jest.fn().mockResolvedValue(document);
  return document;
}

function setup(places: any[], enrollment: any = null) {
  const created: any[] = [];
  const enrollmentModel: any = {
    findOne: () => query(enrollment),
    create: (value: any) => {
      created.push(value);
      return Promise.resolve(value);
    },
  };
  const courseModel: any = { findById: () => query({ programmeId }) };
  const placeModel: any = { find: (filter: any) => query(places.filter((item) => filter.status.$in.includes(item.status))) };
  const programmes = new ProgrammeEnrollmentsService(null as any, null as any, null as any, null as any, null as any);
  const service = new LearnerAccessService(enrollmentModel, courseModel, placeModel, null as any, programmes);
  return { created, check: () => service.check(userId.toString(), courseId.toString()) };
}

describe('LearnerAccessService.check', () => {
  it('keeps courses open after the programme is marked complete', async () => {
    const completed = place(ProgrammeEnrollmentStatus.COMPLETED);
    const enrollment = courseEnrollment(completed._id);
    const result = await setup([completed], enrollment).check();
    expect(result).toEqual({ allowed: true, enrollment });
    expect(enrollment.save).not.toHaveBeenCalled();
  });

  it('lets a learner who completed the programme open a course for the first time', async () => {
    const completed = place(ProgrammeEnrollmentStatus.COMPLETED);
    const { check, created } = setup([completed]);
    expect((await check()).allowed).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0].programmeEnrollmentId).toBe(completed._id);
  });

  it('ends access for a completed programme on its access end date', async () => {
    const completed = place(ProgrammeEnrollmentStatus.COMPLETED, { accessExpiresAt: inDays(-1) });
    const result = await setup([completed], courseEnrollment(completed._id)).check();
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('programme_inactive');
  });

  it('uses the place they are still studying in when they have also completed another', async () => {
    const completed = place(ProgrammeEnrollmentStatus.COMPLETED);
    const active = place(ProgrammeEnrollmentStatus.ACTIVE);
    const enrollment = courseEnrollment(completed._id);
    expect((await setup([completed, active], enrollment).check()).allowed).toBe(true);
    expect(enrollment.programmeEnrollmentId).toBe(active._id);
  });

  it('still opens courses for an active programme', async () => {
    const active = place(ProgrammeEnrollmentStatus.ACTIVE);
    expect((await setup([active], courseEnrollment(active._id)).check()).allowed).toBe(true);
  });

  it.each([
    ['an instalment is more than 14 days late', place(ProgrammeEnrollmentStatus.ACTIVE, { instalments: [{ dueDate: inDays(-20) }] })],
    ['the access period has ended', place(ProgrammeEnrollmentStatus.ACTIVE, { accessExpiresAt: inDays(-1) })],
    ['the place is not paid for yet', place(ProgrammeEnrollmentStatus.AWAITING_PAYMENT)],
    ['the learner withdrew', place(ProgrammeEnrollmentStatus.WITHDRAWN)],
  ])('stays closed when %s', async (_reason, item) => {
    expect((await setup([item], courseEnrollment(item._id)).check()).allowed).toBe(false);
  });

  it('never closes a course the learner bought on its own', async () => {
    const expired = place(ProgrammeEnrollmentStatus.COMPLETED, { accessExpiresAt: inDays(-1) });
    expect((await setup([expired], courseEnrollment(expired._id, 'purchase')).check()).allowed).toBe(true);
  });
});
