import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MIN_YEAR,
  MAX_YEAR,
  HABIT_SLOTS,
  BASE_GOAL_SLOTS,
  MAX_GOAL_SLOTS,
  PLAN_LIMITS,
  daysInMonth,
  isValidYearMonth,
  monthLabel,
  blankHabits,
  blankSleep,
  blankGoals,
  blankPlanData,
  validatePlanPayload,
  buildPlanResponse,
} from '../src/plans.js';

import {
  computeStats,
  resolveInitialView,
  getDaysInMonth,
  getWeekdayIndex,
  isLeapYear,
  countHabitDone,
} from '../public/js/calendar.js';

const USER = { id: 7, name: 'Yugandhar P', email: 'yugandhar@example.com' };

function validPayload(days = 31) {
  return {
    name: '  Yugandhar P  ',
    focus: '  Consistency  ',
    habits: [
      { name: '  Drink 2L water  ', done: Array.from({ length: days }, (_, i) => i < 5) },
      { name: 'Read 20 pages', done: Array.from({ length: days }, (_, i) => i % 2 === 0) },
    ],
    sleep: Array.from({ length: days }, (_, i) => (i < 3 ? 8 : i === 3 ? 5 : null)),
    notes: 'Line one\nLine two',
    goals: [
      { text: '  Read 4 books  ', done: true },
      { text: 'Exercise 20 days', done: false },
    ],
  };
}

/* Calendar ---------------------------------------------------------- */

test('daysInMonth covers 28, 29, 30 and 31 day months', () => {
  assert.equal(daysInMonth(2027, 1), 31);
  assert.equal(daysInMonth(2027, 2), 28);
  assert.equal(daysInMonth(2027, 4), 30);
  assert.equal(daysInMonth(2027, 12), 31);
  assert.equal(getDaysInMonth(2027, 9), 30);
});

test('leap years are handled through the supported range', () => {
  assert.equal(daysInMonth(2028, 2), 29, '2028 is a leap year');
  assert.equal(daysInMonth(2029, 2), 28, '2029 is not a leap year');
  assert.equal(daysInMonth(2032, 2), 29);
  assert.equal(daysInMonth(2096, 2), 29);
  assert.equal(daysInMonth(2100, 2), 28, '2100 is divisible by 100 but not 400');
  assert.equal(isLeapYear(2028), true);
  assert.equal(isLeapYear(2029), false);
  assert.equal(isLeapYear(2100), false);
  assert.equal(getDaysInMonth(2100, 2), daysInMonth(2100, 2));
});

test('weekday index uses calendar dates', () => {
  // 1 January 2027 is a Friday (5).
  assert.equal(getWeekdayIndex(2027, 1, 1), 5);
  // 29 February 2028 is a Tuesday (2).
  assert.equal(getWeekdayIndex(2028, 2, 29), 2);
});

test('isValidYearMonth accepts 2027-01 through 2100-12 only', () => {
  assert.equal(MIN_YEAR, 2027);
  assert.equal(MAX_YEAR, 2100);
  assert.equal(isValidYearMonth(2027, 1), true);
  assert.equal(isValidYearMonth(2100, 12), true);
  assert.equal(isValidYearMonth(2026, 12), false);
  assert.equal(isValidYearMonth(2101, 1), false);
  assert.equal(isValidYearMonth(2027, 0), false);
  assert.equal(isValidYearMonth(2027, 13), false);
  assert.equal(isValidYearMonth(2027.5, 2), false);
  assert.equal(isValidYearMonth('2027', 2), false);
  assert.equal(isValidYearMonth(2027, '2'), false);
});

test('monthLabel formats readable labels', () => {
  assert.equal(monthLabel(2027, 1), 'January 2027');
  assert.equal(monthLabel(2100, 12), 'December 2100');
});

/* Defaults ---------------------------------------------------------- */

test('blank helpers build canonical structures', () => {
  assert.equal(blankHabits(28).length, HABIT_SLOTS);
  assert.equal(blankHabits(28)[0].done.length, 28);
  assert.deepEqual(blankSleep(29), Array(29).fill(null));
  assert.equal(blankGoals().length, BASE_GOAL_SLOTS);

  const blank = blankPlanData(30, 'Yugandhar');
  assert.equal(blank.habits.length, HABIT_SLOTS);
  assert.equal(blank.habits[0].done.length, 30);
  assert.equal(blank.sleep.length, 30);
  assert.equal(blank.goals.length, BASE_GOAL_SLOTS);
});

/* Validation -------------------------------------------------------- */

