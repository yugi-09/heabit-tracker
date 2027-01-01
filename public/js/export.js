/* ------------------------------------------------------------------
   Export sheet — Apple-style dialog with live report preview,
   one-tap PDF download and a print-ready page.
   ------------------------------------------------------------------ */

import { buildReportModel, reportFileName } from './report-model.js';
import { renderReportCanvas, ensureReportFonts } from './report-canvas.js';
import { REPORT_WIDTH, REPORT_HEIGHT } from './report-draw.js';
import { canvasToJpegBytes, buildPdfFromJpeg, saveBytes } from './pdf.js';

const PDF_SCALE = 2;
const PRINT_SCALE = 1.5;
const PREVIEW_SCALE = 1.25;

function idle() {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => resolve(), { timeout: 240 });
    } else {
      window.setTimeout(resolve, 30);
    }
  });
}

function nextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

/**
 * @param {object} opts
 * @param {HTMLDialogElement} opts.dialog
 * @param {HTMLImageElement} opts.previewImg
 * @param {HTMLElement} opts.previewFrame
 * @param {HTMLElement} opts.titleEl
 * @param {HTMLElement} opts.subEl
 * @param {HTMLElement} opts.fileNameEl
 * @param {HTMLElement} opts.pagesEl
 * @param {HTMLElement} opts.statusEl
 * @param {HTMLButtonElement} opts.closeBtn
 * @param {HTMLButtonElement} opts.downloadBtn
 * @param {HTMLButtonElement} opts.printBtn
 * @param {HTMLImageElement} opts.printImg
 * @param {() => ({ plan: object, user: object, view: { year: number, month: number } } | null)} opts.getSnapshot
 * @param {(message: string, type?: string) => void} [opts.notify]
 */
