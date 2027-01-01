/* ------------------------------------------------------------------
   Calendar + stats helpers shared by the dashboard UI
   (pure functions — also exercised by the Node test suite)
   ------------------------------------------------------------------ */

export const MIN_YEAR = 2027;
export const MAX_YEAR = 2100;
export const HABIT_SLOTS = 10;
export const BASE_GOAL_SLOTS = 4;
export const MAX_GOAL_SLOTS = 8;
export const SLEEP_HOURS = [9, 8, 7, 6, 5];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Single-letter weekday labels, indexed by Date#getUTCDay() (0 = Sunday). */
export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const GOAL_PLACEHOLDERS = [
  'e.g. Read 4 books',
  'e.g. Exercise 20 days',
  'e.g. Sleep 7+ hours',
  'e.g. Save 5,000 this month',
  'Add another goal…',
  'Add another goal…',
  'Add another goal…',
  'Add another goal…',
];

export function isValidYearMonth(year, month) {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    year >= MIN_YEAR &&
    year <= MAX_YEAR &&
    month >= 1 &&
    month <= 12
  );
}

/** Number of days in a month. Handles 28/29/30/31 and leap years. */
export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Weekday index (0 Sunday … 6 Saturday) for a calendar date. */
export function getWeekdayIndex(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function monthLabel(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function countHabitDone(habit, days) {
  let done = 0;
  for (let d = 0; d < days; d += 1) {
    if (habit.done?.[d]) done += 1;
  }
  return done;
}

export function isHabitActive(habit) {
  return Boolean(habit.name && habit.name.trim().length > 0) || Boolean(habit.done?.some(Boolean));
}

/**
 * Derive every dashboard statistic from a plan document.
 * Unnamed habit rows without check-ins are ignored; named habits count
 * all days of the month as their target.
 */
export function computeStats(plan) {
  const days = plan.days || getDaysInMonth(plan.year, plan.month);

  const activeHabits = plan.habits.filter(isHabitActive);
  const activeHabitCount = activeHabits.length;
  const possible = activeHabitCount * days;
  let done = 0;
  for (const habit of activeHabits) {
    done += countHabitDone(habit, days);
  }
  const consistency = possible > 0 ? Math.round((done / possible) * 100) : 0;

  const activeGoals = plan.goals.filter((goal) => goal.text && goal.text.trim().length > 0);
  const activeGoalCount = activeGoals.length;
  const goalsDone = activeGoals.filter((goal) => goal.done).length;
  const goalPercent = activeGoalCount > 0 ? Math.round((goalsDone / activeGoalCount) * 100) : 0;

  let nights = 0;
  let sleepTotal = 0;
  for (let d = 0; d < days; d += 1) {
    const value = plan.sleep[d];
    if (Number.isInteger(value) && SLEEP_HOURS.includes(value)) {
      nights += 1;
      sleepTotal += value;
    }
  }
  const avgSleep = nights > 0 ? sleepTotal / nights : null;

  return {
    days,
    activeHabitCount,
    possible,
    done,
    remaining: Math.max(0, possible - done),
    consistency,
    activeGoalCount,
    goalsDone,
    goalPercent,
    nights,
    avgSleep,
    avgSleepLabel: avgSleep === null ? '—' : avgSleep.toFixed(1),
    avgSleepPercent: avgSleep === null ? 0 : Math.round((avgSleep / 9) * 100),
  };
}

/** Pick the month to open first, honouring valid ?year=&month= parameters. */
export function resolveInitialView(search, now = new Date()) {
  const params = new URLSearchParams(search || '');
  const yearParam = Number(params.get('year'));
  const monthParam = Number(params.get('month'));
  if (isValidYearMonth(yearParam, monthParam)) {
    return { year: yearParam, month: monthParam };
  }

  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;
  if (todayYear < MIN_YEAR) return { year: MIN_YEAR, month: 1 };
  if (todayYear > MAX_YEAR) return { year: MAX_YEAR, month: 12 };
  return { year: todayYear, month: todayMonth };
}
