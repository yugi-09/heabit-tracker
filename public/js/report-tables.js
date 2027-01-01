/* ------------------------------------------------------------------
   Report canvas — habits grid and sleep card (full-width + bottom)
   ------------------------------------------------------------------ */

import {
  REPORT_WIDTH,
  PAD,
  INNER_W,
  RIGHT,
  C,
  SLEEP_COLORS,
  FONT_DISPLAY,
  FONT_BODY,
  FONT_MONO,
  useFont,
  label,
  rr,
  fillRR,
  strokeRR,
  drawCard,
  drawDot,
  drawCheck,
  fitText,
  drawPill,
} from './report-draw.js';
import { SLEEP_HOURS, HABIT_SLOTS, getWeekdayIndex, WEEKDAY_LETTERS } from './calendar.js';

export const HABITS_TOP = 326;
export const HABITS_HEIGHT = 368;
export const BOTTOM_TOP = 710;
export const BOTTOM_HEIGHT = 426;
export const SLEEP_X = PAD;
export const SLEEP_W = 450;
export const NOTES_X = 522;
export const NOTES_W = 620;
export const GOALS_X = 1158;
export const GOALS_W = 470;

function isToday(model, dayNumber) {
  const d = model.generatedAt instanceof Date ? model.generatedAt : new Date(model.generatedAt);
  return (
    d.getFullYear() === model.year && d.getMonth() + 1 === model.month && d.getDate() === dayNumber
  );
}

function drawSectionTitle(ctx, number, title, x, baseline, suffix) {
  useFont(ctx, 10.5, 500, FONT_MONO, { color: C.coralDeep, tracking: 0.8, baseline: 'alphabetic' });
  ctx.fillText(number, x, baseline - 1);
  useFont(ctx, 20, 800, FONT_DISPLAY, { tracking: -0.6, baseline: 'alphabetic' });
  ctx.fillText(title, x + 22, baseline);
  const titleW = ctx.measureText(title).width;
  if (suffix) {
    useFont(ctx, 20, 500, FONT_DISPLAY, { color: C.coralDeep, tracking: -0.4 });
    ctx.fillText(' / ', x + 22 + titleW, baseline);
    const slashW = ctx.measureText(' / ').width;
    useFont(ctx, 20, 800, FONT_DISPLAY, { tracking: -0.6 });
    ctx.fillText(suffix, x + 22 + titleW + slashW, baseline);
  }
}

/* Habits / Days ----------------------------------------------------- */