export function createExporter(opts) {
  const {
    dialog,
    previewImg,
    previewFrame,
    titleEl,
    subEl,
    fileNameEl,
    pagesEl,
    statusEl,
    closeBtn,
    downloadBtn,
    printBtn,
    printImg,
    getSnapshot,
    notify = () => {},
  } = opts;

  let token = 0;
  let busy = false;
  let current = null;
  let assets = null;
  let printKey = '';
  let printUrl = '';
  let printTimer = 0;
  let opener = null;

  function buildCurrent() {
    const snap = getSnapshot();
    if (!snap?.plan || !snap?.view) return null;
    const { plan, user, view } = snap;
    const model = buildReportModel({
      plan,
      user,
      year: view.year,
      month: view.month,
      generatedAt: new Date(),
    });
    return { model, fileName: reportFileName(model) };
  }

  function setStatus(message, tone = 'neutral') {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.dataset.tone = tone;
  }

  function setBusy(next) {
    busy = next;
    const disabled = next || !current || previewFrame.dataset.state !== 'ready';
    downloadBtn.disabled = disabled;
    printBtn.disabled = disabled;
    dialog.dataset.busy = String(next);
  }

  function getPdfAsset() {
    if (!current) return Promise.reject(new Error('No report to export.'));
    if (!assets) assets = { pdfPromise: null, printUrl: '' };
    if (!assets.pdfPromise) {
      const { model } = current;
      const bucket = assets;
      const promise = (async () => {
        const canvas = renderReportCanvas(model, { scale: PDF_SCALE });
        const bytes = await canvasToJpegBytes(canvas, 0.93);
        return { bytes, width: canvas.width, height: canvas.height };
      })();
      bucket.pdfPromise = promise;
      // Let a failed render be retried on the next click instead of caching the error.
      promise.catch(() => {
        if (assets === bucket && bucket.pdfPromise === promise) bucket.pdfPromise = null;
      });
    }
    return assets.pdfPromise;
  }

  async function loadPreview(loadToken) {
    const item = current;
    if (!item) return;
    previewFrame.dataset.state = 'loading';
    previewFrame.classList.add('is-loading');
    setStatus('Rendering your progress sheet…');
    setBusy(false);

    try {
      await ensureReportFonts();
      await nextFrame();
      if (loadToken !== token || !dialog.open) return;

      const canvas = renderReportCanvas(item.model, { scale: PREVIEW_SCALE });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      previewImg.src = dataUrl;
      previewImg.alt = `Preview of the ${item.model.label} month progress report`;
      try {
        await previewImg.decode();
      } catch {
        /* decode() can reject if the dialog closed mid-load; src is still usable. */
      }
      if (loadToken !== token) return;

      previewFrame.dataset.state = 'ready';
      previewFrame.classList.remove('is-loading');
      setStatus('Ready to download or print.', 'ready');
      setBusy(false);

      // Warm the PDF asset while the sheet is open so the download feels instant.
      void idle().then(() => {
        if (loadToken === token) getPdfAsset().catch(() => {});
      });
    } catch {
      if (loadToken !== token) return;
      previewFrame.dataset.state = 'error';
      previewFrame.classList.remove('is-loading');
      setStatus('The preview could not be rendered. Printing still works.', 'error');
    }
  }

  async function handleDownload() {
    if (!current || busy) return;
    const startToken = token;
    const item = current;
    setBusy(true);
    setStatus('Building your one-page PDF…');
    try {
      const asset = await getPdfAsset();
      if (startToken !== token) return;
      const { bytes, width, height } = asset;
      const pdf = buildPdfFromJpeg(bytes, {
        width,
        height,
        title: `${item.model.label} — Month progress`,
        author: item.model.name || "I'll Do It Now.",
        createdAt: item.model.generatedAt,
      });
      saveBytes(pdf, item.fileName, 'application/pdf');
      setStatus(`Saved ${item.fileName} to your downloads.`, 'success');
      notify(`Downloaded ${item.fileName}`, 'success');
      setBusy(false);
    } catch {
      if (startToken !== token) return;
      setStatus('We could not build the PDF. Try Print instead.', 'error');
      notify('We could not build the PDF. Please try Print instead.', 'error');
      setBusy(false);
    }
  }

  function ensurePrintImage(force = false) {
    const item = buildCurrent();
    if (!item) return '';
    const key = `${item.fileName}|${JSON.stringify(item.model.stats)}|${JSON.stringify(
      item.model.habits,
    )}|${JSON.stringify(item.model.sleep)}|${JSON.stringify(item.model.goals)}|${
      item.model.notes
    }|${item.model.name}|${item.model.focus}`;
    if (!force && key === printKey && printUrl) return printUrl;

    const canvas = renderReportCanvas(item.model, { scale: PRINT_SCALE });
    const url = canvas.toDataURL('image/jpeg', 0.93);
    printKey = key;
    printUrl = url;
    printImg.src = url;
    printImg.alt = `${item.model.label} month progress report`;
    return url;
  }

  async function handlePrint() {
    if (!current || busy) return;
    const startToken = token;
    setBusy(true);
    setStatus('Preparing a print-ready page…');
    try {
      await ensureReportFonts();
      if (startToken !== token) return;
      ensurePrintImage(true);
      try {
        await printImg.decode();
      } catch {
        /* ignore decode timing issues */
      }
      if (document.fonts?.ready) await document.fonts.ready;
      if (startToken !== token) return;
      setStatus('Opening the print dialog…');
      setBusy(false);
      window.print();
      if (startToken === token) {
        setStatus('Print dialog closed. You can download the PDF too.', 'ready');
      }
    } catch {
      if (startToken !== token) return;
      setBusy(false);
      setStatus('Printing is not available in this browser. Download the PDF instead.', 'error');
    }
  }

  async function open() {
    const item = buildCurrent();
    if (!item) return;
    token += 1;
    current = item;
    assets = null;

    const { model, fileName } = item;
    titleEl.textContent = `Take ${model.label} with you`;
    subEl.textContent =
      'One page, ready for paper or your files. It captures everything on this month’s sheet.';
    fileNameEl.textContent = fileName;
    fileNameEl.title = fileName;
    if (pagesEl) pagesEl.textContent = '1 page';
    previewFrame.dataset.state = 'loading';
    previewFrame.classList.add('is-loading');
    previewImg.removeAttribute('src');
    previewImg.alt = '';
    downloadBtn.disabled = true;
    printBtn.disabled = true;
    dialog.dataset.busy = 'false';

    if (!dialog.open) {
      const active = document.activeElement;
      opener =
        active instanceof HTMLElement && active !== document.body && !dialog.contains(active)
          ? active
          : null;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    document.documentElement.classList.add('has-sheet');
    void loadPreview(token);
  }

  function close() {
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else {
        dialog.removeAttribute('open');
        dialog.dispatchEvent(new Event('close'));
      }
    }
  }

  /* Wiring ---------------------------------------------------------- */

  closeBtn.addEventListener('click', close);

  dialog.addEventListener('click', (event) => {
    // The dialog element itself only receives clicks on the backdrop.
    if (event.target === dialog) close();
  });

  dialog.addEventListener('close', () => {
    token += 1;
    busy = false;
    dialog.dataset.busy = 'false';
    document.documentElement.classList.remove('has-sheet');
    previewFrame.classList.remove('is-loading');
    // Native <dialog> restores focus to the opener; this covers programmatic opens too.
    const active = document.activeElement;
    if (opener && opener.isConnected && (!active || active === document.body)) {
      opener.focus({ preventScroll: true });
    }
    opener = null;
  });

  dialog.addEventListener('cancel', () => {
    // Native Esc closes the dialog; the close event cleans up.
  });

  downloadBtn.addEventListener('click', () => {
    void handleDownload();
  });

  printBtn.addEventListener('click', () => {
    void handlePrint();
  });

  window.addEventListener('beforeprint', () => {
    // Ctrl/Cmd+P can fire while the sheet is closed; make sure the print-only
    // image reflects the latest edits before the browser snapshots the page.
    // (After handlePrint's forced refresh this is a cache hit, so the image
    // the browser is about to print stays decoded and stable.)
    try {
      ensurePrintImage(false);
    } catch {
      /* ignore */
    }
  });

  return {
    open,
    close,
    isOpen: () => dialog.open,
    /**
     * Refresh the print-only sheet in the background after the plan changes.
     * Debounced so rapid edits (typing notes, ticking boxes) render once.
     */
    schedulePrintRefresh() {
      window.clearTimeout(printTimer);
      printTimer = window.setTimeout(() => {
        printTimer = 0;
        if (dialog.open) return;
        const run = () => {
          if (dialog.open) return;
          try {
            ensurePrintImage();
          } catch {
            /* ignore */
          }
        };
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(run, { timeout: 1200 });
        } else {
          run();
        }
      }, 650);
    },
    ensurePrintImage,
  };
}

export { REPORT_WIDTH, REPORT_HEIGHT };
