/* ------------------------------------------------------------------
   Dashboard — monthly planner with auto-save
   ------------------------------------------------------------------ */
import { getSupabase } from './supabase-client.js';

import {
  MIN_YEAR,
  MAX_YEAR,
  HABIT_SLOTS,
  BASE_GOAL_SLOTS,
  MAX_GOAL_SLOTS,
  SLEEP_HOURS,
  MONTH_NAMES,
  MONTH_SHORT,
  WEEKDAY_NAMES,
  WEEKDAY_LETTERS,
  GOAL_PLACEHOLDERS,
  isValidYearMonth,
  getDaysInMonth,
  getWeekdayIndex,
  monthLabel,
  countHabitDone,
  computeStats,
  resolveInitialView,
} from './calendar.js';
import { createExporter } from './export.js';

const byId = (id) => document.getElementById(id);

const els = {
  boot: byId('boot'),
  bootTitle: byId('bootTitle'),
  bootSub: byId('bootSub'),
  bootSpinner: byId('bootSpinner'),
  bootRetry: byId('bootRetry'),

  topbar: byId('topbar'),
  savePill: byId('savePill'),
  saveLabel: byId('saveLabel'),
  printBtn: byId('printBtn'),
  userAvatar: byId('userAvatar'),
  userName: byId('userName'),
  userEmail: byId('userEmail'),
  changePasswordBtn: byId('changePasswordBtn'),
  changePasswordDialog: byId('changePasswordDialog'),
  changePasswordForm: byId('changePasswordForm'),
  changePasswordCloseBtn: byId('changePasswordCloseBtn'),
  changePasswordCancelBtn: byId('changePasswordCancelBtn'),
  changePasswordNotice: byId('changePasswordNotice'),
  changePasswordNew: byId('changePasswordNew'),
  changePasswordNewField: byId('changePasswordNewField'),
  changePasswordNewError: byId('changePasswordNewError'),
  changePasswordConfirm: byId('changePasswordConfirm'),
  changePasswordConfirmField: byId('changePasswordConfirmField'),
  changePasswordConfirmError: byId('changePasswordConfirmError'),
  changePasswordSubmitBtn: byId('changePasswordSubmitBtn'),
  changePasswordSubmitLabel: document.querySelector('.change-password-submit-label'),
  logoutBtn: byId('logoutBtn'),

  app: byId('app'),
  dash: byId('mainContent'),
  monthTitle: byId('monthTitle'),
  yearSelect: byId('yearSelect'),
  monthMeta: byId('monthMeta'),
  prevMonthBtn: byId('prevMonthBtn'),
  todayBtn: byId('todayBtn'),
  nextMonthBtn: byId('nextMonthBtn'),
  monthStrip: byId('monthStrip'),

  metaMonth: byId('metaMonth'),
  planName: byId('planName'),
  planFocus: byId('planFocus'),

  consistencyRing: byId('consistencyRing'),
  consistencyPercent: byId('consistencyPercent'),
  checkinsFraction: byId('checkinsFraction'),
  consistencyNote: byId('consistencyNote'),
  habitsValue: byId('habitsValue'),
  habitsNote: byId('habitsNote'),
  goalsValue: byId('goalsValue'),
  goalsTotal: byId('goalsTotal'),
  goalsBar: byId('goalsBar'),
  goalsNote: byId('goalsNote'),
  sleepValue: byId('sleepValue'),
  sleepUnit: byId('sleepUnit'),
  sleepBar: byId('sleepBar'),
  sleepNote: byId('sleepNote'),
  sleepAvgPill: byId('sleepAvgPill'),

  habitsScroll: byId('habitsScroll'),
  habitsTable: byId('habitsTable'),
  sleepScroll: byId('sleepScroll'),
  sleepTable: byId('sleepTable'),

  notesInput: byId('notesInput'),
  notesCount: byId('notesCount'),

  goalsList: byId('goalsList'),
  goalsPill: byId('goalsPill'),
  addGoalBtn: byId('addGoalBtn'),
  goalLimitLabel: byId('goalLimitLabel'),

  toastRegion: byId('toastRegion'),

  exportDialog: byId('exportDialog'),
  exportPreview: byId('exportPreview'),
  exportPreviewImg: byId('exportPreviewImg'),
  exportTitle: byId('exportTitle'),
  exportSub: byId('exportSub'),
  exportFileName: byId('exportFileName'),
  exportPages: byId('exportPages'),
  exportStatus: byId('exportStatus'),
  exportCloseBtn: byId('exportCloseBtn'),
  exportDownloadBtn: byId('exportDownloadBtn'),
  exportPrintBtn: byId('exportPrintBtn'),
  printReportImg: byId('printReportImg'),
};

const REMOVE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></svg>';

const SAVE_COPY = {
  saved: 'Saved',
  pending: 'Unsaved changes',
  saving: 'Saving…',
  error: 'Save failed · Retry',
};

const state = {
  user: null,
  view: null,
  plan: null,
  days: 31,
  today: { year: 0, month: 0, day: 0 },
  dirty: false,
  saveStatus: 'saved',
  saveTimer: null,
  saveInFlight: null,
  navBusy: false,
  booted: false,
  initializing: false,
};

let redirecting = false;

/* Small utilities --------------------------------------------------- */

