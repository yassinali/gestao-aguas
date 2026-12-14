import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getDueSubscriptionNoticeStages,
  getSubscriptionDeletionScheduleAt,
  isSubscriptionEligibleForDeletion,
} from "./subscription-notice-schedule.ts";

const DAY = 24 * 60 * 60 * 1000;
const expiry = new Date("2026-12-30T12:00:00.000Z");

test("sends the 25 percent notice at the configured trial threshold", () => {
  const now = new Date(expiry.getTime() - 15 * DAY * 0.25);
  assert.deepEqual(getDueSubscriptionNoticeStages(expiry, 15, now), [
    "REMAINING_25_PERCENT",
  ]);
});

test("catches up percentage reminders and final-day notice when due", () => {
  const now = new Date(expiry.getTime() - DAY * 0.5);
  assert.deepEqual(getDueSubscriptionNoticeStages(expiry, 15, now), [
    "REMAINING_25_PERCENT",
    "REMAINING_10_PERCENT",
    "REMAINING_5_PERCENT",
    "FINAL_PLAN_DAY",
  ]);
});

test("warns before deletion and deletes only after the full 48-hour grace period", () => {
  const deletionAt = getSubscriptionDeletionScheduleAt(expiry);
  const penultimateDay = new Date(deletionAt.getTime() - DAY);
  assert.deepEqual(
    getDueSubscriptionNoticeStages(expiry, 15, penultimateDay),
    ["PENULTIMATE_DELETION_DAY"],
  );
  assert.equal(isSubscriptionEligibleForDeletion(expiry, penultimateDay), false);

  const finalDay = deletionAt;
  assert.ok(finalDay.getTime() >= expiry.getTime() + 2 * DAY);
  assert.deepEqual(
    getDueSubscriptionNoticeStages(expiry, 15, finalDay),
    ["FINAL_DELETION_DAY"],
  );
  assert.equal(isSubscriptionEligibleForDeletion(expiry, finalDay), true);
});
