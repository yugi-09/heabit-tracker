/* ------------------------------------------------------------------
   Report canvas — shared drawing helpers, header and stat tiles
   ------------------------------------------------------------------ */

export const REPORT_WIDTH = 1684;
export const REPORT_HEIGHT = 1191;
export const PAD = 56;
export const INNER_W = REPORT_WIDTH - PAD * 2;
export const RIGHT = REPORT_WIDTH - PAD;

export const C = {
  paper: '#f6f1e7',
  paperDeep: '#ece4d6',
  card: '#fffdf8',
  warm: '#f8f2e7',
  ink: '#1b1814',
  inkSoft: '#38322b',
  muted: '#6c6357',
  muted2: '#7c7264',
  coral: '#ff5c35',
  coralDeep: '#d9431e',
  coralSoft: '#ffe3d8',
  yellow: '#f6c445',
  gold: '#e0a51e',
  goldSoft: '#fbf0cc',
  teal: '#1f6f63',
  tealDeep: '#17574e',
  tealSoft: '#dcefe9',
  cardStroke: 'rgba(28,25,21,0.82)',
  line: 'rgba(28,25,21,0.11)',
  lineSoft: 'rgba(28,25,21,0.075)',
};

export const SLEEP_COLORS = {
  9: '#1f6f63',
  8: '#4f9a8b',
  7: '#f6c445',
  6: '#e98b4f',
  5: '#d4614f',
};

export const FONT_DISPLAY = '"Bricolage Grotesque", "Segoe UI", sans-serif';
export const FONT_BODY = '"DM Sans", "Segoe UI", sans-serif';
export const FONT_MONO = '"DM Mono", "Consolas", monospace';

/* Typography & primitives ------------------------------------------- */

export function useFont(ctx, size, weight, family = FONT_BODY, opts = {}) {
  const {
    color = C.ink,
    align = 'left',
    baseline = 'alphabetic',
    tracking = 0,
    style = '',
  } = opts;
  ctx.font = `${style ? `${style} ` : ''}${weight} ${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if ('letterSpacing' in ctx) ctx.letterSpacing = tracking ? `${tracking}px` : '0px';
  return ctx;
}

export function label(ctx, str, x, y, opts = {}) {
  useFont(ctx, 10.5, 500, FONT_MONO, {
    tracking: 1.5,
    color: C.muted,
    baseline: 'alphabetic',
    ...opts,
  });
  ctx.fillText(String(str).toUpperCase(), x, y);
}

export function rr(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fillRR(ctx, x, y, w, h, r, fill) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeRR(ctx, x, y, w, h, r, stroke, lineWidth = 1.4) {
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function drawCard(ctx, x, y, w, h, r = 20) {
  ctx.save();
  ctx.shadowColor = 'rgba(28, 25, 21, 0.09)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  fillRR(ctx, x, y, w, h, r, C.card);
  ctx.restore();
  strokeRR(ctx, x, y, w, h, r, C.cardStroke, 1.4);
}

export function drawDot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawCheck(ctx, cx, cy, size, color = C.ink, lineWidth = 2.6) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.44, cy + size * 0.02);
  ctx.lineTo(cx - size * 0.12, cy + size * 0.34);
  ctx.lineTo(cx + size * 0.46, cy - size * 0.34);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawBrandMark(ctx, x, y, size = 40) {
  ctx.save();
  ctx.shadowColor = 'rgba(217, 67, 30, 0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
  gradient.addColorStop(0, '#ff7d58');
  gradient.addColorStop(1, '#ff5733');
  fillRR(ctx, x, y, size, size, size * 0.3, gradient);
  ctx.restore();
  strokeRR(ctx, x, y, size, size, size * 0.3, 'rgba(28, 25, 21, 0.88)', 1.4);
  drawCheck(ctx, x + size / 2, y + size / 2, size * 0.48, C.ink, 3.1);
}

/* Text fitting ------------------------------------------------------ */

export function fitText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let low = 0;
  let high = str.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(str.slice(0, mid) + ellipsis).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${str.slice(0, low).trimEnd()}${ellipsis}` : ellipsis;
}

