// Minimal, dependency-free PDF writer for plain text (US Letter, Helvetica).
// Builds valid PDF 1.4 bytes by hand: no external library, no build step —
// same philosophy as lib/docx.js. Good enough for a one-or-two-page cover
// letter; not a general-purpose PDF engine.

const PDF_PAGE_W = 612; // US Letter, points
const PDF_PAGE_H = 792;
const PDF_MARGIN = 72; // 1 inch
const PDF_FONT_SIZE = 11;
const PDF_LINE_HEIGHT = 15;
const PDF_MAX_WIDTH = PDF_PAGE_W - PDF_MARGIN * 2;
const PDF_TOP_Y = PDF_PAGE_H - PDF_MARGIN - PDF_FONT_SIZE;
const PDF_BOTTOM_Y = PDF_MARGIN;

// Approximate Helvetica glyph widths (1/1000 em), bucketed and biased
// slightly wide so word-wrap never lets a line overflow the right margin.
const PDF_WIDE_CHARS = new Set(["m", "w", "M", "W"]);
const PDF_NARROW_CHARS = new Set(["i", "j", "l", ".", ",", ":", ";", "'", "`", "!", "|", "I", " "]);
const PDF_MED_NARROW_CHARS = new Set(["f", "t", "r", "(", ")", "[", "]", "-", '"']);

function pdfCharWidth(ch) {
  if (PDF_WIDE_CHARS.has(ch)) return 830;
  if (PDF_NARROW_CHARS.has(ch)) return 260;
  if (PDF_MED_NARROW_CHARS.has(ch)) return 330;
  if (ch >= "0" && ch <= "9") return 560;
  if (ch >= "a" && ch <= "z") return 560;
  if (ch >= "A" && ch <= "Z") return 680;
  return 600;
}

function pdfTextWidth(str, fontSize) {
  let w = 0;
  for (const ch of str) w += pdfCharWidth(ch);
  return (w / 1000) * fontSize;
}

function pdfWrapParagraph(paragraph, fontSize, maxWidth) {
  const words = paragraph.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || pdfTextWidth(candidate, fontSize) <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function pdfEscapeText(str) {
  let out = "";
  for (const ch of str) {
    let code = ch.codePointAt(0);
    if (code > 255 || code < 32) code = code === 32 ? 32 : 63; // '?' for anything outside Latin-1
    const c = String.fromCharCode(code);
    out += c === "\\" || c === "(" || c === ")" ? `\\${c}` : c;
  }
  return out;
}

function pdfLayoutPages(text) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

  const pages = [];
  let currentPage = [];
  let y = PDF_TOP_Y;

  function startNewPage() {
    pages.push(currentPage);
    currentPage = [];
    y = PDF_TOP_Y;
  }

  paragraphs.forEach((para, pi) => {
    const lines = pdfWrapParagraph(para, PDF_FONT_SIZE, PDF_MAX_WIDTH);
    lines.forEach((line) => {
      if (y < PDF_BOTTOM_Y) startNewPage();
      currentPage.push({ text: line, y });
      y -= PDF_LINE_HEIGHT;
    });
    if (pi < paragraphs.length - 1) {
      y -= PDF_LINE_HEIGHT * 0.5;
      if (y < PDF_BOTTOM_Y) startNewPage();
    }
  });

  pages.push(currentPage);
  return pages;
}

function generateCoverLetterPdf(text) {
  const pages = pdfLayoutPages(text || "");
  const pageCount = pages.length;

  const fontObjNum = 3;
  const firstPageObjNum = 4;
  const firstContentObjNum = 4 + pageCount;
  const totalObjects = 3 + pageCount * 2;

  const objects = new Array(totalObjects + 1);

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;

  const kids = [];
  for (let i = 0; i < pageCount; i++) kids.push(`${firstPageObjNum + i} 0 R`);
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pageCount} >>\nendobj\n`;

  objects[fontObjNum] = `${fontObjNum} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`;

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = firstPageObjNum + i;
    const contentObjNum = firstContentObjNum + i;

    objects[pageObjNum] =
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_W} ${PDF_PAGE_H}] ` +
      `/Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;

    let stream = `BT /F1 ${PDF_FONT_SIZE} Tf\n`;
    for (const line of pages[i]) {
      stream += `1 0 0 1 ${PDF_MARGIN} ${line.y.toFixed(2)} Tm (${pdfEscapeText(line.text)}) Tj\n`;
    }
    stream += `ET`;

    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
  }

  const header = `%PDF-1.4\n%${String.fromCharCode(0xe2, 0xe3, 0xcf, 0xd3)}\n`;
  let out = header;
  const offsets = new Array(totalObjects + 1).fill(0);
  for (let n = 1; n <= totalObjects; n++) {
    offsets[n] = out.length;
    out += objects[n];
  }

  const xrefStart = out.length;
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjects; n++) {
    xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  out += xref;
  out += `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// ---- Rich (multi-font/size/highlight) PDF writer — Generate-result window ----
