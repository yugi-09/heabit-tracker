/* ------------------------------------------------------------------
   Minimal PDF writer — wraps one JPEG page in a valid A4 PDF.
   No dependencies: objects, xref table and trailer are assembled by hand.
   ------------------------------------------------------------------ */

/** A4 landscape in PostScript points. */
export const PDF_PAGE = { width: 841.89, height: 595.28 };

const encoder = new TextEncoder();

function ascii(value) {
  return String(value ?? '')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\()]/g, (match) => `\\${match}`);
}

function pdfDate(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(
    d.getUTCHours(),
  )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/**
 * Build a single-page PDF embedding `jpegBytes` (DCTDecode) scaled to A4 landscape.
 * @param {Uint8Array} jpegBytes
 * @param {{ width: number, height: number, title?: string, author?: string, createdAt?: Date }} options
 * @returns {Uint8Array}
 */
export function buildPdfFromJpeg(jpegBytes, options = {}) {
  const image = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
  const width = Number(options.width) || 1684;
  const height = Number(options.height) || 1191;
  const pageW = PDF_PAGE.width.toFixed(2);
  const pageH = PDF_PAGE.height.toFixed(2);

  const chunks = [];
  let length = 0;
  const pushText = (text) => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    length += bytes.length;
  };
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    length += bytes.length;
  };

  const offsets = [];
  const beginObject = (id) => {
    offsets[id] = length;
    pushText(`${id} 0 obj\n`);
  };
  const endObject = () => pushText('endobj\n');

  pushText('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  beginObject(1);
  pushText('<< /Type /Catalog /Pages 2 0 R >>\n');
  endObject();

  beginObject(2);
  pushText('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n');
  endObject();

  beginObject(3);
  pushText(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\n',
  );
  endObject();

  beginObject(4);
  pushText(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`,
  );
  pushBytes(image);
  pushText('\nendstream\n');
  endObject();

  const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  beginObject(5);
  pushText(`<< /Length ${content.length} >>\nstream\n${content}endstream\n`);
  endObject();

  beginObject(6);
  pushText(
    `<< /Title (${ascii(options.title || 'Month progress report')}) ` +
      `/Author (${ascii(options.author || "I'll Do It Now.")}) ` +
      `/Creator (I'll Do It Now. Planner) /Producer (heabit) ` +
      `/CreationDate (${pdfDate(options.createdAt)}) >>\n`,
  );
  endObject();

  const xrefOffset = length;
  pushText('xref\n0 7\n');
  pushText('0000000000 65535 f \n');
  for (let id = 1; id <= 6; id += 1) {
    pushText(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const pdf = new Uint8Array(length);
  let cursor = 0;
  for (const chunk of chunks) {
    pdf.set(chunk, cursor);
    cursor += chunk.length;
  }
  return pdf;
}

/** Convert a canvas to JPEG bytes via the browser encoder. */
export function canvasToJpegBytes(canvas, quality = 0.92) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (typeof canvas.toBlob !== 'function') {
      rejectPromise(new Error('This browser cannot encode the report image.'));
      return;
    }
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          rejectPromise(new Error('The report image could not be encoded.'));
          return;
        }
        try {
          resolvePromise(new Uint8Array(await blob.arrayBuffer()));
        } catch (error) {
          rejectPromise(error);
        }
      },
      'image/jpeg',
      quality,
    );
  });
}

/** Trigger a browser download for raw bytes. */
export function saveBytes(bytes, filename, mimeType = 'application/pdf') {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