function breakLongWord(ctx, word, maxWidth) {
  const pieces = [];
  let current = '';
  for (const ch of word) {
    if (current && ctx.measureText(current + ch).width > maxWidth) {
      pieces.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/** Wrap text to `maxWidth`, preserving blank lines between paragraphs. */
export function wrapText(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n');

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === '') {
      if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
      continue;
    }
    const words = paragraph.trim().split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      if (ctx.measureText(word).width > maxWidth) {
        const pieces = breakLongWord(ctx, word, maxWidth);
        for (let i = 0; i < pieces.length - 1; i += 1) lines.push(pieces[i]);
        line = pieces[pieces.length - 1] || '';
      } else {
        line = word;
      }
    }
    if (line) lines.push(line);
  }

  while (lines.length > 0 && lines[0] === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function ellipsizeLine(ctx, line, maxWidth) {
  const ellipsis = '…';
  let result = line;
  while (result.length > 0 && ctx.measureText(`${result.trimEnd()}${ellipsis}`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result.trimEnd()}${ellipsis}`;
}

/* Pills & legends --------------------------------------------------- */

export function drawPill(ctx, text, rightX, y, opts = {}) {
  const {
    height = 28,
    paddingX = 12,
    bg = C.card,
    stroke = 'rgba(28,25,21,0.16)',
    color = C.ink,
    dot = C.coral,
    tracking = 1.3,
    size = 10.5,
  } = opts;
  useFont(ctx, size, 500, FONT_MONO, { tracking });
  const str = String(text).toUpperCase();
  const textW = ctx.measureText(str).width;
  const dotW = dot ? 13 : 0;
  const w = paddingX * 2 + dotW + textW;
  const x = rightX - w;
  fillRR(ctx, x, y, w, height, height / 2, bg);
  if (stroke) strokeRR(ctx, x, y, w, height, height / 2, stroke, 1.2);
  let textX = x + paddingX;
  if (dot) {
    drawDot(ctx, textX + 3.5, y + height / 2, 3.5, dot);
    textX += dotW;
  }
  useFont(ctx, size, 500, FONT_MONO, {
    color,
    tracking,
    align: 'left',
    baseline: 'middle',
  });
  ctx.fillText(str, textX, y + height / 2 + 0.5);
  return { x, y, w, h: height };
}

function drawLegend(ctx, items, rightX, centerY) {
  useFont(ctx, 12, 600, FONT_BODY, { color: C.muted });
  const widths = items.map((item) => 13 + 6 + ctx.measureText(item.label).width);
  const gap = 16;
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (items.length - 1);
  let x = rightX - total;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    fillRR(ctx, x, centerY - 6, 12, 12, 3, item.fill);
    strokeRR(ctx, x, centerY - 6, 12, 12, 3, 'rgba(28,25,21,0.3)', 1.1);
    useFont(ctx, 12, 600, FONT_BODY, { color: C.muted, baseline: 'middle' });
    ctx.fillText(item.label, x + 19, centerY + 0.5);
    x += widths[i] + gap;
  }
}

/* Header ------------------------------------------------------------ */

export function drawHeader(ctx, model) {
  drawBrandMark(ctx, PAD, 42, 40);

  useFont(ctx, 20, 800, FONT_DISPLAY, { tracking: -0.2 });
  ctx.fillText("I'LL DO IT NOW.", PAD + 52, 60);
  label(ctx, 'Monthly habit planner', PAD + 53, 78, { size: 9.5, tracking: 1.7 });

  const pill = drawPill(ctx, 'Month progress', RIGHT, 42, {
    height: 30,
    paddingX: 13,
    bg: C.card,
    stroke: 'rgba(28,25,21,0.16)',
    dot: C.coral,
  });
  // Sits on the same line as the pill so it never collides with the name/focus labels.
  useFont(ctx, 11, 500, FONT_MONO, { color: C.muted, align: 'right', tracking: 0.6 });
  ctx.fillText(`Generated ${model.generatedLabel}`, pill.x - 14, 61);

  useFont(ctx, 64, 800, FONT_DISPLAY, { tracking: -3.4 });
  ctx.fillText(model.label, PAD - 2, 140);
  useFont(ctx, 14, 500, FONT_BODY, { color: C.muted });
  ctx.fillText(model.meta, PAD, 165);

  // Name & focus blocks, right aligned
  drawMetaBlock(ctx, 'Focus', model.focus || '—', RIGHT, 100, Boolean(model.focus));
  const focusWidth = measureMetaWidth(ctx, model.focus || '—', Boolean(model.focus));
  const dividerX = RIGHT - focusWidth - 26;
  ctx.strokeStyle = 'rgba(28,25,21,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(dividerX, 96);
  ctx.lineTo(dividerX, 148);
  ctx.stroke();
  drawMetaBlock(ctx, 'Name', model.name || '—', dividerX - 24, 100, Boolean(model.name));
}

function measureMetaWidth(ctx, value, filled) {
  useFont(ctx, 23, 800, FONT_DISPLAY, { tracking: -0.4 });
  return Math.min(260, ctx.measureText(value).width);
}

function drawMetaBlock(ctx, title, value, rightX, labelY, filled) {
  useFont(ctx, 9.5, 500, FONT_MONO, { color: C.muted, align: 'right', tracking: 1.5 });
  ctx.fillText(title.toUpperCase(), rightX, labelY);
  useFont(ctx, 23, 800, FONT_DISPLAY, {
    color: filled ? C.ink : C.muted2,
    align: 'right',
    tracking: -0.4,
  });
  ctx.fillText(fitText(ctx, value, 260), rightX, labelY + 28);
}

/* Stats ------------------------------------------------------------- */

export function drawStats(ctx, model) {
  const gap = 14;
  const top = 188;
  const height = 128;
  const width = (INNER_W - gap * 3) / 4;
  const stats = model.stats;

  // 1 — Consistency
  let x = PAD;
  drawCard(ctx, x, top, width, height, 22);
  drawStatLabel(ctx, 'Consistency', x + 22, top + 28, C.coral);
  const ringX = x + 62;
  const ringY = top + 80;
  ctx.beginPath();
  ctx.arc(ringX, ringY, 33, 0, Math.PI * 2);
  ctx.strokeStyle = C.paperDeep;
  ctx.lineWidth = 8;
  ctx.stroke();
  if (stats.consistency > 0) {
    ctx.beginPath();
    ctx.arc(
      ringX,
      ringY,
      33,
      -Math.PI / 2,
      -Math.PI / 2 + (Math.PI * 2 * stats.consistency) / 100,
    );
    ctx.strokeStyle = C.coral;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  useFont(ctx, 21, 800, FONT_DISPLAY, { align: 'center', baseline: 'middle', tracking: -0.6 });
  ctx.fillText(`${stats.consistency}%`, ringX, ringY + 1.5);

  const tx = x + 116;
  useFont(ctx, 34, 800, FONT_DISPLAY, { baseline: 'alphabetic', tracking: -1.4 });
  ctx.fillText(String(stats.done), tx, top + 82);
  const doneW = ctx.measureText(String(stats.done)).width;
  useFont(ctx, 15, 500, FONT_MONO, { color: C.muted });
  ctx.fillText(`/ ${stats.possible}`, tx + doneW + 7, top + 81);
  useFont(ctx, 13, 500, FONT_BODY, { color: C.muted });
  ctx.fillText('check-ins done', tx, top + 103);

  // 2 — Active habits
  x = PAD + (width + gap);
  drawCard(ctx, x, top, width, height, 22);
  drawStatLabel(ctx, 'Active habits', x + 22, top + 28, C.gold);
  drawBigValue(ctx, String(stats.activeHabitCount), '/ 10', x + 22, top + 84);
  drawPips(ctx, x + 22, top + 98, width - 44, stats.activeHabitCount, 10, C.gold);
  useFont(ctx, 12.5, 500, FONT_BODY, { color: C.muted });
  ctx.fillText(
    stats.activeHabitCount === 0
      ? 'No habits in play yet'
      : `${stats.activeHabitCount} of 10 slots in use`,
    x + 22,
    top + 117,
  );

  // 3 — Goals hit
  x = PAD + (width + gap) * 2;
  drawCard(ctx, x, top, width, height, 22);
  drawStatLabel(ctx, 'Goals hit', x + 22, top + 28, C.ink);
  drawBigValue(ctx, String(stats.goalsDone), `/ ${stats.activeGoalCount}`, x + 22, top + 84);
  useFont(ctx, 13, 500, FONT_MONO, { color: C.muted, align: 'right' });
  ctx.fillText(`${stats.goalPercent}%`, x + width - 22, top + 82);
  drawBar(ctx, x + 22, top + 98, width - 44, 7, stats.goalPercent / 100, C.ink);
  useFont(ctx, 12.5, 500, FONT_BODY, { color: C.muted });
  const goalsLeft = Math.max(0, stats.activeGoalCount - stats.goalsDone);
  ctx.fillText(
    stats.activeGoalCount === 0
      ? 'No goals set for this month'
      : goalsLeft === 0
        ? 'Every goal ticked off'
        : `${goalsLeft} goal${goalsLeft === 1 ? '' : 's'} to go`,
    x + 22,
    top + 121,
  );

  // 4 — Average sleep
  x = PAD + (width + gap) * 3;
  drawCard(ctx, x, top, width, height, 22);
  drawStatLabel(ctx, 'Avg. sleep', x + 22, top + 28, C.teal);
  drawBigValue(
    ctx,
    stats.avgSleep === null ? '—' : stats.avgSleepLabel,
    stats.avgSleep === null ? '' : 'hrs',
    x + 22,
    top + 84,
  );
  drawBar(ctx, x + 22, top + 98, width - 44, 7, stats.avgSleepPercent / 100, C.teal);
  useFont(ctx, 12.5, 500, FONT_BODY, { color: C.muted });
  ctx.fillText(
    stats.nights === 0
      ? 'No nights logged yet'
      : `${stats.nights} of ${model.days} nights logged`,
    x + 22,
    top + 117,
  );
}

function drawStatLabel(ctx, text, x, y, dotColor) {
  drawDot(ctx, x + 4, y - 3.5, 4, dotColor);
  label(ctx, text, x + 15, y, { tracking: 1.5 });
}

function drawBigValue(ctx, value, suffix, x, baseline) {
  useFont(ctx, 46, 800, FONT_DISPLAY, { tracking: -2 });
  ctx.fillText(value, x, baseline);
  const valueW = ctx.measureText(value).width;
  if (suffix) {
    useFont(ctx, 15, 500, FONT_MONO, { color: C.muted });
    ctx.fillText(suffix, x + valueW + 8, baseline - 4);
  }
}

function drawPips(ctx, x, y, width, active, total, color) {
  const gap = 6;
  const pipW = (width - gap * (total - 1)) / total;
  for (let i = 0; i < total; i += 1) {
    fillRR(ctx, x + i * (pipW + gap), y, pipW, 6, 3, i < active ? color : C.paperDeep);
  }
}

function drawBar(ctx, x, y, width, height, ratio, color) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  fillRR(ctx, x, y, width, height, height / 2, C.paperDeep);
  if (clamped > 0) {
    fillRR(ctx, x, y, Math.max(height, width * clamped), height, height / 2, color);
  }
}