function getToday() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function initialsOf(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function isCurrentView(year, month) {
  return Boolean(state.view && state.view.year === year && state.view.month === month);
}

function redirectToLogin(reason) {
  if (redirecting) return;
  redirecting = true;
  window.location.assign(reason === 'expired' ? '/?expired=1' : '/');
}

async function api(path, { method = 'GET', body } = {}) {
  const supabase = await getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error = new Error('We could not reach the server. Check your connection and try again.');
    error.network = true;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data: data || {} };
}

function showToast(message, type = 'info') {
  if (!els.toastRegion) return;
  const previous = els.toastRegion.lastElementChild;
  if (previous && previous.dataset.type === type && previous.textContent === message) return;
  while (els.toastRegion.children.length >= 2) els.toastRegion.firstElementChild.remove();
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.type = type;
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function clearChangePasswordErrors() {
  els.changePasswordNewField.classList.remove('has-error');
  els.changePasswordConfirmField.classList.remove('has-error');
  els.changePasswordNewError.hidden = true;
  els.changePasswordConfirmError.hidden = true;
  els.changePasswordNewError.textContent = '';
  els.changePasswordConfirmError.textContent = '';
  els.changePasswordNew.removeAttribute('aria-invalid');
  els.changePasswordConfirm.removeAttribute('aria-invalid');
}

function setChangePasswordError(input, field, errorElement, message) {
  field.classList.add('has-error');
  errorElement.textContent = message;
  errorElement.hidden = false;
  input.setAttribute('aria-invalid', 'true');
}

function openChangePasswordDialog() {
  clearChangePasswordErrors();
  els.changePasswordNotice.hidden = true;
  els.changePasswordNotice.textContent = '';
  els.changePasswordNew.value = '';
  els.changePasswordConfirm.value = '';
  els.changePasswordDialog.showModal();
  window.requestAnimationFrame(() => els.changePasswordNew.focus());
}

function closeChangePasswordDialog() {
  els.changePasswordDialog.close();
}

els.changePasswordBtn.addEventListener('click', openChangePasswordDialog);
els.changePasswordCloseBtn.addEventListener('click', closeChangePasswordDialog);
els.changePasswordCancelBtn.addEventListener('click', closeChangePasswordDialog);

els.changePasswordDialog.addEventListener('click', (event) => {
  if (event.target === els.changePasswordDialog) closeChangePasswordDialog();
});

els.changePasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.changePasswordSubmitBtn.disabled) return;

  clearChangePasswordErrors();
  const password = els.changePasswordNew.value;
  const confirm = els.changePasswordConfirm.value;
  let firstInvalid = null;
  const markInvalid = (input, field, errorElement, message) => {
    setChangePasswordError(input, field, errorElement, message);
    if (!firstInvalid) firstInvalid = input;
  };

  if (password.length < 8) {
    markInvalid(
      els.changePasswordNew,
      els.changePasswordNewField,
      els.changePasswordNewError,
      'Password must be at least 8 characters.',
    );
  } else if (password.length > 128) {
    markInvalid(
      els.changePasswordNew,
      els.changePasswordNewField,
      els.changePasswordNewError,
      'Password must be 128 characters or fewer.',
    );
  }
  if (!confirm) {
    markInvalid(
      els.changePasswordConfirm,
      els.changePasswordConfirmField,
      els.changePasswordConfirmError,
      'Please re-enter your new password.',
    );
  } else if (confirm !== password) {
    markInvalid(
      els.changePasswordConfirm,
      els.changePasswordConfirmField,
      els.changePasswordConfirmError,
      'Passwords do not match.',
    );
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  els.changePasswordSubmitBtn.disabled = true;
  els.changePasswordSubmitLabel.textContent = 'Updating…';
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    closeChangePasswordDialog();
    showToast('Password updated successfully.', 'success');
  } catch (error) {
    els.changePasswordNotice.hidden = false;
    els.changePasswordNotice.textContent =
      error?.message || 'We could not update your password. Please try again.';
  } finally {
    els.changePasswordSubmitBtn.disabled = false;
    els.changePasswordSubmitLabel.textContent = 'Update password';
  }
});

const exporter = createExporter({
  dialog: els.exportDialog,
  previewImg: els.exportPreviewImg,
  previewFrame: els.exportPreview,
  titleEl: els.exportTitle,
  subEl: els.exportSub,
  fileNameEl: els.exportFileName,
  pagesEl: els.exportPages,
  statusEl: els.exportStatus,
  closeBtn: els.exportCloseBtn,
  downloadBtn: els.exportDownloadBtn,
  printBtn: els.exportPrintBtn,
  printImg: els.printReportImg,
  getSnapshot: () =>
    state.plan && state.view
      ? { plan: state.plan, user: state.user, view: state.view }
      : null,
  notify: showToast,
});

/* Boot state -------------------------------------------------------- */

function setBootLoading() {
  els.boot.hidden = false;
  els.boot.dataset.state = 'loading';
  els.bootTitle.textContent = 'Opening your planner…';
  els.bootSub.textContent = 'Getting this month’s sheet ready.';
  els.bootSpinner.hidden = false;
  els.bootRetry.hidden = true;
}

function showBootError(message) {
  els.boot.hidden = false;
  els.boot.dataset.state = 'error';
  els.bootTitle.textContent = 'We couldn’t open your planner.';
  els.bootSub.textContent = message;
  els.bootSpinner.hidden = true;
  els.bootRetry.hidden = false;
}

/* Auto-save --------------------------------------------------------- */

