export type SubscriptionNoticeStage =
  | "REMAINING_25_PERCENT"
  | "REMAINING_10_PERCENT"
  | "REMAINING_5_PERCENT"
  | "FINAL_PLAN_DAY"
  | "PENULTIMATE_DELETION_DAY"
  | "FINAL_DELETION_DAY";

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const DELETION_GRACE_PERIOD_MILLISECONDS = 2 * DAY_IN_MILLISECONDS;
const MAPUTO_UTC_OFFSET_HOURS = 2;

function getMaputoDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

function isSameMaputoDate(left: Date, right: Date) {
  const leftDate = getMaputoDateParts(left);
  const rightDate = getMaputoDateParts(right);
  return (
    leftDate.year === rightDate.year &&
    leftDate.month === rightDate.month &&
    leftDate.day === rightDate.day
  );
}

export function getSubscriptionDeletionScheduleAt(expiresAt: Date) {
  const earliestDeletionAt = new Date(
    expiresAt.getTime() + DELETION_GRACE_PERIOD_MILLISECONDS,
  );
  const localDate = getMaputoDateParts(earliestDeletionAt);
  let nextRunAt = new Date(
    Date.UTC(
      localDate.year,
      localDate.month - 1,
      localDate.day,
      7 - MAPUTO_UTC_OFFSET_HOURS,
    ),
  );

  if (nextRunAt < earliestDeletionAt) {
    nextRunAt = new Date(nextRunAt.getTime() + DAY_IN_MILLISECONDS);
  }

  return nextRunAt;
}

export function getDueSubscriptionNoticeStages(
  expiresAt: Date,
  durationDays: number,
  now: Date,
): SubscriptionNoticeStage[] {
  const remainingMilliseconds = expiresAt.getTime() - now.getTime();
  const durationMilliseconds = durationDays * DAY_IN_MILLISECONDS;
  const stages: SubscriptionNoticeStage[] = [];
  const deletionScheduleAt = getSubscriptionDeletionScheduleAt(expiresAt);

  if (remainingMilliseconds > 0) {
    if (remainingMilliseconds <= durationMilliseconds * 0.25) {
      stages.push("REMAINING_25_PERCENT");
    }
    if (remainingMilliseconds <= durationMilliseconds * 0.1) {
      stages.push("REMAINING_10_PERCENT");
    }
    if (remainingMilliseconds <= durationMilliseconds * 0.05) {
      stages.push("REMAINING_5_PERCENT");
    }
  }

  if (isSameMaputoDate(expiresAt, now)) {
    stages.push("FINAL_PLAN_DAY");
  }

  const timeUntilDeletion = deletionScheduleAt.getTime() - now.getTime();
  if (
    timeUntilDeletion > 0 &&
    timeUntilDeletion <= DAY_IN_MILLISECONDS
  ) {
    stages.push("PENULTIMATE_DELETION_DAY");
  } else if (timeUntilDeletion <= 0) {
    stages.push("FINAL_DELETION_DAY");
  }

  return stages;
}

export function isSubscriptionEligibleForDeletion(
  expiresAt: Date,
  now: Date,
) {
  return now.getTime() >= getSubscriptionDeletionScheduleAt(expiresAt).getTime();
}
