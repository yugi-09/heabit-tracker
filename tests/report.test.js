import test from 'node:test';
import assert from 'node:assert/strict';

import { computeStats, HABIT_SLOTS } from '../public/js/calendar.js';
import {
  buildReportModel,
  formatGeneratedDate,
  reportFileName,
} from '../public/js/report-model.js';
import { buildPdfFromJpeg, PDF_PAGE } from '../public/js/pdf.js';

const USER = { id: 3, name: 'Priya Sharma', email: 'priya@example.com' };

function buildPlan(year, month) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const habits = Array.from({ length: HABIT_SLOTS }, () => ({
    name: '',
    done: Array(days).fill(false),
  }));
  habits[0] = {
    name: 'Drink 2L water',
    done: Array.from({ length: days }, (_, i) => i % 2 === 0),
  };
  // Check-ins without a name still count as an active habit.
  habits[1] = {
    name: '',
    done: Array.from({ length: days }, (_, i) => i === 0),
  };
  const sleep = Array.from({ length: days }, (_, i) => (i % 3 === 0 ? 8 : i % 3 === 1 ? 6 : null));
  return {
    year,
    month,
    days,
    name: '  ',
    focus: '  Show up.  ',
    habits,
    sleep,
    notes: 'January wins:\n- showed up',
    goals: [
      { text: ' Read 4 books ', done: true },
      { text: '', done: true },
      { text: 'Exercise 20 days', done: false },
    ],
  };
}