function setSaveStatus(status) {
  state.saveStatus = status;
  els.savePill.dataset.state = status;
  els.saveLabel.textContent = SAVE_COPY[status] || '';
  if (status === 'error') els.savePill.title = 'Click to retry saving';
  else if (status === 'saved') els.savePill.title = 'All changes saved';
  else if (status === 'pending') els.savePill.title = 'Unsaved changes — click to save now';
  else els.savePill.title = 'Saving your changes…';
}

function markDirty() {
  state.dirty = true;
  setSaveStatus('pending');
  clearTimeout(state.saveTimer);
  state.saveTimer = window.setTimeout(() => {
    state.saveTimer = null;
    void runSave();
  }, 650);
  exporter.schedulePrintRefresh();
}

function serializePlan() {
  const plan = state.plan;
  return {
    name: plan.name,
    focus: plan.focus,
    habits: plan.habits.map((habit) => ({
      name: habit.name,
      done: habit.done.slice(0, state.days),
    })),
    sleep: plan.sleep.slice(0, state.days),
    notes: plan.notes,
    goals: plan.goals.map((goal) => ({ text: goal.text, done: Boolean(goal.done) })),
  };
}

async function runSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;

  if (state.saveInFlight) {
    try {
      await state.saveInFlight;
    } catch {
      /* handled inside the in-flight job */
    }
  }
  if (!state.dirty || !state.plan || !state.view) return true;

  const target = { year: state.view.year, month: state.view.month };
  const payload = serializePlan();
  state.dirty = false;
  setSaveStatus('saving');

  const job = (async () => {
    try {
      const result = await api(`/api/plans/${target.year}/${target.month}`, {
        method: 'PUT',
        body: payload,
      });

      if (result.status === 401) {
        state.dirty = true;
        redirectToLogin('expired');
        return false;
      }
      if (!result.ok) throw new Error(result.data?.error || 'Save failed.');

      if (isCurrentView(target.year, target.month) && state.plan) {
        state.plan.updatedAt = result.data.updatedAt || state.plan.updatedAt;
        if (state.dirty) {
          setSaveStatus('pending');
          if (!state.saveTimer) {
            state.saveTimer = window.setTimeout(() => {
              state.saveTimer = null;
              void runSave();
            }, 350);
          }
        } else {
          setSaveStatus('saved');
        }
      }
      return true;
    } catch {
      if (isCurrentView(target.year, target.month)) {
        const alreadyShowingError = state.saveStatus === 'error';
        state.dirty = true;
        setSaveStatus('error');
        if (!alreadyShowingError) {
          showToast(
            'We couldn’t save your changes. Check your connection, then press Retry in the top bar.',
            'error',
          );
        }
      }
      return false;
    } finally {
      if (state.saveInFlight === job) state.saveInFlight = null;
    }
  })();

  state.saveInFlight = job;
  return job;
}

async function flushBeforeNavigation() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  while (state.saveInFlight) {
    try {
      await state.saveInFlight;
    } catch {
      /* handled by runSave */
    }
  }
  if (state.dirty) return runSave();
  return true;
}

/* Loading months ---------------------------------------------------- */

function normalizePlan(data, year, month) {
  const days = Number.isInteger(data.days) ? data.days : getDaysInMonth(year, month);
  const rawHabits = Array.isArray(data.habits) ? data.habits : [];
  const habits = Array.from({ length: HABIT_SLOTS }, (_, i) => {
    const raw = rawHabits[i] || {};
    return {
      name: typeof raw.name === 'string' ? raw.name : '',
      done: Array.from({ length: days }, (_, d) => Boolean(raw.done?.[d])),
    };
  });

  const rawSleep = Array.isArray(data.sleep) ? data.sleep : [];
  const sleep = Array.from({ length: days }, (_, d) =>
    SLEEP_HOURS.includes(rawSleep[d]) ? rawSleep[d] : null,
  );

  const rawGoals = Array.isArray(data.goals) ? data.goals : [];
  const goalCount = Math.min(MAX_GOAL_SLOTS, Math.max(BASE_GOAL_SLOTS, rawGoals.length));
  const goals = Array.from({ length: goalCount }, (_, i) => {
    const raw = rawGoals[i] || {};
    return {
      text: typeof raw.text === 'string' ? raw.text : '',
      done: Boolean(raw.done),
    };
  });

  return {
    year,
    month,
    days,
    name: typeof data.name === 'string' ? data.name : '',
    focus: typeof data.focus === 'string' ? data.focus : '',
    habits,
    sleep,
    notes: typeof data.notes === 'string' ? data.notes : '',
    goals,
    updatedAt: data.updatedAt || null,
  };
}

async function fetchPlan(year, month) {
  let result;
  try {
    result = await api(`/api/plans/${year}/${month}`);
  } catch {
    throw new Error('Check your connection and try again.');
  }
  if (result.status === 401) {
    redirectToLogin('expired');
    const error = new Error('Your session has ended.');
    error.code = 'SESSION';
    throw error;
  }
  if (!result.ok) {
    throw new Error(result.data?.error || 'Please try again.');
  }
  return result.data;
}

function updateUrl(year, month) {
  const url = new URL(window.location.href);
  url.searchParams.set('year', String(year));
  url.searchParams.set('month', String(month));
  window.history.replaceState(null, '', url);
}

function applyLoadedPlan(data, year, month) {
  state.view = { year, month };
  state.plan = normalizePlan(data, year, month);
  state.days = state.plan.days;
  state.dirty = false;
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  state.saveInFlight = null;
  setSaveStatus('saved');
  updateUrl(year, month);
  els.habitsScroll.scrollLeft = 0;
  els.sleepScroll.scrollLeft = 0;
  renderAll();
}