export function drawHabits(ctx, model) {
  const x = PAD;
  const y = HABITS_TOP;
  const w = INNER_W;
  const h = HABITS_HEIGHT;
  const { days } = model;

  drawCard(ctx, x, y, w, h, 22);
  drawSectionTitle(ctx, '01', 'Habits', x + 24, y + 32, 'Days');

  // Legend, right aligned
  const items = [
    { label: 'Done', fill: C.coral },
    { label: 'Weekend', fill: '#f1e8da' },
    { label: 'Today', fill: C.ink },
  ];
  useFont(ctx, 12, 600, FONT_BODY, { color: C.muted });
  const widths = items.map((item) => 19 + ctx.measureText(item.label).width);
  let lx = x + w - 24 - (widths.reduce((a, b) => a + b, 0) + 16 * 2);
  for (let i = 0; i < items.length; i += 1) {
    fillRR(ctx, lx, y + 19, 12, 12, 3, items[i].fill);
    strokeRR(ctx, lx, y + 19, 12, 12, 3, 'rgba(28,25,21,0.3)', 1.1);
    useFont(ctx, 12, 600, FONT_BODY, { color: C.muted, baseline: 'middle' });
    ctx.fillText(items[i].label, lx + 19, y + 25.5);
    lx += widths[i] + 16;
  }

  ctx.strokeStyle = 'rgba(28,25,21,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 46.5);
  ctx.lineTo(x + w, y + 46.5);
  ctx.stroke();

  const tx = x + 14;
  const ty = y + 54;
  const tw = w - 28;
  const labelW = 252;
  const dayW = (tw - labelW) / days;
  const headH = 30;
  const rowH = 27;
  const tableH = headH + HABIT_SLOTS * rowH;

  ctx.save();
  rr(ctx, tx, ty, tw, tableH, 12);
  ctx.clip();

  // Header backgrounds
  ctx.fillStyle = C.warm;
  ctx.fillRect(tx, ty, tw, headH);
  for (let d = 0; d < days; d += 1) {
    const cx0 = tx + labelW + d * dayW;
    const wd = getWeekdayIndex(model.year, model.month, d + 1);
    const today = isToday(model, d + 1);
    if (today) {
      ctx.fillStyle = C.ink;
      ctx.fillRect(cx0, ty, dayW, headH);
    } else if (wd === 0 || wd === 6) {
      ctx.fillStyle = '#f1e8da';
      ctx.fillRect(cx0, ty, dayW, headH);
    }
  }
  ctx.fillStyle = C.ink;
  ctx.fillRect(tx, ty, labelW, headH);

  // Row backgrounds and check fills
  for (let r = 0; r < HABIT_SLOTS; r += 1) {
    const rowY = ty + headH + r * rowH;
    ctx.fillStyle = C.card;
    ctx.fillRect(tx, rowY, tw, rowH);
    const habit = model.habits[r];
    for (let d = 0; d < days; d += 1) {
      const cx0 = tx + labelW + d * dayW;
      const wd = getWeekdayIndex(model.year, model.month, d + 1);
      const today = isToday(model, d + 1);
      if (habit.done[d]) {
        ctx.fillStyle = C.coral;
        ctx.fillRect(cx0, rowY, dayW, rowH);
      } else if (today) {
        ctx.fillStyle = '#fff2ec';
        ctx.fillRect(cx0, rowY, dayW, rowH);
      } else if (wd === 0 || wd === 6) {
        ctx.fillStyle = '#fbf6ec';
        ctx.fillRect(cx0, rowY, dayW, rowH);
      }
    }
  }

  // Grid lines
  const tableBottom = ty + tableH;
  ctx.lineWidth = 1;
  for (let d = 0; d < days; d += 1) {
    const lineX = tx + labelW + d * dayW;
    ctx.strokeStyle = 'rgba(28,25,21,0.08)';
    ctx.beginPath();
    ctx.moveTo(lineX, ty);
    ctx.lineTo(lineX, tableBottom);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(28,25,21,0.6)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(tx + labelW, ty);
  ctx.lineTo(tx + labelW, tableBottom);
  ctx.stroke();

  for (let r = 1; r <= HABIT_SLOTS; r += 1) {
    const lineY = ty + headH + (r - 1) * rowH;
    ctx.strokeStyle = r === 1 ? 'rgba(28,25,21,0.62)' : 'rgba(28,25,21,0.07)';
    ctx.lineWidth = r === 1 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, lineY);
    ctx.lineTo(tx + tw, lineY);
    ctx.stroke();
  }

  // Corner label
  useFont(ctx, 13, 800, FONT_DISPLAY, { color: C.card, tracking: -0.2, baseline: 'middle' });
  ctx.fillText('Habits / Days', tx + 14, ty + headH / 2 + 0.5);
  useFont(ctx, 8.5, 500, FONT_MONO, {
    color: 'rgba(255,253,248,0.55)',
    align: 'right',
    tracking: 1.2,
    baseline: 'middle',
  });
  ctx.fillText('10 ROWS', tx + labelW - 12, ty + headH / 2 + 0.5);

  // Day headers
  for (let d = 0; d < days; d += 1) {
    const cx = tx + labelW + (d + 0.5) * dayW;
    const wd = getWeekdayIndex(model.year, model.month, d + 1);
    const today = isToday(model, d + 1);
    const weekend = wd === 0 || wd === 6;
    useFont(ctx, 12.5, 500, FONT_MONO, {
      color: today ? C.card : C.ink,
      align: 'center',
      baseline: 'alphabetic',
    });
    ctx.fillText(String(d + 1), cx, ty + 13.5);
    useFont(ctx, 8.5, 500, FONT_MONO, {
      color: today ? '#ff9b7e' : weekend ? C.coralDeep : C.muted,
      align: 'center',
      baseline: 'alphabetic',
      tracking: 0.5,
    });
    ctx.fillText(WEEKDAY_LETTERS[wd], cx, ty + 24.5);
  }

  // Rows
  for (let r = 0; r < HABIT_SLOTS; r += 1) {
    const rowY = ty + headH + r * rowH;
    const habit = model.habits[r];
    const centerY = rowY + rowH / 2;

    useFont(ctx, 10, 500, FONT_MONO, { color: C.muted2, baseline: 'middle' });
    ctx.fillText(String(r + 1).padStart(2, '0'), tx + 14, centerY + 0.5);

    if (habit.name) {
      useFont(ctx, 15, 600, FONT_BODY, { color: C.ink, baseline: 'middle' });
      ctx.fillText(fitText(ctx, habit.name, labelW - 40 - 62), tx + 40, centerY + 0.5);
    }

    useFont(ctx, 9.5, 500, FONT_MONO, {
      color: habit.active ? C.muted : C.muted2,
      align: 'right',
      baseline: 'middle',
    });
    ctx.fillText(habit.active ? `${habit.count}/${days}` : '—', tx + labelW - 12, centerY + 0.5);

    for (let d = 0; d < days; d += 1) {
      if (!habit.done[d]) continue;
      const cx = tx + labelW + (d + 0.5) * dayW;
      drawCheck(ctx, cx, centerY, 14, C.ink, 2.6);
    }
  }

  ctx.restore();
  strokeRR(ctx, tx, ty, tw, tableH, 12, C.cardStroke, 1.4);
}