function latin1(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

test('formatGeneratedDate renders a short readable date', () => {
  assert.equal(formatGeneratedDate(new Date(2027, 0, 1, 9, 30)), '1 Jan 2027');
  assert.equal(formatGeneratedDate(new Date(2100, 11, 31)), '31 Dec 2100');
  assert.equal(formatGeneratedDate(new Date(2028, 1, 29)), '29 Feb 2028');
  const fallback = formatGeneratedDate(new Date('not a date'));
  assert.match(fallback, /^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
});

test('reportFileName uses the lowercase month name and year', () => {
  assert.equal(reportFileName({ month: 1, year: 2027 }), 'heabit-progress-january-2027.pdf');
  assert.equal(reportFileName({ month: 9, year: 2099 }), 'heabit-progress-september-2099.pdf');
  assert.equal(reportFileName({ month: 12, year: 2100 }), 'heabit-progress-december-2100.pdf');
});

test('buildReportModel normalises habits, sleep, goals and stats for 31-day months', () => {
  const plan = buildPlan(2027, 1);
  const generatedAt = new Date(2027, 0, 1, 12, 0, 0);
  const model = buildReportModel({ plan, user: USER, year: 2027, month: 1, generatedAt });

  assert.equal(model.days, 31);
  assert.equal(model.label, 'January 2027');
  assert.equal(model.meta, '31 days · Starts Friday · Ends Sunday');
  assert.equal(model.generatedLabel, '1 Jan 2027');

  assert.equal(model.habits.length, HABIT_SLOTS);
  assert.equal(model.habits[0].name, 'Drink 2L water');
  assert.equal(model.habits[0].count, 16);
  assert.equal(model.habits[0].active, true);
  assert.equal(model.habits[0].done.length, 31);
  assert.equal(model.habits[1].name, '');
  assert.equal(model.habits[1].count, 1);
  assert.equal(model.habits[1].active, true);
  assert.equal(model.habits[2].active, false);
  assert.equal(model.activeHabitCount, 2);

  assert.equal(model.sleep.length, 31);
  assert.deepEqual(model.sleepCounts, { 9: 0, 8: 11, 7: 0, 6: 10, 5: 0 });

  assert.deepEqual(model.goals, [
    { text: 'Read 4 books', done: true },
    { text: 'Exercise 20 days', done: false },
  ]);
  assert.equal(model.goalsDone, 1);

  // Plan name is blank, so the account name is used; focus is trimmed.
  assert.equal(model.name, 'Priya Sharma');
  assert.equal(model.focus, 'Show up.');
  assert.deepEqual(model.stats, computeStats(plan));
});

test('buildReportModel handles 28, 29 and 30 day months with their own sleep arrays', () => {
  const feb2027 = buildReportModel({ plan: buildPlan(2027, 2), user: USER, year: 2027, month: 2 });
  assert.equal(feb2027.days, 28);
  assert.equal(feb2027.habits[0].done.length, 28);
  assert.equal(feb2027.sleep.length, 28);
  assert.equal(feb2027.meta, '28 days · Starts Monday · Ends Sunday');

  const leap = buildReportModel({ plan: buildPlan(2028, 2), user: USER, year: 2028, month: 2 });
  assert.equal(leap.days, 29);
  assert.equal(leap.habits[0].count, 15);
  assert.equal(leap.meta, '29 days · Leap year · Starts Tuesday · Ends Tuesday');

  const sep = buildReportModel({ plan: buildPlan(2027, 9), user: USER, year: 2027, month: 9 });
  assert.equal(sep.days, 30);
  assert.equal(sep.sleep.length, 30);
  assert.equal(sep.meta, '30 days · Starts Wednesday · Ends Thursday');
});

test('buildReportModel keeps an explicit plan name over the account name and tolerates invalid data', () => {
  const plan = buildPlan(2027, 1);
  plan.name = '  Custom Name  ';
  plan.sleep[0] = 4;
  plan.sleep[1] = 12;
  const model = buildReportModel({ plan, user: USER, year: 2027, month: 1 });
  assert.equal(model.name, 'Custom Name');
  assert.equal(model.sleep[0], null);
  assert.equal(model.sleep[1], null);
  assert.equal(model.sleep[3], 8);

  const empty = buildReportModel({ plan: null, user: null, year: 2027, month: 1 });
  assert.equal(empty.days, 31);
  assert.equal(empty.habits.length, HABIT_SLOTS);
  assert.equal(empty.activeHabitCount, 0);
  assert.equal(empty.goals.length, 0);
  assert.equal(empty.name, '');
  assert.equal(empty.focus, '');
  assert.equal(empty.stats.consistency, 0);
});

test('buildPdfFromJpeg writes a valid single-page A4 landscape PDF around the JPEG', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
  const pdf = buildPdfFromJpeg(jpeg, {
    width: 3368,
    height: 2382,
    title: 'January (2027) — progress',
    author: 'Priya \\ Sharma',
    createdAt: new Date(Date.UTC(2027, 0, 1, 9, 5, 7)),
  });
  const text = latin1(pdf);

  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.endsWith('%%EOF\n'));
  assert.match(text, /\/Type \/Catalog \/Pages 2 0 R/);
  assert.match(text, /\/Type \/Pages \/Kids \[3 0 R\] \/Count 1/);
  assert.ok(text.includes(`/MediaBox [0 0 ${PDF_PAGE.width.toFixed(2)} ${PDF_PAGE.height.toFixed(2)}]`));
  assert.equal(PDF_PAGE.width, 841.89);
  assert.equal(PDF_PAGE.height, 595.28);
  assert.match(text, /\/Width 3368 \/Height 2382/);
  assert.match(text, /\/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode/);
  assert.ok(text.includes(`/Length ${jpeg.length} >>\nstream\n`));
  assert.ok(text.includes('/Title (January \\(2027\\)  progress)'));
  assert.ok(text.includes('/Author (Priya \\\\ Sharma)'));
  assert.ok(text.includes('/CreationDate (D:20270101090507Z)'));

  // The image bytes round-trip untouched.
  const imageStart = text.indexOf('stream\n', text.indexOf('/Subtype /Image')) + 'stream\n'.length;
  const imageEnd = text.indexOf('\nendstream', imageStart);
  assert.deepEqual(Array.from(pdf.subarray(imageStart, imageEnd)), Array.from(jpeg));

  // startxref points at the xref table.
  const xrefOffset = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.ok(text.slice(xrefOffset).startsWith('xref\n0 7\n'));
});

test('buildPdfFromJpeg xref offsets are strictly increasing and match the header', () => {
  const pdf = buildPdfFromJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { width: 10, height: 10 });
  const text = latin1(pdf);
  const xrefOffset = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const xref = text.slice(xrefOffset);
  const lines = xref.split('\n');
  assert.equal(lines[0], 'xref');
  assert.equal(lines[1], '0 7');
  assert.equal(lines[2], '0000000000 65535 f ');
  let previous = 0;
  for (let id = 1; id <= 6; id += 1) {
    const offset = Number(lines[2 + id].slice(0, 10));
    assert.ok(offset > previous, `object ${id} comes after object ${id - 1}`);
    assert.ok(text.slice(offset).startsWith(`${id} 0 obj\n`));
    previous = offset;
  }
  assert.ok(xrefOffset > previous);
  // Defaults are applied when metadata is omitted.
  const defaults = latin1(buildPdfFromJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])));
  assert.match(defaults, /\/Title \(Month progress report\)/);
  assert.match(defaults, /\/Width 1684 \/Height 1191/);
  assert.match(text, /\/Title \(Month progress report\)/);
});