function syncNavigationUI() {
  if (!state.view) return;
  const { year, month } = state.view;
  const busy = state.navBusy;

  els.dash.setAttribute('aria-busy', String(busy));
  els.yearSelect.disabled = busy;
  els.yearSelect.value = String(year);
  els.prevMonthBtn.disabled = busy || (year === MIN_YEAR && month === 1);
  els.nextMonthBtn.disabled = busy || (year === MAX_YEAR && month === 12);

  const todayValid = isValidYearMonth(state.today.year, state.today.month);
  els.todayBtn.disabled = busy || !todayValid;
  els.todayBtn.title = todayValid
    ? `Jump to ${monthLabel(state.today.year, state.today.month)}`
    : 'Today is outside the planner range';

  els.monthStrip.querySelectorAll('.month-chip').forEach((chip) => {
    const chipMonth = Number(chip.dataset.month);
    const active = chipMonth === month;
    chip.disabled = busy;
    chip.classList.toggle('is-active', active);
    if (active) chip.setAttribute('aria-current', 'date');
    else chip.removeAttribute('aria-current');
  });
}

function setNavBusy(busy) {
  state.navBusy = busy;
  syncNavigationUI();
}

async function navigateTo(year, month) {
  if (!isValidYearMonth(year, month)) return false;
  if (isCurrentView(year, month)) {
    syncNavigationUI();
    return true;
  }
  if (state.navBusy) return false;

  state.navBusy = true;
  syncNavigationUI();
  try {
    const flushed = await flushBeforeNavigation();
    if (!flushed) return false;

    const data = await fetchPlan(year, month);
    applyLoadedPlan(data, year, month);
    return true;
  } catch (error) {
    if (error?.code === 'SESSION') return false;
    showToast(
      `We couldn’t open ${monthLabel(year, month)}. ${error?.message || 'Please try again.'}`,
      'error',
    );
    return false;
  } finally {
    state.navBusy = false;
    syncNavigationUI();
  }
}

/* Rendering: header, strip, meta ------------------------------------ */

function populateUser() {
  const { name, email } = state.user;
  els.userName.textContent = name;
  els.userEmail.textContent = email;
  els.userAvatar.textContent = initialsOf(name);
  els.userAvatar.title = `${name} · ${email}`;
}

function initYearSelect() {
  const fragment = document.createDocumentFragment();
  for (let year = MIN_YEAR; year <= MAX_YEAR; year += 1) {
    const option = document.createElement('option');
    option.value = String(year);
    option.textContent = String(year);
    fragment.appendChild(option);
  }
  els.yearSelect.replaceChildren(fragment);
}

function describeMonth(year, month) {
  const days = getDaysInMonth(year, month);
  const startDay = WEEKDAY_NAMES[getWeekdayIndex(year, month, 1)];
  const endDay = WEEKDAY_NAMES[getWeekdayIndex(year, month, days)];
  const leap = month === 2 && days === 29 ? ' · Leap year' : '';
  const isThisMonth =
    state.today.year === year && state.today.month === month && state.today.day <= days;
  const todayNote = isThisMonth ? ` · Today is day ${state.today.day}` : '';
  return `${days} days${leap} · Starts ${startDay} · Ends ${endDay}${todayNote}`;
}

function renderMonthHeader() {
  const { year, month } = state.view;
  els.monthTitle.textContent = MONTH_NAMES[month - 1];
  els.monthMeta.textContent = describeMonth(year, month);
  els.metaMonth.textContent = monthLabel(year, month);
  document.title = `${MONTH_NAMES[month - 1]} ${year} — I'll Do It Now.`;
}

function renderMonthStrip() {
  const { year, month } = state.view;
  const fragment = document.createDocumentFragment();
  for (let m = 1; m <= 12; m += 1) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `month-chip${m === month ? ' is-active' : ''}`;
    chip.dataset.month = String(m);
    chip.textContent = MONTH_SHORT[m - 1];
    chip.setAttribute('aria-label', `${MONTH_NAMES[m - 1]} ${year}`);
    if (m === month) chip.setAttribute('aria-current', 'date');
    chip.addEventListener('click', () => {
      void navigateTo(year, m);
    });
    fragment.appendChild(chip);
  }
  els.monthStrip.replaceChildren(fragment);
  centerActiveMonth();
}

function centerActiveMonth() {
  const active = els.monthStrip.querySelector('.month-chip.is-active');
  if (!active) return;
  const stripRect = els.monthStrip.getBoundingClientRect();
  const chipRect = active.getBoundingClientRect();
  // Hidden containers (initial boot) have no geometry to center against yet.
  if (stripRect.width === 0 || chipRect.width === 0) return;
  const target =
    els.monthStrip.scrollLeft +
    (chipRect.left - stripRect.left) -
    (stripRect.width - chipRect.width) / 2;
  els.monthStrip.scrollLeft = Math.max(0, target);
}

function syncMeta() {
  els.planName.value = state.plan.name || '';
  els.planFocus.value = state.plan.focus || '';
}

/* Rendering: habits table ------------------------------------------- */

function buildCorner(title, sub) {
  const th = document.createElement('th');
  th.scope = 'col';
  th.className = 'corner';
  const inner = document.createElement('div');
  inner.className = 'corner-inner';
  const titleEl = document.createElement('span');
  titleEl.className = 'corner-title';
  titleEl.textContent = title;
  const subEl = document.createElement('span');
  subEl.className = 'corner-sub';
  subEl.textContent = sub;
  inner.append(titleEl, subEl);
  th.append(inner);
  return th;
}