/* Sleep card (bottom row) ------------------------------------------- */

export function drawSleepCard(ctx, model) {
  const x = SLEEP_X;
  const y = BOTTOM_TOP;
  const w = SLEEP_W;
  const h = BOTTOM_HEIGHT;
  const stats = model.stats;

  drawCard(ctx, x, y, w, h, 22);
  drawSectionTitle(ctx, '02', 'Sleep', x + 22, y + 32);
  drawPill(ctx, stats.avgSleep === null ? 'No data' : `Avg ${stats.avgSleepLabel} hrs`, x + w - 20, y + 15, {
    height: 27,
    paddingX: 10,
    size: 9.5,
    dot: C.teal,
  });

  ctx.strokeStyle = 'rgba(28,25,21,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 22, y + 45.5);
  ctx.lineTo(x + w - 22, y + 45.5);
  ctx.stroke();

  const bodyTop = y + 58;
  const plotLeft = x + 50;
  const plotRight = x + w - 24;
  const plotTop = bodyTop + 8;
  const plotBottom = bodyTop + 134;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  // Axis grid: 9h at top, 7h at 40%, 5h at 80%, baseline = 4h
  const guides = [
    { hours: 9, y: plotTop },
    { hours: 7, y: plotTop + plotH * 0.4 },
    { hours: 5, y: plotTop + plotH * 0.8 },
  ];
  for (const guide of guides) {
    ctx.strokeStyle = 'rgba(28,25,21,0.085)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, guide.y);
    ctx.lineTo(plotRight, guide.y);
    ctx.stroke();
    useFont(ctx, 9.5, 500, FONT_MONO, { color: C.muted, align: 'right', baseline: 'middle' });
    ctx.fillText(`${guide.hours}h`, x + 40, guide.y);
  }
  ctx.strokeStyle = 'rgba(28,25,21,0.22)';
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  // Nightly bars
  const slotW = plotW / model.days;
  const barW = Math.max(4, Math.min(10, slotW - 3));
  for (let d = 0; d < model.days; d += 1) {
    const cx = plotLeft + (d + 0.5) * slotW;
    const value = model.sleep[d];
    if (!value) {
      fillRR(ctx, cx - barW / 2, plotBottom - 2.5, barW, 2.5, 1.2, 'rgba(28,25,21,0.1)');
      continue;
    }
    const barH = Math.max(8, ((value - 4) / 5) * plotH);
    fillRR(ctx, cx - barW / 2, plotBottom - barH, barW, barH, 3, SLEEP_COLORS[value]);
  }

  useFont(ctx, 9, 500, FONT_MONO, { color: C.muted, baseline: 'alphabetic' });
  ctx.textAlign = 'left';
  ctx.fillText('Day 1', plotLeft, plotBottom + 17);
  ctx.textAlign = 'center';
  ctx.fillText('Day 15', plotLeft + plotW / 2, plotBottom + 17);
  ctx.textAlign = 'right';
  ctx.fillText(`Day ${model.days}`, plotRight, plotBottom + 17);

  // Breakdown rows
  const rowsTop = plotBottom + 34;
  const rowH = 36;
  const nights = stats.nights;
  SLEEP_HOURS.forEach((hours, index) => {
    const centerY = rowsTop + index * rowH + rowH / 2;
    const color = SLEEP_COLORS[hours];
    const count = model.sleepCounts[hours];

    fillRR(ctx, x + 24, centerY - 5, 10, 10, 3, color);
    strokeRR(ctx, x + 24, centerY - 5, 10, 10, 3, 'rgba(28,25,21,0.55)', 1.1);

    useFont(ctx, 14, 700, FONT_BODY, { color: C.ink, baseline: 'middle' });
    ctx.fillText(`${hours} hrs`, x + 44, centerY + 0.5);

    const trackX = x + 112;
    const trackW = w - 112 - 102;
    fillRR(ctx, trackX, centerY - 3, trackW, 6, 3, C.paperDeep);
    if (count > 0 && nights > 0) {
      fillRR(ctx, trackX, centerY - 3, Math.max(6, trackW * (count / nights)), 6, 3, color);
    }

    useFont(ctx, 11, 500, FONT_MONO, { color: C.muted, align: 'right', baseline: 'middle' });
    ctx.fillText(`${count} ${count === 1 ? 'night' : 'nights'}`, x + w - 22, centerY + 0.5);
  });

  // Keep unused imports referenced for tree-shaking clarity in tooling.
  void RIGHT;
  void REPORT_WIDTH;
}