// A4, not US Letter — kept as separate constants/functions from the plain
// writer above, which stays untouched for the popup's inline flow.

const PDF_A4_W = 595;
const PDF_A4_H = 842;
const PDF_A4_MARGIN = 72; // 1 inch
const PDF_A4_MAX_WIDTH = PDF_A4_W - PDF_A4_MARGIN * 2;
const PDF_A4_TOP_Y = PDF_A4_H - PDF_A4_MARGIN;
const PDF_A4_BOTTOM_Y = PDF_A4_MARGIN;

// Must stay in sync with lib/rich-text.js's RICH_FONTS/RICH_HIGHLIGHTS keys
// — kept as local lookups rather than a shared import (no load-order
// dependency between the two files).
const PDF_RICH_FONT_RESOURCES = { arial: "F1", times: "F2", courier: "F3" };
const PDF_RICH_FONT_BASENAMES = { arial: "Helvetica", times: "Times-Roman", courier: "Courier" };
const PDF_RICH_HIGHLIGHT_RGB = {
  none: null,
  yellow: [1, 0.92, 0.23],
  green: [0.6, 0.93, 0.6],
  cyan: [0.6, 0.93, 0.98],
  magenta: [1, 0.75, 0.9],
};

function pdfRichCharWidth(ch, font) {
  if (font === "courier") return 600; // true monospace metric
  return pdfCharWidth(ch); // reuses the Helvetica-biased table above — approximate for Times, acceptable
}

function pdfRichTextWidth(str, font, size) {
  let w = 0;
  for (const ch of str) w += pdfRichCharWidth(ch, font);
  return (w / 1000) * size;
}

// Flattens one rich paragraph (array of runs) into word tokens, each
// carrying its own run style, so a line can mix runs of different
// font/size/highlight.
// A run's text may contain embedded "\n"s — a soft line break *within* the
// paragraph (see the "\n" handling in windows/generate-result.js and
// lib/rich-text.js), forcing a new line in the wrap below without starting
// a whole new paragraph (which is what gets the inter-paragraph spacing —
// see the pi < paragraphs.length - 1 check in pdfRichLayoutPages).
function pdfRichParagraphWords(paragraph) {
  const words = [];
  for (const run of paragraph || []) {
    const lines = (run.text || "").split("\n");
    lines.forEach((line, i) => {
      const parts = line.split(/\s+/).filter(Boolean);
      for (const text of parts) {
        words.push({ text, font: run.font || "arial", size: run.size || 11, highlight: run.highlight || "none" });
      }
      if (i < lines.length - 1) {
        words.push({ break: true, font: run.font || "arial", size: run.size || 11 });
      }
    });
  }
  return words;
}

// Greedy word-wrap across mixed-style words into lines, each line an array
// of positioned segments: { text, font, size, highlight, x, width }, x
// relative to the left margin.
function pdfRichWrapParagraph(paragraph) {
  const words = pdfRichParagraphWords(paragraph);
  const lines = [];
  let current = [];
  let x = 0;
  for (const word of words) {
    if (word.break) {
      lines.push(current);
      current = [];
      x = 0;
      continue;
    }
    const wordWidth = pdfRichTextWidth(word.text, word.font, word.size);
    const spaceWidth = current.length ? pdfRichTextWidth(" ", word.font, word.size) : 0;
    if (current.length && x + spaceWidth + wordWidth > PDF_A4_MAX_WIDTH) {
      lines.push(current);
      current = [];
      x = 0;
    }
    const startX = current.length ? x + spaceWidth : x;
    current.push({ text: word.text, font: word.font, size: word.size, highlight: word.highlight, x: startX, width: wordWidth });
    x = startX + wordWidth;
  }
  lines.push(current); // always push, even if empty — a blank paragraph still takes a line's worth of space
  return lines;
}

function pdfRichLineHeight(line) {
  const maxSize = line.reduce((m, seg) => Math.max(m, seg.size), 11);
  return maxSize * 1.36;
}