function isTodayDate(year, month, dayNumber) {
  return (
    state.today.year === year &&
    state.today.month === month &&
    state.today.day === dayNumber
  );
}

function buildDayHeader(dayNumber) {
  const { year, month } = state.view;
  const weekday = getWeekdayIndex(year, month, dayNumber);
  const isWeekend = weekday === 0 || weekday === 6;
  const isToday = isTodayDate(year, month, dayNumber);

  const th = document.createElement('th');
  th.scope = 'col';
  th.className = `day-head${isWeekend ? ' is-weekend' : ''}${isToday ? ' is-today' : ''}`;
  th.setAttribute(
    'aria-label',
    `${WEEKDAY_NAMES[weekday]}, ${MONTH_NAMES[month - 1]} ${dayNumber}, ${year}${isToday ? ' (today)' : ''}`,
  );

  const num = document.createElement('span');
  num.className = 'day-num';
  num.textContent = String(dayNumber);
  const letter = document.createElement('span');
  letter.className = 'day-dow';
  letter.setAttribute('aria-hidden', 'true');
  letter.textContent = WEEKDAY_LETTERS[weekday];
  th.append(num, letter);
  return th;
}

function dayTdClasses(dayIndex) {
  const { year, month } = state.view;
  const dayNumber = dayIndex + 1;
  const weekday = getWeekdayIndex(year, month, dayNumber);
  const isWeekend = weekday === 0 || weekday === 6;
  const isToday = isTodayDate(year, month, dayNumber);
  return `tracker-day${isWeekend ? ' is-weekend' : ''}${isToday ? ' is-today' : ''}`;
}

function weekdayName(dayIndex) {
  return WEEKDAY_NAMES[getWeekdayIndex(state.view.year, state.view.month, dayIndex + 1)];
}

function habitCellLabel(habit, habitIndex, dayIndex) {
  const name = habit.name.trim() || `Habit ${habitIndex + 1}`;
  return `${name} — day ${dayIndex + 1}, ${weekdayName(dayIndex)}`;
}

function syncHabitRow(habitIndex) {
  const row = els.habitsTable.querySelector(`.habit-row[data-habit="${habitIndex}"]`);
  const habit = state.plan.habits[habitIndex];
  if (!row || !habit) return;

  const named = habit.name.trim().length > 0;
  const doneCount = countHabitDone(habit, state.days);
  // A row stays unlocked while it has check-ins, so clearing a name never
  // traps ticks that can no longer be removed.
  const unlocked = named || doneCount > 0;
  row.classList.toggle('is-locked', !unlocked);
  row.classList.toggle('is-active', unlocked);

  const frac = row.querySelector('.habit-frac');
  if (frac) frac.textContent = unlocked ? `${doneCount}/${state.days}` : '—';
  const bar = row.querySelector('.habit-bar span');
  if (bar) bar.style.width = `${state.days ? Math.round((doneCount / state.days) * 100) : 0}%`;

  row.querySelectorAll('.check-cell').forEach((button) => {
    button.disabled = !unlocked;
    if (unlocked) button.removeAttribute('title');
    else button.title = 'Name this habit first';
  });
}

function renderHabits() {
  const { days, plan } = state;
  const table = els.habitsTable;
  table.style.setProperty('--days', String(days));

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headRow.append(buildCorner('Habits / Days', '10 rows'));
  for (let day = 1; day <= days; day += 1) headRow.append(buildDayHeader(day));
  thead.append(headRow);

  const tbody = document.createElement('tbody');
  plan.habits.forEach((habit, habitIndex) => {
    const row = document.createElement('tr');
    row.className = 'habit-row';
    row.dataset.habit = String(habitIndex);

    const head = document.createElement('th');
    head.scope = 'row';
    head.className = 'habit-head';

    const label = document.createElement('div');
    label.className = 'habit-label';

    const num = document.createElement('span');
    num.className = 'row-num';
    num.setAttribute('aria-hidden', 'true');
    num.textContent = String(habitIndex + 1).padStart(2, '0');

    const main = document.createElement('div');
    main.className = 'habit-main';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'habit-name';
    input.maxLength = 80;
    input.placeholder = 'Add a habit…';
    input.autocomplete = 'off';
    input.value = habit.name;
    input.dataset.habit = String(habitIndex);
    input.setAttribute('aria-label', `Habit ${habitIndex + 1} name`);

    const progress = document.createElement('div');
    progress.className = 'habit-row-progress';
    progress.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('div');
    bar.className = 'habit-bar';
    const barFill = document.createElement('span');
    bar.append(barFill);
    const frac = document.createElement('span');
    frac.className = 'habit-frac';
    frac.textContent = '—';
    progress.append(bar, frac);

    main.append(input, progress);
    label.append(num, main);
    head.append(label);
    row.append(head);

    for (let day = 0; day < days; day += 1) {
      const td = document.createElement('td');
      td.className = dayTdClasses(day);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'check-cell';
      button.dataset.habit = String(habitIndex);
      button.dataset.day = String(day);
      button.setAttribute('aria-pressed', String(Boolean(habit.done[day])));
      button.setAttribute('aria-label', habitCellLabel(habit, habitIndex, day));

      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.setAttribute('aria-hidden', 'true');
      button.append(mark);

      td.append(button);
      row.append(td);
    }

    tbody.append(row);
  });

  table.replaceChildren(thead, tbody);
  plan.habits.forEach((_, index) => syncHabitRow(index));
}

