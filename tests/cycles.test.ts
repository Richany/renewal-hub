import assert from "node:assert/strict";
import test from "node:test";
import {
  addCycle,
  addDays,
  daysBetween,
  firstDayOfMonth,
  getUrgency,
  lastDayOfMonth,
  normalizedMonthlyAmount,
  reminderTriggerDate,
  todayInShanghai,
} from "../lib/cycles.ts";

test("addDays and daysBetween compute exact UTC calendar offsets", () => {
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(daysBetween("2026-03-01", "2026-03-10"), 9);
  assert.equal(daysBetween("2026-03-10", "2026-03-01"), -9);
});

test("firstDayOfMonth and lastDayOfMonth handle leap and non-leap February", () => {
  assert.equal(firstDayOfMonth("2026-02-15"), "2026-02-01");
  assert.equal(lastDayOfMonth("2026-02-15"), "2026-02-28");
  assert.equal(lastDayOfMonth("2024-02-15"), "2024-02-29");
});

test("addCycle clamps month/year anchor days cleanly", () => {
  assert.equal(addCycle("2026-01-31", "month", 1, 31), "2026-02-28");
  assert.equal(addCycle("2026-02-28", "month", 1, 31), "2026-03-31");
  assert.equal(addCycle("2026-01-15", "month", 6, 15), "2026-07-15");
  assert.equal(addCycle("2024-02-29", "year", 1, 29), "2025-02-28");
  assert.equal(addCycle("2026-05-01", "week", 2), "2026-05-15");
  assert.equal(addCycle("2026-05-01", "day", 30), "2026-05-31");
  assert.equal(addCycle("2026-05-01", "none", 1), "2026-05-01");
});

test("getUrgency respects overdue, today, soon, normal and snoozed states", () => {
  const today = todayInShanghai();
  assert.equal(getUrgency(addDays(today, -1), [3, 1]).status, "overdue");
  assert.equal(getUrgency(today, [3, 1]).status, "today");
  assert.equal(getUrgency(addDays(today, 2), [3, 1]).status, "soon");
  assert.equal(getUrgency(addDays(today, 10), [3, 1]).status, "normal");
  assert.equal(getUrgency(addDays(today, -2), [3, 1], addDays(today, 1)).status, "snoozed");
});

test("reminderTriggerDate and normalizedMonthlyAmount calculate expected values", () => {
  assert.equal(reminderTriggerDate("2026-08-10", 3), "2026-08-07");
  assert.equal(reminderTriggerDate("2026-08-10", 0), "2026-08-10");
  assert.equal(Number(normalizedMonthlyAmount(120, "year", 1).toFixed(2)), 10);
  assert.equal(Number(normalizedMonthlyAmount(60, "month", 6).toFixed(2)), 10);
  assert.equal(normalizedMonthlyAmount(100, "none", 1), 0);
});