test('validatePlanPayload canonicalises a valid payload', () => {
  const result = validatePlanPayload(validPayload(31), 31);
  assert.equal(result.ok, true);
  assert.equal(result.value.name, 'Yugandhar P');
  assert.equal(result.value.focus, 'Consistency');
  assert.equal(result.value.habits.length, HABIT_SLOTS);
  assert.equal(result.value.habits[0].name, 'Drink 2L water');
  assert.equal(result.value.habits[1].done[1], false);
  assert.equal(result.value.habits[1].done[2], true);
  assert.equal(result.value.habits[2].name, '');
  assert.equal(result.value.habits[2].done.length, 31);
  assert.equal(result.value.sleep.length, 31);
  assert.equal(result.value.sleep[0], 8);
  assert.equal(result.value.sleep[3], 5);
  assert.equal(result.value.sleep[4], null);
  assert.equal(result.value.goals.length, BASE_GOAL_SLOTS);
  assert.equal(result.value.goals[0].text, 'Read 4 books');
  assert.equal(result.value.goals[0].done, true);
  assert.equal(result.value.goals[2].text, '');
  assert.equal(result.value.notes, 'Line one\nLine two');
});

test('validatePlanPayload pads habits, sleep and goals up to canonical sizes', () => {
  const days = 29;
  const result = validatePlanPayload(
    {
      name: 'Feb plan',
      habits: [{ name: 'Walk', done: [true, true] }],
      sleep: [7],
      goals: [{ text: 'One goal', done: true }],
    },
    days,
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.focus, '');
  assert.equal(result.value.notes, '');
  assert.equal(result.value.habits.length, HABIT_SLOTS);
  assert.deepEqual(result.value.habits[0].done.slice(0, 3), [true, true, false]);
  assert.equal(result.value.habits[0].done.length, days);
  assert.equal(result.value.sleep.length, days);
  assert.equal(result.value.sleep[0], 7);
  assert.equal(result.value.sleep[1], null);
  assert.equal(result.value.goals.length, BASE_GOAL_SLOTS);
  assert.deepEqual(result.value.goals[0], { text: 'One goal', done: true });
  assert.deepEqual(result.value.goals[3], { text: '', done: false });
});

test('validatePlanPayload keeps extra goals up to the 8 goal limit', () => {
  const goals = Array.from({ length: MAX_GOAL_SLOTS }, (_, i) => ({
    text: `Goal ${i + 1}`,
    done: i % 2 === 0,
  }));
  const payload = { ...validPayload(31), goals };
  const result = validatePlanPayload(payload, 31);
  assert.equal(result.ok, true);
  assert.equal(result.value.goals.length, MAX_GOAL_SLOTS);
  assert.equal(result.value.goals[7].text, 'Goal 8');

  const tooMany = validatePlanPayload(
    { ...payload, goals: [...goals, { text: 'Goal 9', done: false }] },
    31,
  );
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.fields.goals, /up to 8/);
});

test('validatePlanPayload rejects non-object payloads and missing collections', () => {
  assert.equal(validatePlanPayload(null, 31).ok, false);
  assert.equal(validatePlanPayload([], 31).ok, false);
  assert.equal(validatePlanPayload('plan', 31).ok, false);

  const result = validatePlanPayload({ name: 42, focus: 9, notes: [] }, 31);
  assert.equal(result.ok, false);
  for (const key of ['name', 'focus', 'habits', 'sleep', 'notes', 'goals']) {
    assert.ok(result.fields[key], `expected a field error for ${key}`);
  }
});

test('validatePlanPayload enforces limits on text fields', () => {
  const longName = validatePlanPayload(
    { ...validPayload(31), name: 'x'.repeat(PLAN_LIMITS.name + 1) },
    31,
  );
  assert.equal(longName.ok, false);
  assert.match(longName.fields.name, /80/);

  const longFocus = validatePlanPayload(
    { ...validPayload(31), focus: 'f'.repeat(PLAN_LIMITS.focus + 1) },
    31,
  );
  assert.equal(longFocus.ok, false);
  assert.match(longFocus.fields.focus, /60/);

  const longHabit = validPayload(31);
  longHabit.habits[0].name = 'h'.repeat(PLAN_LIMITS.habitName + 1);
  const habitResult = validatePlanPayload(longHabit, 31);
  assert.equal(habitResult.ok, false);
  assert.match(habitResult.fields['habits.0.name'], /80/);

  const longNotes = validatePlanPayload(
    { ...validPayload(31), notes: 'n'.repeat(PLAN_LIMITS.notes + 1) },
    31,
  );
  assert.equal(longNotes.ok, false);
  assert.match(longNotes.fields.notes, /5,000/);

  const longGoal = validPayload(31);
  longGoal.goals[0].text = 'g'.repeat(PLAN_LIMITS.goalText + 1);
  const goalResult = validatePlanPayload(longGoal, 31);
  assert.equal(goalResult.ok, false);
  assert.match(goalResult.fields['goals.0.text'], /160/);

  // At the limit is allowed.
  const atLimit = validatePlanPayload(
    {
      ...validPayload(31),
      name: 'x'.repeat(PLAN_LIMITS.name),
      focus: 'f'.repeat(PLAN_LIMITS.focus),
      notes: 'n'.repeat(PLAN_LIMITS.notes),
    },
    31,
  );
  assert.equal(atLimit.ok, true);
});