function handleHabitNameInput(input) {
  const habitIndex = Number(input.dataset.habit);
  const habit = state.plan.habits[habitIndex];
  if (!habit) return;
  habit.name = input.value;
  syncHabitRow(habitIndex);

  const row = input.closest('.habit-row');
  if (row) {
    row.querySelectorAll('.check-cell').forEach((button) => {
      const dayIndex = Number(button.dataset.day);
      button.setAttribute('aria-label', habitCellLabel(habit, habitIndex, dayIndex));
    });
  }

  updateStats();
  markDirty();
}

/* Rendering: sleep table -------------------------------------------- */

function syncSleepCounts() {
  const { days, plan } = state;
  els.sleepTable.querySelectorAll('.sleep-row').forEach((row) => {
    const hours = Number(row.dataset.hours);
    let count = 0;
    for (let d = 0; d < days; d += 1) {
      if (plan.sleep[d] === hours) count += 1;
    }
    const countEl = row.querySelector('.sleep-count');
    if (countEl) countEl.textContent = `${count} ${count === 1 ? 'night' : 'nights'}`;
  });
}

function renderSleep() {
  const { days, plan } = state;
  const { year, month } = state.view;
  const table = els.sleepTable;
  table.style.setProperty('--days', String(days));

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headRow.append(buildCorner('Sleep / Days', '1 / day'));
  for (let day = 1; day <= days; day += 1) headRow.append(buildDayHeader(day));
  thead.append(headRow);

  const tbody = document.createElement('tbody');
  for (const hours of SLEEP_HOURS) {
    const row = document.createElement('tr');
    row.className = 'sleep-row';
    row.dataset.hours = String(hours);

    const head = document.createElement('th');
    head.scope = 'row';
    head.className = 'sleep-head';

    const label = document.createElement('div');
    label.className = 'sleep-label';

    const dot = document.createElement('span');
    dot.className = 'sleep-dot';
    dot.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.className = 'sleep-title';
    title.textContent = `${hours} hrs`;
    const count = document.createElement('span');
    count.className = 'sleep-count';
    count.textContent = '0 nights';

    label.append(dot, title, count);
    head.append(label);
    row.append(head);

    for (let day = 0; day < days; day += 1) {
      const td = document.createElement('td');
      td.className = dayTdClasses(day);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sleep-cell';
      button.dataset.hours = String(hours);
      button.dataset.day = String(day);
      button.setAttribute('aria-pressed', String(plan.sleep[day] === hours));
      button.setAttribute(
        'aria-label',
        `Slept ${hours} hours — day ${day + 1}, ${weekdayName(day)}`,
      );

      const hint = document.createElement('span');
      hint.className = 'sleep-hint';
      hint.setAttribute('aria-hidden', 'true');
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.setAttribute('aria-hidden', 'true');
      button.append(hint, mark);

      td.append(button);
      row.append(td);
    }

    tbody.append(row);
  }

  table.replaceChildren(thead, tbody);
  syncSleepCounts();
  // Keep the referenced year/month used so future weekday variants stay explicit.
  void year;
  void month;
}

function handleSleepClick(button) {
  const day = Number(button.dataset.day);
  const hours = Number(button.dataset.hours);
  if (!Number.isInteger(day) || day < 0 || day >= state.days) return;
  if (!SLEEP_HOURS.includes(hours)) return;

  const next = state.plan.sleep[day] === hours ? null : hours;
  state.plan.sleep[day] = next;

  els.sleepTable.querySelectorAll('.sleep-row').forEach((row) => {
    const rowHours = Number(row.dataset.hours);
    const cell = row.querySelector(`.sleep-cell[data-day="${day}"]`);
    if (cell) cell.setAttribute('aria-pressed', String(rowHours === next));
  });

  syncSleepCounts();
  updateStats();
  markDirty();
}

/* Rendering: notes & goals ------------------------------------------ */

function updateNotesCount() {
  const length = els.notesInput.value.length;
  els.notesCount.textContent = `${length.toLocaleString('en-US')} / 5,000`;
}

function renderNotes() {
  els.notesInput.value = state.plan.notes || '';
  updateNotesCount();
}

function goalToggleLabel(index, done) {
  return `Goal ${index + 1}: mark as ${done ? 'not done' : 'done'}`;
}

function renderGoals() {
  const list = els.goalsList;
  const fragment = document.createDocumentFragment();

  state.plan.goals.forEach((goal, index) => {
    const row = document.createElement('li');
    row.className = `goal-row${goal.done ? ' is-done' : ''}`;
    row.dataset.goal = String(index);

    const check = document.createElement('label');
    check.className = 'goal-check';

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'goal-toggle';
    toggle.checked = Boolean(goal.done);
    toggle.dataset.goal = String(index);
    toggle.setAttribute('aria-label', goalToggleLabel(index, goal.done));

    const tick = document.createElement('span');
    tick.className = 'goal-tick';
    tick.setAttribute('aria-hidden', 'true');
    check.append(toggle, tick);

    const text = document.createElement('input');
    text.type = 'text';
    text.className = 'goal-text';
    text.maxLength = 160;
    text.placeholder = GOAL_PLACEHOLDERS[index] || 'Add another goal…';
    text.autocomplete = 'off';
    text.value = goal.text;
    text.dataset.goal = String(index);
    text.setAttribute('aria-label', `Monthly goal ${index + 1}`);

    row.append(check, text);

    if (index >= BASE_GOAL_SLOTS) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'goal-remove';
      remove.dataset.goal = String(index);
      remove.setAttribute('aria-label', `Remove goal ${index + 1}`);
      remove.title = 'Remove goal';
      remove.innerHTML = REMOVE_ICON;
      row.append(remove);
    }

    fragment.append(row);
  });

  list.replaceChildren(fragment);

  const atMax = state.plan.goals.length >= MAX_GOAL_SLOTS;
  els.addGoalBtn.disabled = atMax;
  els.addGoalBtn.title = atMax ? `You can add up to ${MAX_GOAL_SLOTS} goals` : '';
  els.goalLimitLabel.textContent = `${state.plan.goals.length} / ${MAX_GOAL_SLOTS}`;
}

