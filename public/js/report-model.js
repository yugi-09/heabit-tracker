/* ------------------------------------------------------------------
   Month progress report — data model & naming
   (pure functions, shared by the canvas PDF, print view and tests)
   ------------------------------------------------------------------ */

import {
  MONTH_NAMES,
  MONTH_SHORT,
  WEEKDAY_NAMES,
  HABIT_SLOTS,
  SLEEP_HOURS,
  getDaysInMonth,
  getWeekdayIndex,
  countHabitDone,
  isHabitActive,
  computeStats,
  monthLabel,
} from './calendar.js';

export function formatGeneratedDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function reportFileName(model) {
  return `heabit-progress-${MONTH_NAMES[model.month - 1].toLowerCase()}-${model.year}.pdf`;
}

export function buildReportModel({
  plan,
  user = null,
  year,
  month,
  days = getDaysInMonth(year, month),
  stats = null,
  generatedAt = new Date(),
} = {}) {
  // Tolerate a missing or partially filled plan: the report simply shows blanks.
  const source = plan && typeof plan === 'object' ? plan : {};
  const rawHabits = Array.isArray(source.habits) ? source.habits : [];
  const habits = Array.from({ length: HABIT_SLOTS }, (_, index) => {
    const habit = rawHabits[index] || {};
    const done = Array.from({ length: days }, (_, day) => Boolean(habit.done?.[day]));
    return {
      name: typeof habit.name === 'string' ? habit.name.trim() : '',
      done,
      count: countHabitDone({ done }, days),
      active: isHabitActive({ name: habit.name, done }),
    };
  });

  const rawSleep = Array.isArray(source.sleep) ? source.sleep : [];
  const sleep = Array.from({ length: days }, (_, day) =>
    SLEEP_HOURS.includes(rawSleep[day]) ? rawSleep[day] : null,
  );
  const sleepCounts = Object.fromEntries(
    SLEEP_HOURS.map((hours) => [hours, sleep.filter((value) => value === hours).length]),
  );

  const rawGoals = Array.isArray(source.goals) ? source.goals : [];
  const goals = rawGoals
    .map((goal) => ({
      text: typeof goal?.text === 'string' ? goal.text.trim() : '',
      done: Boolean(goal?.done),
    }))
    .filter((goal) => goal.text.length > 0);

  // Stats are derived from the same normalised inputs the report draws.
  const resolvedStats =
    stats ||
    computeStats({
      days,
      habits: habits.map((habit) => ({ name: habit.name, done: habit.done })),
      sleep,
      goals,
    });

  const startWeekday = WEEKDAY_NAMES[getWeekdayIndex(year, month, 1)];
  const endWeekday = WEEKDAY_NAMES[getWeekdayIndex(year, month, days)];
  const leap = month === 2 && days === 29 ? ' · Leap year' : '';

  return {
    year,
    month,
    days,
    monthName: MONTH_NAMES[month - 1],
    label: monthLabel(year, month),
    name: (typeof source.name === 'string' ? source.name.trim() : '') || user?.name || '',
    focus: typeof source.focus === 'string' ? source.focus.trim() : '',
    notes: typeof source.notes === 'string' ? source.notes : '',
    habits,
    activeHabitCount: habits.filter((habit) => habit.active).length,
    sleep,
    sleepCounts,
    goals,
    goalsDone: goals.filter((goal) => goal.done).length,
    stats: resolvedStats,
    generatedAt,
    generatedLabel: formatGeneratedDate(generatedAt),
    meta: `${days} days${leap} · Starts ${startWeekday} · Ends ${endWeekday}`,
  };
}