test('validatePlanPayload enforces habit, sleep and goal shapes', () => {
  const tooManyHabits = validPayload(31);
  tooManyHabits.habits = Array.from({ length: HABIT_SLOTS + 1 }, () => ({
    name: '',
    done: [],
  }));
  const habitsResult = validatePlanPayload(tooManyHabits, 31);
  assert.equal(habitsResult.ok, false);
  assert.match(habitsResult.fields.habits, /10 habits/);

  const badHabit = validPayload(31);
  badHabit.habits[1] = { name: 12, done: [true, 'yes'] };
  const badHabitResult = validatePlanPayload(badHabit, 31);
  assert.equal(badHabitResult.ok, false);
  assert.ok(badHabitResult.fields['habits.1.name']);
  assert.ok(badHabitResult.fields['habits.1.done']);

  const badSleepValue = validPayload(31);
  badSleepValue.sleep[4] = 4;
  const sleepValueResult = validatePlanPayload(badSleepValue, 31);
  assert.equal(sleepValueResult.ok, false);
  assert.match(sleepValueResult.fields.sleep, /5, 6, 7, 8, 9/);

  const fractionalSleep = validPayload(31);
  fractionalSleep.sleep[0] = 7.5;
  assert.equal(validatePlanPayload(fractionalSleep, 31).ok, false);

  const sleepTooLong = validPayload(29);
  const febResult = validatePlanPayload(sleepTooLong, 28);
  assert.equal(febResult.ok, false);
  assert.match(febResult.fields.sleep, /28 days/);

  const badGoal = validPayload(31);
  badGoal.goals[0] = { text: 5, done: 'yes' };
  const badGoalResult = validatePlanPayload(badGoal, 31);
  assert.equal(badGoalResult.ok, false);
  assert.ok(badGoalResult.fields['goals.0.text']);
  assert.ok(badGoalResult.fields['goals.0.done']);
});

test('validatePlanPayload truncates habit check-ins that exceed the month length', () => {
  const payload = validPayload(28);
  payload.habits[0].done = Array.from({ length: 31 }, (_, i) => i % 2 === 0);
  const result = validatePlanPayload(payload, 28);
  assert.equal(result.ok, true);
  assert.equal(result.value.habits[0].done.length, 28);
  assert.equal(result.value.habits[0].done[27], false);
  assert.equal(result.value.habits[1].done.length, 28);
});

test('February plans honour 28 and 29 day lengths', () => {
  const leapPayload = {
    name: 'Leap February',
    habits: [{ name: 'Leap habit', done: Array(29).fill(true) }],
    sleep: Array(29).fill(7),
    goals: [],
  };
  const leapResult = validatePlanPayload(leapPayload, 29);
  assert.equal(leapResult.ok, true);
  assert.equal(leapResult.value.habits[0].done.length, 29);
  assert.equal(leapResult.value.sleep.length, 29);

  const nonLeapPayload = {
    name: 'Short February',
    habits: [{ name: 'Short habit', done: Array(28).fill(true) }],
    sleep: Array(28).fill(7),
    goals: [],
  };
  const nonLeapResult = validatePlanPayload(nonLeapPayload, 28);
  assert.equal(nonLeapResult.ok, true);
  assert.equal(nonLeapResult.value.habits[0].done.length, 28);
  assert.equal(nonLeapResult.value.sleep.length, 28);

  // Too many sleep entries for a 28-day month is rejected.
  const tooLong = validatePlanPayload({ ...nonLeapPayload, sleep: Array(29).fill(7) }, 28);
  assert.equal(tooLong.ok, false);
});

/* Responses --------------------------------------------------------- */