/* Stats ------------------------------------------------------------- */

function updateStats() {
  const stats = computeStats(state.plan);

  els.consistencyRing.style.setProperty('--progress', String(stats.consistency));
  els.consistencyRing.setAttribute(
    'aria-label',
    `${stats.consistency} percent consistent, ${stats.done} of ${stats.possible} check-ins`,
  );
  els.consistencyPercent.textContent = `${stats.consistency}%`;
  els.checkinsFraction.textContent = `${stats.done}/${stats.possible}`;

  if (stats.activeHabitCount === 0) {
    els.consistencyNote.textContent = 'Name a habit to start tracking.';
  } else if (stats.done === 0) {
    els.consistencyNote.textContent = 'Tick your first box to begin.';
  } else if (stats.consistency === 100) {
    els.consistencyNote.textContent = 'Perfect month — every box ticked.';
  } else if (stats.consistency >= 50) {
    els.consistencyNote.textContent = 'Over halfway there. Keep showing up.';
  } else {
    els.consistencyNote.textContent = `${stats.remaining} check-in${stats.remaining === 1 ? '' : 's'} left this month.`;
  }

  els.habitsValue.textContent = String(stats.activeHabitCount);
  if (stats.activeHabitCount === 0) {
    els.habitsNote.textContent = 'Name a habit to wake it up.';
  } else if (stats.activeHabitCount === HABIT_SLOTS) {
    els.habitsNote.textContent = 'All 10 habit slots are in use.';
  } else {
    els.habitsNote.textContent = `${stats.activeHabitCount} of 10 slots in use.`;
  }

  els.goalsValue.textContent = String(stats.goalsDone);
  els.goalsTotal.textContent = `/ ${stats.activeGoalCount}`;
  els.goalsBar.style.width = `${stats.goalPercent}%`;
  els.goalsPill.textContent = `${stats.goalsDone} / ${stats.activeGoalCount} done`;
  if (stats.activeGoalCount === 0) {
    els.goalsNote.textContent = 'No goals set for this month.';
  } else if (stats.goalsDone === stats.activeGoalCount) {
    els.goalsNote.textContent = 'Every goal ticked off. Beautiful.';
  } else {
    const left = stats.activeGoalCount - stats.goalsDone;
    els.goalsNote.textContent = `${left} goal${left === 1 ? '' : 's'} to go.`;
  }

  els.sleepValue.textContent = stats.avgSleepLabel;
  els.sleepUnit.hidden = stats.avgSleep === null;
  els.sleepBar.style.width = `${stats.avgSleep === null ? 0 : stats.avgSleepPercent}%`;
  els.sleepAvgPill.textContent =
    stats.avgSleep === null ? 'Avg —' : `Avg ${stats.avgSleepLabel} hrs`;
  els.sleepNote.textContent =
    stats.nights === 0
      ? 'No nights logged yet.'
      : `${stats.nights} of ${stats.days} nights logged.`;
}

/* Render everything ------------------------------------------------- */

let enterTimer = null;

function playMonthEnter() {
  els.dash.classList.remove('is-entering');
  // Restart the staggered entrance even when switching months quickly.
  void els.dash.offsetWidth;
  els.dash.classList.add('is-entering');
  clearTimeout(enterTimer);
  enterTimer = window.setTimeout(() => els.dash.classList.remove('is-entering'), 1100);
}

function renderAll() {
  renderMonthHeader();
  renderMonthStrip();
  syncMeta();
  renderHabits();
  renderSleep();
  renderNotes();
  renderGoals();
  updateStats();
  syncNavigationUI();
  playMonthEnter();
  exporter.schedulePrintRefresh();
}

/* Init -------------------------------------------------------------- */

async function init() {
  if (state.initializing) return;
  state.initializing = true;
  setBootLoading();

  try {
    const supabase = await getSupabase();
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      redirectToLogin();
      return;
    }
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      redirectToLogin();
      return;
    }
    const user = userData.user;
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id,email,full_name')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const email = profile?.email || user.email || '';
    state.user = {
      id: user.id,
      name: profile?.full_name || user.user_metadata?.full_name || email.split('@')[0] || 'Planner',
      email,
    };
    state.today = getToday();
    populateUser();
    initYearSelect();

    const initial = resolveInitialView(window.location.search, new Date());
    const data = await fetchPlan(initial.year, initial.month);
    applyLoadedPlan(data, initial.year, initial.month);

    state.booted = true;
    els.boot.hidden = true;
    els.topbar.hidden = false;
    els.app.hidden = false;
    requestAnimationFrame(centerActiveMonth);
  } catch (error) {
    if (error?.code === 'SESSION' || redirecting) return;
    showBootError(
      error?.network
        ? 'We couldn’t reach the server. Check your connection and try again.'
        : error?.message || 'Something went wrong. Please try again.',
    );
  } finally {
    state.initializing = false;
  }
}

