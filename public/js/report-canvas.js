/* ------------------------------------------------------------------
   Report canvas — composes the full A4-landscape progress sheet
   ------------------------------------------------------------------ */

import {
  REPORT_WIDTH,
  REPORT_HEIGHT,
  PAD,
  INNER_W,
  RIGHT,
  C,
  FONT_DISPLAY,
  FONT_BODY,
  FONT_MONO,
  useFont,
  label,
  fillRR,
  strokeRR,
  drawCard,
  drawCheck,
  fitText,
  wrapText,
  ellipsizeLine,
  drawPill,
  drawHeader,
  drawStats,
} from './report-draw.js';
import {
  BOTTOM_TOP,
  BOTTOM_HEIGHT,
  NOTES_X,
  NOTES_W,
  GOALS_X,
  GOALS_W,
  drawHabits,
  drawSleepCard,
} from './report-tables.js';
import { MAX_GOAL_SLOTS } from './calendar.js';

/* Notes card -------------------------------------------------------- */

function drawNotes(ctx, model) {
  const x = NOTES_X;
  const y = BOTTOM_TOP;
  const w = NOTES_W;
  const h = BOTTOM_HEIGHT;

  drawCard(ctx, x, y, w, h, 22);

  // Section title
  useFont(ctx, 10.5, 500, FONT_MONO, { color: C.coralDeep, tracking: 0.8 });
  ctx.fillText('03', x + 24, y + 31);
  useFont(ctx, 20, 800, FONT_DISPLAY, { tracking: -0.6 });
  ctx.fillText('Notes', x + 46, y + 32);
  useFont(ctx, 11, 500, FONT_MONO, { color: C.muted, align: 'right', tracking: 0.4 });
  ctx.fillText(`${model.notes.length.toLocaleString('en-US')} chars`, x + w - 24, y + 31);

  ctx.strokeStyle = 'rgba(28,25,21,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 24, y + 45.5);
  ctx.lineTo(x + w - 24, y + 45.5);
  ctx.stroke();

  // Writing area
  const left = x + 26;
  const right = x + w - 24;
  const maxW = right - left;
  const lineH = 27;
  const bodyTop = y + 66;
  const bodyBottom = y + h - 22;
  const maxLines = Math.floor((bodyBottom - bodyTop) / lineH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, bodyTop - 4, maxW, bodyBottom - bodyTop + 8);
  ctx.clip();

  // Ruled lines
  for (let i = 0; i <= maxLines; i += 1) {
    const lineY = bodyTop + i * lineH - 2;
    ctx.strokeStyle = 'rgba(28,25,21,0.075)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, lineY + 0.5);
    ctx.lineTo(right, lineY + 0.5);
    ctx.stroke();
  }

  const notes = model.notes.replace(/\r\n?/g, '\n').trimEnd();
  if (!notes.trim()) {
    useFont(ctx, 14, 500, FONT_BODY, { color: C.muted2, style: 'italic' });
    ctx.fillText('What do you want to remember about this month?', left, bodyTop + 22);
  } else {
    useFont(ctx, 14.5, 500, FONT_BODY, { color: C.ink });
    const lines = wrapText(ctx, notes, maxW);
    const clipped = lines.length > maxLines;
    const visible = clipped ? lines.slice(0, maxLines) : lines;
    visible.forEach((line, index) => {
      let out = line;
      if (clipped && index === visible.length - 1) out = ellipsizeLine(ctx, line, maxW);
      if (out) ctx.fillText(out, left, bodyTop + 17 + index * lineH);
    });
  }
  ctx.restore();
}

/* Goals card -------------------------------------------------------- */

