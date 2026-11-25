const DAY_MS = 24 * 60 * 60 * 1000;

/** Minutes ahead of UTC for due times. Nigeria is UTC+1 all year. */
const OFFSET_MINUTES = Number(process.env.TIMEZONE_OFFSET_MINUTES ?? 60);

interface Schedulable {
  opensWeek?: number | null;
  dueWeek?: number | null;
  dueDayOffset?: number;
  dueTime?: string;
}

/**
 * When an activity opens and is due for a learner in a cohort.
 * Learners outside a cohort (self-paced, single course) have no dates: open now, no deadline.
 */
export function activityDates(activity: Schedulable, cohortStart: Date | null): { opensAt: Date | null; dueAt: Date | null } {
  if (!cohortStart) return { opensAt: null, dueAt: null };

  // The cohort start date is stored as midnight UTC of that day
  const startDay = Date.UTC(cohortStart.getUTCFullYear(), cohortStart.getUTCMonth(), cohortStart.getUTCDate());

  const opensAt = activity.opensWeek
    ? new Date(startDay + (activity.opensWeek - 1) * 7 * DAY_MS - OFFSET_MINUTES * 60 * 1000)
    : null;

  let dueAt: Date | null = null;
  if (activity.dueWeek) {
    const [hours, minutes] = (activity.dueTime ?? '23:59').split(':').map((part) => Number(part) || 0);
    const dueDay = startDay + ((activity.dueWeek - 1) * 7 + (activity.dueDayOffset ?? 4)) * DAY_MS;
    dueAt = new Date(dueDay + (hours * 60 + minutes - OFFSET_MINUTES) * 60 * 1000);
  }
  return { opensAt, dueAt };
}