/* Events ------------------------------------------------------------ */

els.bootRetry.addEventListener('click', () => {
  void init();
});

els.prevMonthBtn.addEventListener('click', () => {
  if (!state.view) return;
  const date = new Date(Date.UTC(state.view.year, state.view.month - 2, 1));
  void navigateTo(date.getUTCFullYear(), date.getUTCMonth() + 1);
});

els.nextMonthBtn.addEventListener('click', () => {
  if (!state.view) return;
  const date = new Date(Date.UTC(state.view.year, state.view.month, 1));
  void navigateTo(date.getUTCFullYear(), date.getUTCMonth() + 1);
});

els.todayBtn.addEventListener('click', () => {
  if (!isValidYearMonth(state.today.year, state.today.month)) return;
  void navigateTo(state.today.year, state.today.month);
});

els.yearSelect.addEventListener('change', () => {
  if (!state.view) return;
  const year = Number(els.yearSelect.value);
  void navigateTo(year, state.view.month);
});

els.planName.addEventListener('input', () => {
  if (!state.plan) return;
  state.plan.name = els.planName.value;
  markDirty();
});

els.planFocus.addEventListener('input', () => {
  if (!state.plan) return;
  state.plan.focus = els.planFocus.value;
  markDirty();
});

els.habitsTable.addEventListener('click', (event) => {
  const button = event.target.closest('.check-cell');
  if (!button || button.disabled || !state.plan) return;
  const habitIndex = Number(button.dataset.habit);
  const dayIndex = Number(button.dataset.day);
  const habit = state.plan.habits[habitIndex];
  if (!habit) return;
  if (!habit.name.trim() && !habit.done.some(Boolean)) return;

  habit.done[dayIndex] = !habit.done[dayIndex];
  button.setAttribute('aria-pressed', String(habit.done[dayIndex]));
  syncHabitRow(habitIndex);
  updateStats();
  markDirty();
});

els.habitsTable.addEventListener('input', (event) => {
  const input = event.target.closest('.habit-name');
  if (input && state.plan) handleHabitNameInput(input);
});

els.sleepTable.addEventListener('click', (event) => {
  const button = event.target.closest('.sleep-cell');
  if (button && state.plan) handleSleepClick(button);
});

els.notesInput.addEventListener('input', () => {
  if (!state.plan) return;
  state.plan.notes = els.notesInput.value;
  updateNotesCount();
  markDirty();
});

els.goalsList.addEventListener('input', (event) => {
  const input = event.target.closest('.goal-text');
  if (!input || !state.plan) return;
  const goal = state.plan.goals[Number(input.dataset.goal)];
  if (!goal) return;
  goal.text = input.value;
  updateStats();
  markDirty();
});

els.goalsList.addEventListener('change', (event) => {
  const toggle = event.target.closest('.goal-toggle');
  if (!toggle || !state.plan) return;
  const index = Number(toggle.dataset.goal);
  const goal = state.plan.goals[index];
  if (!goal) return;
  goal.done = toggle.checked;
  const row = toggle.closest('.goal-row');
  if (row) row.classList.toggle('is-done', goal.done);
  toggle.setAttribute('aria-label', goalToggleLabel(index, goal.done));
  updateStats();
  markDirty();
});

els.goalsList.addEventListener('click', (event) => {
  const button = event.target.closest('.goal-remove');
  if (!button || !state.plan) return;
  const index = Number(button.dataset.goal);
  if (index < BASE_GOAL_SLOTS || index >= state.plan.goals.length) return;
  state.plan.goals.splice(index, 1);
  renderGoals();
  updateStats();
  markDirty();
  els.addGoalBtn.focus();
});

els.addGoalBtn.addEventListener('click', () => {
  if (!state.plan || state.plan.goals.length >= MAX_GOAL_SLOTS) return;
  state.plan.goals.push({ text: '', done: false });
  renderGoals();
  updateStats();
  markDirty();
  const inputs = els.goalsList.querySelectorAll('.goal-text');
  const last = inputs[inputs.length - 1];
  if (last) last.focus();
});

els.savePill.addEventListener('click', async () => {
  if (!state.booted || state.navBusy) return;
  if (state.saveStatus === 'saved' || state.saveStatus === 'saving') return;
  const ok = await flushBeforeNavigation();
  if (ok) showToast('Saved. You’re all caught up.', 'success');
});

els.printBtn.addEventListener('click', () => {
  if (!state.booted || !state.plan) return;
  if (state.dirty) void runSave();
  exporter.open();
});

els.logoutBtn.addEventListener('click', async () => {
  if (!state.booted || els.logoutBtn.disabled) return;
  els.logoutBtn.disabled = true;
  try {
    const flushed = await flushBeforeNavigation();
    if (!flushed) return;
    const supabase = await getSupabase();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    redirecting = true;
    window.location.assign('/');
  } catch (error) {
    if (!redirecting) {
      showToast(
        error?.network
          ? 'We couldn’t reach the server to log you out. Please try again.'
          : 'We couldn’t log you out. Please try again.',
        'error',
      );
    }
  } finally {
    if (!redirecting) els.logoutBtn.disabled = false;
  }
});

window.addEventListener('beforeunload', (event) => {
  if (!state.booted || redirecting) return;
  if (state.dirty || state.saveInFlight || state.saveStatus === 'error' || state.saveStatus === 'pending') {
    event.preventDefault();
    event.returnValue = '';
  }
});

void init();