function wrapGoalLines(ctx, text, maxWidth) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (ctx.measureText(line).width > maxWidth) {
      // Break an unbreakable string (URL, long word) into chunks.
      let chunk = '';
      for (const ch of line) {
        if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const GOAL_FONTS = [14.5, 14, 13.5, 13, 12.5, 12, 11.5, 11];
const GOAL_MAX_GAPS = { 4: 44, 5: 36, 6: 28, 7: 18, 8: 10 };

/**
 * Pick the largest type size at which every goal (up to 8, each up to 160
 * characters) fits inside the card without dropping a single row.
 */
function layoutGoals(ctx, entries, listLeft, listRight, height) {
  const count = entries.length;
  let last = null;
  for (let f = 0; f < GOAL_FONTS.length; f += 1) {
    const font = GOAL_FONTS[f];
    const lineH = Math.round(font * 1.26 * 10) / 10;
    const boxSize = Math.max(15, Math.round(font * 1.45));
    const textX = listLeft + boxSize + 10;
    const maxTextW = listRight - textX;
    useFont(ctx, font, 500, FONT_BODY);
    const wrapped = entries.map((goal) =>
      goal.placeholder ? [''] : wrapGoalLines(ctx, goal.text, maxTextW),
    );
    const textHeight = wrapped.reduce((sum, lines) => sum + lines.length * lineH, 0);
    const gapAvailable = count > 1 ? (height - textHeight) / (count - 1) : 0;
    const maxGap = GOAL_MAX_GAPS[count] ?? 12;
    const candidate = {
      font,
      lineH,
      boxSize,
      textX,
      maxTextW,
      wrapped,
      textHeight,
      gap: Math.max(1.5, Math.min(gapAvailable, maxGap)),
      fits: gapAvailable >= 1.5 || font === GOAL_FONTS[GOAL_FONTS.length - 1],
    };
    last = candidate;
    if (candidate.fits) return candidate;
  }
  return last;
}

function drawGoals(ctx, model) {
  const x = GOALS_X;
  const y = BOTTOM_TOP;
  const w = GOALS_W;
  const h = BOTTOM_HEIGHT;

  drawCard(ctx, x, y, w, h, 22);

  useFont(ctx, 10.5, 500, FONT_MONO, { color: C.coralDeep, tracking: 0.8 });
  ctx.fillText('04', x + 22, y + 31);
  useFont(ctx, 20, 800, FONT_DISPLAY, { tracking: -0.6 });
  ctx.fillText('Monthly goals', x + 44, y + 32);
  drawPill(ctx, `${model.stats.goalsDone} / ${model.stats.activeGoalCount} done`, x + w - 20, y + 15, {
    height: 27,
    paddingX: 10,
    size: 9.5,
    dot: C.coral,
  });

  ctx.strokeStyle = 'rgba(28,25,21,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 22, y + 45.5);
  ctx.lineTo(x + w - 22, y + 45.5);
  ctx.stroke();

  const listLeft = x + 24;
  const listRight = x + w - 22;
  const bodyTop = y + 54;
  const bodyBottom = y + h - 10;
  const rows = model.goals.slice(0, MAX_GOAL_SLOTS);
  const placeholders = Math.max(0, 4 - rows.length);
  const entries = [
    ...rows.map((goal) => ({ ...goal, placeholder: false })),
    ...Array.from({ length: Math.min(placeholders, 4) }, () => ({
      text: '',
      done: false,
      placeholder: true,
    })),
  ];

  const layout = layoutGoals(ctx, entries, listLeft, listRight, bodyBottom - bodyTop);
  const { lineH, boxSize, textX, maxTextW, wrapped } = layout;

  ctx.save();
  ctx.beginPath();
  ctx.rect(listLeft - 2, bodyTop - 2, listRight - listLeft + 4, bodyBottom - bodyTop + 4);
  ctx.clip();

  let cursorY = bodyTop + 1;

  for (let i = 0; i < entries.length; i += 1) {
    const goal = entries[i];
    const lines = wrapped[i];

    // Checkbox — centred on the first line of the goal.
    const boxX = listLeft;
    const boxY = cursorY + (lineH - boxSize) / 2;
    if (goal.done) {
      fillRR(ctx, boxX, boxY, boxSize, boxSize, Math.max(4, boxSize * 0.28), C.coral);
      strokeRR(ctx, boxX, boxY, boxSize, boxSize, Math.max(4, boxSize * 0.28), 'rgba(28,25,21,0.85)', 1.4);
      drawCheck(ctx, boxX + boxSize / 2, boxY + boxSize / 2, boxSize * 0.62, C.ink, 2.5);
    } else {
      fillRR(ctx, boxX, boxY, boxSize, boxSize, Math.max(4, boxSize * 0.28), '#fffefa');
      strokeRR(ctx, boxX, boxY, boxSize, boxSize, Math.max(4, boxSize * 0.28), 'rgba(28,25,21,0.62)', 1.4);
    }

    if (goal.placeholder) {
      useFont(ctx, layout.font, 500, FONT_BODY, {
        color: C.muted2,
        style: 'italic',
        baseline: 'middle',
      });
      ctx.fillText('Add a goal…', textX, cursorY + lineH / 2 + 0.5);
    } else {
      useFont(ctx, layout.font, goal.done ? 500 : 600, FONT_BODY, {
        color: goal.done ? C.muted : C.ink,
        baseline: 'middle',
      });
      lines.forEach((line, lineIndex) => {
        const isLast = lineIndex === lines.length - 1;
        const out =
          isLast && line.length > 0 && ctx.measureText(line).width > maxTextW
            ? ellipsizeLine(ctx, line, maxTextW)
            : line;
        const ly = cursorY + lineIndex * lineH + lineH / 2 + 0.5;
        ctx.fillText(out, textX, ly);
        if (goal.done) {
          const tw = ctx.measureText(out).width;
          ctx.strokeStyle = 'rgba(28,25,21,0.4)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(textX, ly + 0.5);
          ctx.lineTo(textX + tw, ly + 0.5);
          ctx.stroke();
        }
      });
    }

    const blockBottom = cursorY + lines.length * lineH;

    // Hairline divider in the middle of the gap between goals.
    if (i < entries.length - 1 && layout.gap >= 7) {
      const lineY = blockBottom + layout.gap / 2;
      if (lineY < bodyBottom - 3) {
        ctx.strokeStyle = 'rgba(28,25,21,0.075)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(listLeft, lineY);
        ctx.lineTo(listRight, lineY);
        ctx.stroke();
      }
    }

    cursorY = blockBottom + layout.gap;
  }

  ctx.restore();

  if (model.goals.length === 0) {
    useFont(ctx, 11, 500, FONT_MONO, { color: C.muted, tracking: 0.2 });
    ctx.fillText('No goals set for this month yet.', listLeft, y + h - 22);
  }
}

/* Footer ------------------------------------------------------------ */

function drawFooter(ctx, model) {
  const baseline = REPORT_HEIGHT - 28;
  useFont(ctx, 12.5, 800, FONT_DISPLAY, { color: C.inkSoft, tracking: 0.2 });
  ctx.fillText("I'LL DO IT NOW.", PAD, baseline);
  const brandW = ctx.measureText("I'LL DO IT NOW.").width;
  useFont(ctx, 12, 500, FONT_BODY, { color: C.muted });
  ctx.fillText('·  Small steps, every single day.', PAD + brandW + 8, baseline);

  useFont(ctx, 10.5, 500, FONT_MONO, { color: C.muted, align: 'right', tracking: 0.5 });
  ctx.fillText(
    `${model.label.toUpperCase()}  ·  MONTH PROGRESS REPORT  ·  PAGE 1 / 1`,
    RIGHT,
    baseline,
  );
}

/* Paper background -------------------------------------------------- */

function drawPaper(ctx) {
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, REPORT_WIDTH, REPORT_HEIGHT);

  // Soft warm glow in the top-left, like light falling on a desk.
  const glow = ctx.createRadialGradient(120, 40, 10, 120, 40, 760);
  glow.addColorStop(0, 'rgba(255, 252, 244, 0.85)');
  glow.addColorStop(1, 'rgba(255, 252, 244, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, REPORT_WIDTH, 620);

  // Fine dot grid, echoing the dashboard shell.
  ctx.fillStyle = 'rgba(28, 25, 21, 0.065)';
  const step = 28;
  for (let y = 14; y < REPORT_HEIGHT; y += step) {
    for (let x = 14; x < REPORT_WIDTH; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/* Compose ----------------------------------------------------------- */

/**
 * Draw the whole month progress report onto a 2D canvas context sized
 * 1684 × 1191 (A4 landscape at 2× of 842 × 596).
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<import('./report-model.js').buildReportModel>} model
 */
export function drawReport(ctx, model) {
  ctx.save();
  drawPaper(ctx);
  drawHeader(ctx, model);
  drawStats(ctx, model);
  drawHabits(ctx, model);
  drawSleepCard(ctx, model);
  drawNotes(ctx, model);
  drawGoals(ctx, model);
  drawFooter(ctx, model);
  ctx.restore();
}

/** Render the model to a fresh canvas and return it. */
export function renderReportCanvas(model, { scale = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(REPORT_WIDTH * scale);
  canvas.height = Math.round(REPORT_HEIGHT * scale);
  const ctx = canvas.getContext('2d');
  if (scale !== 1) ctx.scale(scale, scale);
  drawReport(ctx, model);
  return canvas;
}

/** Wait for the self-hosted fonts so canvas text measures and draws accurately. */
export async function ensureReportFonts() {
  if (!document.fonts?.load) return;
  const wanted = [
    '800 64px "Bricolage Grotesque"',
    '700 20px "Bricolage Grotesque"',
    '500 15px "DM Sans"',
    '600 15px "DM Sans"',
    '500 10px "DM Mono"',
  ];
  try {
    await Promise.all(wanted.map((font) => document.fonts.load(font)));
    await document.fonts.ready;
  } catch {
    /* Fall back to system fonts if the Font Loading API refuses. */
  }
}

export { INNER_W };