test('buildPlanResponse returns defaults for an unsaved month', () => {
  const response = buildPlanResponse(USER, 2028, 2, null);
  assert.equal(response.year, 2028);
  assert.equal(response.month, 2);
  assert.equal(response.days, 29);
  assert.equal(response.label, 'February 2028');
  assert.equal(response.name, 'Yugandhar P');
  assert.equal(response.focus, '');
  assert.equal(response.habits.length, HABIT_SLOTS);
  assert.equal(response.habits[0].done.length, 29);
  assert.equal(response.sleep.length, 29);
  assert.equal(response.goals.length, BASE_GOAL_SLOTS);
  assert.equal(response.notes, '');
  assert.equal(response.updatedAt, null);
});

test('buildPlanResponse merges stored data and falls back when empty or corrupt', () => {
  const checked = validatePlanPayload(validPayload(28), 28);
  assert.equal(checked.ok, true);
  const stored = {
    data: JSON.stringify({ ...checked.value, name: '' }),
    updatedAt: '2027-01-04T10:00:00.000Z',
  };
  const response = buildPlanResponse(USER, 2027, 2, stored);
  assert.equal(response.days, 28);
  assert.equal(response.name, 'Yugandhar P', 'empty saved name falls back to account name');
  assert.equal(response.habits[0].name, 'Drink 2L water');
  assert.equal(response.updatedAt, '2027-01-04T10:00:00.000Z');

  const corrupt = buildPlanResponse(USER, 2027, 2, {
    data: '{not json',
    updatedAt: '2027-01-04T10:00:00.000Z',
  });
  assert.equal(corrupt.name, 'Yugandhar P');
  assert.equal(corrupt.habits[0].done.length, 28);
  assert.equal(corrupt.updatedAt, '2027-01-04T10:00:00.000Z');
});

/* Shared dashboard stats helpers ------------------------------------ */

test('computeStats derives consistency, goals and sleep averages', () => {
  const days = 8;
  const plan = {
    year: 2027,
    month: 1,
    days,
    habits: [
      { name: 'Water', done: [true, true, true, true, false, false, false, false] },
      { name: 'Read', done: [true, true, false, false, false, false, false, false] },
      { name: '', done: Array(days).fill(false) },
      { name: '', done: [true, false, false, false, false, false, false, false] },
      ...Array.from({ length: 6 }, () => ({ name: '', done: Array(days).fill(false) })),
    ],
    sleep: [8, 7, 6, 5, null, null, 9, 9],
    goals: [
      { text: 'Goal A', done: true },
      { text: 'Goal B', done: false },
      { text: '', done: true },
      { text: '', done: false },
    ],
  };

  const stats = computeStats(plan);
  // Three active habits: 4 + 2 + 1 = 7 check-ins out of 3 * 8 = 24.
  assert.equal(stats.activeHabitCount, 3);
  assert.equal(stats.possible, 24);
  assert.equal(stats.done, 7);
  assert.equal(stats.remaining, 17);
  assert.equal(stats.consistency, 29);
  assert.equal(stats.activeGoalCount, 2);
  assert.equal(stats.goalsDone, 1);
  assert.equal(stats.goalPercent, 50);
  assert.equal(stats.nights, 6);
  assert.equal(stats.avgSleep.toFixed(1), '7.3');
  assert.equal(stats.avgSleepLabel, '7.3');
  assert.equal(countHabitDone(plan.habits[0], days), 4);
});

test('computeStats handles a completely blank month', () => {
  const stats = computeStats({
    year: 2027,
    month: 2,
    days: 28,
    habits: blankHabits(28),
    sleep: blankSleep(28),
    goals: blankGoals(),
  });
  assert.equal(stats.consistency, 0);
  assert.equal(stats.activeHabitCount, 0);
  assert.equal(stats.goalsDone, 0);
  assert.equal(stats.avgSleep, null);
  assert.equal(stats.avgSleepLabel, '—');
  assert.equal(stats.nights, 0);
});

test('resolveInitialView honours valid query parameters and clamps today', () => {
  assert.deepEqual(resolveInitialView('?year=2030&month=7', new Date(2027, 0, 1)), {
    year: 2030,
    month: 7,
  });
  assert.deepEqual(resolveInitialView('?year=2027&month=13', new Date(2027, 0, 1)), {
    year: 2027,
    month: 1,
  });
  assert.deepEqual(resolveInitialView('', new Date(2042, 10, 15)), {
    year: 2042,
    month: 11,
  });
  assert.deepEqual(resolveInitialView('', new Date(1999, 4, 1)), { year: 2027, month: 1 });
  assert.deepEqual(resolveInitialView('', new Date(2101, 4, 1)), { year: 2100, month: 12 });
});