function pdfRichLayoutPages(paragraphs) {
  const pages = [];
  let currentPage = [];
  let y = PDF_A4_TOP_Y;

  function startNewPage() {
    pages.push(currentPage);
    currentPage = [];
    y = PDF_A4_TOP_Y;
  }

  (paragraphs || []).forEach((paragraph, pi) => {
    const lines = pdfRichWrapParagraph(paragraph);
    lines.forEach((line) => {
      const lh = pdfRichLineHeight(line);
      y -= lh;
      if (y < PDF_A4_BOTTOM_Y) {
        startNewPage();
        y -= lh;
      }
      currentPage.push({ segments: line, y, lineHeight: lh });
    });
    if (pi < paragraphs.length - 1) {
      y -= 11 * 1.36 * 0.5;
      if (y < PDF_A4_BOTTOM_Y) startNewPage();
    }
  });

  pages.push(currentPage);
  return pages;
}

function generateRichPdf(paragraphs) {
  const pages = pdfRichLayoutPages(paragraphs || []);
  const pageCount = pages.length;

  const fontObjNums = { arial: 3, times: 4, courier: 5 };
  const firstPageObjNum = 6;
  const firstContentObjNum = 6 + pageCount;
  const totalObjects = 5 + pageCount * 2;

  const objects = new Array(totalObjects + 1);
  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;

  const kids = [];
  for (let i = 0; i < pageCount; i++) kids.push(`${firstPageObjNum + i} 0 R`);
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pageCount} >>\nendobj\n`;

  for (const key of Object.keys(fontObjNums)) {
    const n = fontObjNums[key];
    objects[n] = `${n} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${PDF_RICH_FONT_BASENAMES[key]} /Encoding /WinAnsiEncoding >>\nendobj\n`;
  }
  const fontResourceDict = Object.entries(fontObjNums)
    .map(([key, n]) => `/${PDF_RICH_FONT_RESOURCES[key]} ${n} 0 R`)
    .join(" ");

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = firstPageObjNum + i;
    const contentObjNum = firstContentObjNum + i;

    objects[pageObjNum] =
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_A4_W} ${PDF_A4_H}] ` +
      `/Resources << /Font << ${fontResourceDict} >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;

    let stream = "";
    // Highlights first (painter's algorithm: rect behind, text drawn on top after).
    for (const line of pages[i]) {
      for (const seg of line.segments) {
        const rgb = PDF_RICH_HIGHLIGHT_RGB[seg.highlight];
        if (!seg.text || !rgb) continue;
        const rectX = PDF_A4_MARGIN + seg.x;
        const rectY = line.y - line.lineHeight * 0.22;
        const rectH = line.lineHeight * 0.9;
        stream += `${rgb[0]} ${rgb[1]} ${rgb[2]} rg\n${rectX.toFixed(2)} ${rectY.toFixed(2)} ${seg.width.toFixed(2)} ${rectH.toFixed(2)} re f\n`;
      }
    }

    stream += `0 0 0 rg\nBT\n`;
    let curFont = null;
    let curSize = null;
    for (const line of pages[i]) {
      for (const seg of line.segments) {
        if (!seg.text) continue;
        if (curFont !== seg.font || curSize !== seg.size) {
          stream += `/${PDF_RICH_FONT_RESOURCES[seg.font]} ${seg.size} Tf\n`;
          curFont = seg.font;
          curSize = seg.size;
        }
        stream += `1 0 0 1 ${(PDF_A4_MARGIN + seg.x).toFixed(2)} ${line.y.toFixed(2)} Tm (${pdfEscapeText(seg.text)}) Tj\n`;
      }
    }
    stream += `ET`;

    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
  }

  const header = `%PDF-1.4\n%${String.fromCharCode(0xe2, 0xe3, 0xcf, 0xd3)}\n`;
  let out = header;
  const offsets = new Array(totalObjects + 1).fill(0);
  for (let n = 1; n <= totalObjects; n++) {
    offsets[n] = out.length;
    out += objects[n];
  }

  const xrefStart = out.length;
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjects; n++) {
    xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  out += xref;
  out += `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

if (typeof self !== "undefined") {
  self.generateCoverLetterPdf = generateCoverLetterPdf;
  self.generateRichPdf = generateRichPdf;
  self.PDF_A4_W = PDF_A4_W;
  self.PDF_A4_H = PDF_A4_H;
  self.PDF_A4_MARGIN = PDF_A4_MARGIN;
}
