/**
 * Calendar helpers and validation for monthly planner documents.
 * A plan is stored as one validated JSON document per user / year / month.
 */

export const MIN_YEAR = 2027;
export const MAX_YEAR = 2100;
export const HABIT_SLOTS = 10;
export const BASE_GOAL_SLOTS = 4;
export const MAX_GOAL_SLOTS = 8;
export const SLEEP_HOURS = [9, 8, 7, 6, 5];

export const PLAN_LIMITS = {
  name: 80,
  focus: 60,
  habitName: 80,
  notes: 5000,
  goalText: 160,
};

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
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthLabel(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function blankHabits(days) {
  return Array.from({ length: HABIT_SLOTS }, () => ({
    name: '',
    done: Array(days).fill(false),
  }));
}

export function blankSleep(days) {
  return Array(days).fill(null);
}

export function blankGoals() {
  return Array.from({ length: BASE_GOAL_SLOTS }, () => ({ text: '', done: false }));
}

export function blankPlanData(days = 31, userName = '') {
  return {
    name: '',
    focus: '',
    habits: blankHabits(days),
    sleep: blankSleep(days),
    notes: '',
    goals: blankGoals(),
  };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validate and canonicalise a plan payload for a month with `days` days.
 * Returns { ok: true, value } or { ok: false, fields, error }.
 */
export function validatePlanPayload(payload, days) {
  if (!isPlainObject(payload)) {
    return { ok: false, fields: {}, error: 'Plan data must be an object.' };
  }

  const fields = {};
  const value = {};

  // Name
  if (typeof payload.name !== 'string') {
    fields.name = 'Name must be text.';
  } else if (payload.name.trim().length > PLAN_LIMITS.name) {
    fields.name = `Name must be ${PLAN_LIMITS.name} characters or fewer.`;
  } else {
    value.name = payload.name.trim();
  }

  // Focus word
  if (payload.focus === undefined) {
    value.focus = '';
  } else if (typeof payload.focus !== 'string') {
    fields.focus = 'Focus word must be text.';
  } else if (payload.focus.trim().length > PLAN_LIMITS.focus) {
    fields.focus = `Focus word must be ${PLAN_LIMITS.focus} characters or fewer.`;
  } else {
    value.focus = payload.focus.trim();
  }

  // Habits (always 10 slots)
  if (!Array.isArray(payload.habits)) {
    fields.habits = 'Habits must be a list.';
  } else if (payload.habits.length > HABIT_SLOTS) {
    fields.habits = `You can track up to ${HABIT_SLOTS} habits in a month.`;
  } else {
    const habits = [];
    for (let i = 0; i < HABIT_SLOTS; i += 1) {
      const raw = payload.habits[i];
      if (raw === undefined) {
        habits.push({ name: '', done: Array(days).fill(false) });
        continue;
      }
      if (!isPlainObject(raw)) {
        fields[`habits.${i}`] = `Habit ${i + 1} is not valid.`;
        habits.push({ name: '', done: Array(days).fill(false) });
        continue;
      }

      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      if (raw.name !== undefined && typeof raw.name !== 'string') {
        fields[`habits.${i}.name`] = `Habit ${i + 1} name must be text.`;
      } else if (name.length > PLAN_LIMITS.habitName) {
        fields[`habits.${i}.name`] = `Habit names must be ${PLAN_LIMITS.habitName} characters or fewer.`;
      }

      const done = Array(days).fill(false);
      if (raw.done !== undefined) {
        if (!Array.isArray(raw.done) || raw.done.some((entry) => typeof entry !== 'boolean')) {
          fields[`habits.${i}.done`] = `Habit ${i + 1} check-ins are not valid.`;
        } else {
          const limit = Math.min(days, raw.done.length);
          for (let d = 0; d < limit; d += 1) done[d] = raw.done[d];
        }
      }
      habits.push({ name, done });
    }
    value.habits = habits;
  }

  // Sleep (one value per day: null or 5..9)
  if (!Array.isArray(payload.sleep)) {
    fields.sleep = 'Sleep entries must be a list.';
  } else if (payload.sleep.length > days) {
    fields.sleep = `This month only has ${days} days.`;
  } else {
    const sleep = Array(days).fill(null);
    let sleepValid = true;
    for (let d = 0; d < days; d += 1) {
      const entry = payload.sleep[d];
      if (entry === undefined || entry === null) continue;
      if (!Number.isInteger(entry) || !SLEEP_HOURS.includes(entry)) {
        fields.sleep = 'Sleep entries must be 5, 6, 7, 8, 9 or empty.';
        sleepValid = false;
        break;
      }
      sleep[d] = entry;
    }
    if (sleepValid) value.sleep = sleep;
  }

  // Notes
  if (payload.notes === undefined) {
    value.notes = '';
  } else if (typeof payload.notes !== 'string') {
    fields.notes = 'Notes must be text.';
  } else if (payload.notes.length > PLAN_LIMITS.notes) {
    fields.notes = `Notes must be ${PLAN_LIMITS.notes.toLocaleString('en-US')} characters or fewer.`;
  } else {
    value.notes = payload.notes;
  }

  // Goals (4 base rows, expandable to 8)
  if (!Array.isArray(payload.goals)) {
    fields.goals = 'Goals must be a list.';
  } else if (payload.goals.length > MAX_GOAL_SLOTS) {
    fields.goals = `You can add up to ${MAX_GOAL_SLOTS} monthly goals.`;
  } else {
    const goals = [];
    const targetLength = Math.max(BASE_GOAL_SLOTS, payload.goals.length);
    for (let i = 0; i < targetLength; i += 1) {
      const raw = payload.goals[i];
      if (raw === undefined) {
        goals.push({ text: '', done: false });
        continue;
      }
      if (!isPlainObject(raw)) {
        fields[`goals.${i}`] = `Goal ${i + 1} is not valid.`;
        goals.push({ text: '', done: false });
        continue;
      }

      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      if (raw.text !== undefined && typeof raw.text !== 'string') {
        fields[`goals.${i}.text`] = `Goal ${i + 1} must be text.`;
      } else if (text.length > PLAN_LIMITS.goalText) {
        fields[`goals.${i}.text`] = `Goals must be ${PLAN_LIMITS.goalText} characters or fewer.`;
      }

      let done = false;
      if (raw.done !== undefined) {
        if (typeof raw.done !== 'boolean') {
          fields[`goals.${i}.done`] = `Goal ${i + 1} status is not valid.`;
        } else {
          done = raw.done;
        }
      }
      goals.push({ text, done });
    }
    value.goals = goals;
  }

  const errors = Object.values(fields);
  if (errors.length > 0) {
    return {
      ok: false,
      fields,
      error: errors[0] || 'Please check your plan details.',
    };
  }

  return { ok: true, value };
}

/**
 * Build the API response for a month, merging saved data with canonical defaults.
 */
export function buildPlanResponse(user, year, month, stored) {
  const days = daysInMonth(year, month);
  const fallback = {
    name: user.name || '',
    focus: '',
    habits: blankHabits(days),
    sleep: blankSleep(days),
    notes: '',
    goals: blankGoals(),
  };

  if (!stored) {
    return {
      year,
      month,
      days,
      label: monthLabel(year, month),
      ...fallback,
      updatedAt: null,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(stored.data);
  } catch {
    parsed = null;
  }

  const checked = validatePlanPayload(parsed, days);
  if (!checked.ok) {
    return {
      year,
      month,
      days,
      label: monthLabel(year, month),
      ...fallback,
      updatedAt: stored.updatedAt || null,
    };
  }

  return {
    year,
    month,
    days,
    label: monthLabel(year, month),
    ...checked.value,
    name: checked.value.name || fallback.name,
    updatedAt: stored.updatedAt || null,
  };
}
