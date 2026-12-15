const resultTitle = document.getElementById("resultTitle");
const resultSubtitle = document.getElementById("resultSubtitle");
const resultEditor = document.getElementById("resultEditor");
const toolbar = document.getElementById("toolbar");
const fontSelect = document.getElementById("fontSelect");
const sizeSelect = document.getElementById("sizeSelect");
const boldBtn = document.getElementById("boldBtn");
const highlightGroup = document.querySelector(".highlightGroup");
const pageEstimateEl = document.getElementById("pageEstimate");
const copyBtn = document.getElementById("copyBtn");
const downloadPdfBtn = document.getElementById("downloadPdfBtn");
const downloadDocxBtn = document.getElementById("downloadDocxBtn");
const openGoogleDocBtn = document.getElementById("openGoogleDocBtn");
const resultRightCol = document.getElementById("resultRightCol");
const pdfPreviewFrame = document.getElementById("pdfPreviewFrame");
const statusEl = document.getElementById("status");
const matchScoreSection = document.getElementById("matchScoreSection");
const matchScoreBadge = document.getElementById("matchScoreBadge");
const matchScoreSummary = document.getElementById("matchScoreSummary");
const matchScoreTopMissingKeywordsEl = document.getElementById("matchScoreTopMissingKeywords");

let currentType = null; // "coverLetter" | "cv"
// The last non-collapsed selection made *inside* resultEditor. Toolbar
// controls (a <select>, a <button>) steal focus from the editor the moment
// they're interacted with, which collapses/clears window.getSelection() —
// so every toolbar action reads from this cached range instead of a live
// selection, cloning it fresh each use and discarding it once applied
// (its nodes get replaced, so the cached range would be stale after).
let lastEditorRange = null;

function setStatus(text, isError) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

function bytesToDataUrl(bytes, mimeType) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

function safeFileNamePart(name) {
  return (name || "").trim().replace(/\s+/g, "_").replace(/[^\w-]/g, "");
}

// Named after the company being applied to (the AI's own best-guess
// "company" field on the generation response, see background.js), not the
// applicant's own name — falls back to a bare "CoverLetter"/"CV" instead of
// a placeholder when the company couldn't be determined.
function resultFileName(ext, company) {
  const prefix = currentType === "cv" ? "CV" : "CoverLetter";
  const part = safeFileNamePart(company);
  return part ? `${prefix}_${part}.${ext}` : `${prefix}.${ext}`;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// ---- Toolbar setup ----

for (const [key, info] of Object.entries(RICH_FONTS)) {
  const opt = document.createElement("option");
  opt.value = key;
  opt.textContent = info.label;
  fontSelect.appendChild(opt);
}

for (const size of RICH_SIZES) {
  const opt = document.createElement("option");
  opt.value = String(size);
  opt.textContent = `${size} pt`;
  sizeSelect.appendChild(opt);
}
sizeSelect.value = String(RICH_DEFAULT_RUN.size);

for (const [key, info] of Object.entries(RICH_HIGHLIGHTS)) {
  if (key === "none") continue; // the "✕" (no highlight) button is already in the HTML
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "swatch";
  btn.dataset.highlight = key;
  btn.title = info.label;
  btn.style.background = `rgb(${info.rgb.map((c) => Math.round(c * 255)).join(",")})`;
  highlightGroup.appendChild(btn);
}

document.addEventListener("selectionchange", () => {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!sel.isCollapsed && resultEditor.contains(range.commonAncestorContainer)) {
    lastEditorRange = range.cloneRange();
  }
});

fontSelect.addEventListener("change", () => {
  applyRunStyle("font", fontSelect.value);
});
sizeSelect.addEventListener("change", () => {
  applyRunStyle("size", Number(sizeSelect.value));
});
highlightGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-highlight]");
  if (!btn) return;
  applyRunStyle("highlight", btn.dataset.highlight);
});

// Bold is a toggle, not a pick-a-value control like font/size/highlight —
// flips off if the selection's current effective style is already bold,
// flips on otherwise. Read the effective style before applyRunStyle runs,
// since that clears lastEditorRange once it applies the change.
boldBtn.addEventListener("click", () => {
  if (!lastEditorRange || lastEditorRange.collapsed) {
    setStatus("Select some text first.", true);
    return;
  }
  const currentlyBold = !!getEffectiveStyleAtRangeStart(lastEditorRange).bold;
  applyRunStyle("bold", !currentlyBold);
});

resultEditor.addEventListener("input", () => {
  updatePageEstimate();
  schedulePdfPreviewUpdate();
});

// Each top-level paragraph is exactly one <div> (see richParagraphsToHtml /
// htmlToRichParagraphs) — the browser's own default Enter handling in a
// contenteditable full of nested <span> runs doesn't reliably keep to that
// 1:1 rule (it can leave behind an extra empty block), which is what showed
// up as pressing Enter once looking like it added two lines. Handling Enter
// manually via the Range API — same approach applyRunStyle already uses for
// style edits — guarantees exactly one new paragraph div per press.
resultEditor.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!resultEditor.contains(range.commonAncestorContainer)) return;

  let block = range.startContainer;
  if (block.nodeType === Node.TEXT_NODE) block = block.parentElement;
  while (block && block.parentElement !== resultEditor) block = block.parentElement;
  if (!block) return; // caret isn't inside a paragraph div — let the browser handle it

  e.preventDefault();

  if (!range.collapsed) range.deleteContents();

  const afterRange = document.createRange();
  afterRange.selectNodeContents(block);
  afterRange.setStart(range.startContainer, range.startOffset);
  const afterFragment = afterRange.extractContents();

  const newBlock = document.createElement("div");
  if (afterFragment.textContent) {
    newBlock.appendChild(afterFragment);
  } else {
    newBlock.appendChild(document.createElement("br"));
  }
  if (!block.hasChildNodes()) {
    block.appendChild(document.createElement("br"));
  }
  block.after(newBlock);

  const newRange = document.createRange();
  newRange.setStart(newBlock, 0);
  newRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(newRange);
  lastEditorRange = newRange.cloneRange();

  resultEditor.normalize();
  updatePageEstimate();
  schedulePdfPreviewUpdate();
});

// ---- Live PDF preview (right column) ----
// Renders the actual compiled PDF (same generateRichPdf the Download PDF
// button uses, from lib/pdf-writer.js) into the iframe via a blob: URL —
// not another visual approximation, the real file. Debounced so typing
// doesn't re-render a PDF on every keystroke; toolbar actions (bold, font,
// size, highlight) trigger it directly since they don't fire "input".
let pdfPreviewUrl = null;
let pdfPreviewTimer = null;

function schedulePdfPreviewUpdate() {
  clearTimeout(pdfPreviewTimer);
  pdfPreviewTimer = setTimeout(updatePdfPreview, 400);
}

function updatePdfPreview() {
  try {
    const bytes = generateRichPdf(htmlToRichParagraphs());
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    pdfPreviewUrl = url;
    pdfPreviewFrame.src = url;
  } catch {
    // Best-effort — a content shape the PDF writer can't render yet
    // shouldn't block editing or the Word/Copy paths, which don't use it.
  }
}

// ---- Rich paragraphs <-> DOM ----

function applyStyleAttrsToSpan(span, style) {
  const fontInfo = RICH_FONTS[style.font] || RICH_FONTS.arial;
  const cssParts = [`font-family:'${fontInfo.label}'`, `font-size:${style.size}pt`];
  span.dataset.font = style.font;
  span.dataset.size = String(style.size);
  span.dataset.highlight = style.highlight || "none";
  if (style.bold) {
    span.dataset.bold = "1";
    cssParts.push("font-weight:bold");
  }
  const hlInfo = RICH_HIGHLIGHTS[style.highlight];
  if (hlInfo) cssParts.push(`background-color:rgb(${hlInfo.rgb.map((c) => Math.round(c * 255)).join(",")})`);
  span.style.cssText = cssParts.join(";");
}

// A run's text may contain embedded "\n"s — a soft line break *within* the
// paragraph (from Shift+Enter, or a merged valediction+name — see
// richParagraphsFromPlainText in lib/rich-text.js), as opposed to a whole
// new paragraph div (plain Enter), which is what gets the inter-paragraph
// spacing (pdf-writer.js/docx-writer.js only add that spacing *between*
// paragraphs, never inside one) — that's what keeps e.g. "Sincerely," and
// the signature name tight instead of a full paragraph-gap apart.
function runToHtml(r) {
  return r.text
    .split("\n")
    .map((part, i, arr) => {
      let html = "";
      if (part) {
        const span = document.createElement("span");
        applyStyleAttrsToSpan(span, r);
        span.textContent = part;
        html += span.outerHTML;
      }
      if (i < arr.length - 1) html += "<br>";
      return html;
    })
    .join("");
}

function richParagraphsToHtml(paragraphs) {
  return (paragraphs || [])
    .map((runs) => {
      if (!runs.length) return "<div><br></div>";
      const html = runs.map(runToHtml).join("");
      return `<div>${html || "<br>"}</div>`;
    })
    .join("");
}

function collectRuns(node, inherited, out) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.textContent) out.push({ ...inherited, text: child.textContent });
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      if (child.tagName === "BR") {
        // A soft break inside this paragraph, not a new paragraph — kept as
        // a literal "\n" in the run text (see runToHtml above and the "\n"
        // handling in pdf-writer.js/docx-writer.js), not dropped.
        out.push({ ...inherited, text: "\n" });
        continue;
      }
      const style = { ...inherited };
      const ds = child.dataset || {};
      if (ds.font) style.font = ds.font;
      if (ds.size) style.size = Number(ds.size);
      if (ds.highlight) style.highlight = ds.highlight;
      if (ds.bold) style.bold = true;
      collectRuns(child, style, out);
    }
  }
}

// The editor's live DOM is the source of truth while editing — this reads
// it fresh (rather than keeping a separate model in sync) whenever the
// current content is needed: page estimate, Copy, or either download.
function htmlToRichParagraphs() {
  const blocks = resultEditor.children.length ? Array.from(resultEditor.children) : [resultEditor];
  const paragraphs = [];
  for (const block of blocks) {
    // A lone <br> with nothing else in this paragraph div is the
    // placeholder for a genuinely blank line (see richParagraphsToHtml's
    // "<div><br></div>" and the Enter-key handler's empty-block fallback
    // above) — round-trips to an empty paragraph, not a run whose text is
    // just "\n" (that's reserved for a soft break *within* real content).
    if (block.childNodes.length === 1 && block.firstChild.nodeType === Node.ELEMENT_NODE && block.firstChild.tagName === "BR") {
      paragraphs.push([]);
      continue;
    }
    const runs = [];
    collectRuns(block, { ...RICH_DEFAULT_RUN }, runs);
    const merged = [];
    for (const r of runs) {
      const last = merged[merged.length - 1];
      if (last && last.font === r.font && last.size === r.size && last.highlight === r.highlight && !!last.bold === !!r.bold) {
        last.text += r.text;
      } else {
        merged.push({ ...r });
      }
    }
    paragraphs.push(merged.filter((r) => r.text.length));
  }
  return paragraphs;
}

function getEffectiveStyleAtRangeStart(range) {
  let node = range.startContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const chain = [];
  let cur = node;
  while (cur && cur !== resultEditor) {
    chain.push(cur);
    cur = cur.parentElement;
  }
  const style = { ...RICH_DEFAULT_RUN };
  for (let i = chain.length - 1; i >= 0; i--) {
    const ds = chain[i].dataset || {};
    if (ds.font) style.font = ds.font;
    if (ds.size) style.size = Number(ds.size);
    if (ds.highlight) style.highlight = ds.highlight;
    if (ds.bold) style.bold = true;
  }
  return style;
}

// Maps a run-style prop to the dataset key + CSS property it's carried by,
// so a change to one property can be stripped off any already-styled
// descendants of the selection (see clearPropOnDescendants below).
const RUN_PROP_INFO = {
  font: { dataset: "font", css: "fontFamily" },
  size: { dataset: "size", css: "fontSize" },
  highlight: { dataset: "highlight", css: "backgroundColor" },
  bold: { dataset: "bold", css: "fontWeight" },
};

// Selected text may already contain nested spans from an earlier edit (e.g.
// part of it was bolded, then a wider selection including that part gets
// unbolded). The new wrapping span alone can't override an inner span's own
// explicit CSS property — cascade favors the more specific (nested) one —
// so this walks the extracted fragment and strips that one property off
// every descendant, leaving their other properties untouched. Without this,
// toggling e.g. bold off on text that includes an already-bold nested run
// would look like nothing happened.
function clearPropOnDescendants(root, prop) {
  const info = RUN_PROP_INFO[prop];
  for (const el of root.querySelectorAll(`[data-${info.dataset}]`)) {
    delete el.dataset[info.dataset];
    el.style[info.css] = "";
  }
}

// When a selection's boundaries exactly match the full content of an
// already-styled span (e.g. re-selecting a run you just bolded, to toggle
// it off), Range.extractContents() empties that span's content into the
// fragment but leaves the (now-empty) span itself behind in the live DOM —
// and insertNode() then plants the new span exactly there, i.e. *inside*
// that leftover husk, which still carries its old style/data attributes.
// Without this, the new span's own style would end up nested inside (and
// so visually overridden by) that stale wrapper. Only unwraps <span>
// husks, never the paragraph-level <div>s, so paragraph structure is safe.
function unwrapEmptyHusks(span) {
  let parent = span.parentElement;
  while (parent && parent !== resultEditor && parent.tagName === "SPAN") {
    // insertNode() can leave empty text-node artifacts flanking the new
    // span (a minor DOM quirk when the insertion point was inside a range
    // that just collapsed a container to nothing) — those don't count as
    // "real" content, only span itself and non-empty text does.
    const onlyEmptyAside = Array.from(parent.childNodes).every(
      (n) => n === span || (n.nodeType === Node.TEXT_NODE && !n.textContent)
    );
    if (!onlyEmptyAside) break;
    const grandparent = parent.parentElement;
    grandparent.insertBefore(span, parent);
    grandparent.removeChild(parent);
    parent = grandparent;
  }
}

function applyRunStyle(prop, value) {
  if (!lastEditorRange || lastEditorRange.collapsed) {
    setStatus("Select some text first.", true);
    return;
  }
  const range = lastEditorRange.cloneRange();
  lastEditorRange = null; // about to become stale — its nodes are being replaced below

  const baseStyle = getEffectiveStyleAtRangeStart(range);
  const newStyle = { ...baseStyle, [prop]: value };

  const span = document.createElement("span");
  applyStyleAttrsToSpan(span, newStyle);
  const contents = range.extractContents();
  clearPropOnDescendants(contents, prop);
  span.appendChild(contents);
  range.insertNode(span);
  unwrapEmptyHusks(span);

  const sel = window.getSelection();
  sel.removeAllRanges();
  const newRange = document.createRange();
  newRange.selectNodeContents(span);
  sel.addRange(newRange);
  lastEditorRange = newRange.cloneRange();

  resultEditor.normalize();
  updatePageEstimate();
  schedulePdfPreviewUpdate();
  setStatus("");
}

// ---- A4 page estimate ----
// Renders the current content into an offscreen box sized to the PDF's own
// A4 content width, then compares its rendered height against the A4
// content height — an estimate (real browser font metrics vs. this file's
// hand-rolled PDF glyph widths won't match to the pixel), not a promise
// that the download will be exactly this many pages.

const PX_PER_PT = 96 / 72;
const A4_CONTENT_WIDTH_PX = (PDF_A4_W - PDF_A4_MARGIN * 2) * PX_PER_PT;
const A4_CONTENT_HEIGHT_PX = (PDF_A4_H - PDF_A4_MARGIN * 2) * PX_PER_PT;

// Drives the CSS "page" look in the <style> block (--page-height etc.) —
// the same A4/margin constants the real PDF/Word exports use, so the page
// breaks shown here line up with where the download actually splits pages.
resultEditor.style.setProperty("--page-width", `${PDF_A4_W * PX_PER_PT}px`);
resultEditor.style.setProperty("--page-height", `${PDF_A4_H * PX_PER_PT}px`);
resultEditor.style.setProperty("--page-margin", `${PDF_A4_MARGIN * PX_PER_PT}px`);
resultEditor.style.setProperty("--page-gap", "24px");

const measureEl = document.createElement("div");
measureEl.style.position = "absolute";
measureEl.style.visibility = "hidden";
measureEl.style.left = "-9999px";
measureEl.style.top = "0";
measureEl.style.width = `${A4_CONTENT_WIDTH_PX}px`;
measureEl.style.fontFamily = "Arial, Helvetica, sans-serif";
measureEl.style.fontSize = "11pt";
measureEl.style.lineHeight = "1.36";
document.body.appendChild(measureEl);

function updatePageEstimate() {
  measureEl.innerHTML = resultEditor.innerHTML;
  const pages = Math.max(1, Math.ceil(measureEl.scrollHeight / A4_CONTENT_HEIGHT_PX));
  pageEstimateEl.textContent = `≈ ${pages} A4 page${pages === 1 ? "" : "s"} (estimate — the exact PDF/Word layout may differ slightly)`;
}

// ---- Match score (CV results only) ----
// Runs the same recruiter/ATS scoring the popup's "Match Score" button uses
// (SCORE_JOB_MATCH_TEXT, background.js), but against the newly-tailored CV
// that was just generated rather than the applicant's saved default CV —
// this is "did tailoring actually help", shown right where the result of
// that tailoring is already open, instead of a separate manual step.

function scoreColor(score) {
  if (score >= 75) return "#2a8f3f";
  if (score >= 50) return "#c98a1a";
  return "#c9342a";
}

function renderMatchScoreChips(container, items, emptyText) {
  container.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("span");
    empty.className = "muted";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }
  for (const item of items) {
    const chip = document.createElement("span");
    chip.className = "chip keyword";
    chip.textContent = item;
    container.appendChild(chip);
  }
}

async function renderMatchScoreForCv(tailoredCv, jobContext) {
  if (!jobContext) return; // nothing to score against (e.g. generated from a paste-free/general CV)
  try {
    const response = await chrome.runtime.sendMessage({ type: "SCORE_JOB_MATCH_TEXT", text: jobContext, cvData: tailoredCv });
    if (!response || response.error || response.found === false) return;

    matchScoreBadge.textContent = String(response.score);
    matchScoreBadge.style.background = scoreColor(response.score);
    matchScoreSummary.textContent = response.summary || "";
    renderMatchScoreChips(matchScoreTopMissingKeywordsEl, response.topMissingKeywords || [], "Nothing left to add — good ATS coverage.");
    matchScoreSection.classList.remove("hidden");
  } catch {
    // Best-effort only — the CV itself already generated and rendered fine,
    // not worth blocking or cluttering the status line over a missing score.
  }
}

// ---- Init ----

async function init() {
  const { pendingGenerateResult } = await chrome.storage.local.get("pendingGenerateResult");
  if (!pendingGenerateResult) {
    resultTitle.textContent = "Nothing to show";
    resultSubtitle.textContent = "Generate a cover letter or tailored CV from the popup — it'll open here.";
    toolbar.classList.add("hidden");
    resultEditor.classList.add("hidden");
    pageEstimateEl.classList.add("hidden");
    resultRightCol.classList.add("hidden");
    copyBtn.classList.add("hidden");
    downloadPdfBtn.classList.add("hidden");
    downloadDocxBtn.classList.add("hidden");
    openGoogleDocBtn.classList.add("hidden");
    return;
  }

  let paragraphs;
  if (pendingGenerateResult.type === "coverLetter") {
    currentType = "coverLetter";
    resultTitle.textContent = "Cover letter";
    resultSubtitle.textContent = "Draft ready — review and edit before using it. Select text to change its font, size, or highlight.";
    paragraphs = richParagraphsFromPlainText(pendingGenerateResult.text);
    downloadPdfBtn.classList.remove("hidden");
  } else if (pendingGenerateResult.type === "cv") {
    currentType = "cv";
    resultTitle.textContent = "Tailored CV";
    resultSubtitle.textContent = "Review before downloading. Select text to change its font, size, or highlight.";
    paragraphs = cvJsonToRichParagraphs(pendingGenerateResult.tailoredCv);
  } else {
    return;
  }

  resultEditor.innerHTML = richParagraphsToHtml(paragraphs);
  updatePageEstimate();
  updatePdfPreview();

  if (currentType === "cv") {
    renderMatchScoreForCv(pendingGenerateResult.tailoredCv, pendingGenerateResult.jobContext);
  }

  downloadPdfBtn.addEventListener("click", async () => {
    try {
      const bytes = generateRichPdf(htmlToRichParagraphs());
      const url = bytesToDataUrl(bytes, "application/pdf");
      await chrome.downloads.download({ url, filename: resultFileName("pdf", pendingGenerateResult.company), saveAs: true });
      setStatus("Downloaded as PDF.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  downloadDocxBtn.addEventListener("click", async () => {
    try {
      // A CV downloads with the styled navy-header/photo/sidebar look (same
      // template windows/latex-result.js's CV export uses) built straight
      // from the original tailored-CV JSON, not from the flowing editor
      // text above — that editor has no notion of columns/sidebar, so any
      // edits made there aren't reflected in this download for CV results
      // (they are for cover letters, which stay plain prose either way).
      const bytes =
        currentType === "cv"
          ? generateStyledCvDocx(cvJsonToStyledCvView(pendingGenerateResult.tailoredCv, pendingGenerateResult.cvStyle))
          : generateRichDocx(htmlToRichParagraphs());
      const url = bytesToDataUrl(bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      await chrome.downloads.download({ url, filename: resultFileName("docx", pendingGenerateResult.company), saveAs: true });
      setStatus("Downloaded as a Word document.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  copyBtn.addEventListener("click", async () => {
    const text = richParagraphsToPlainText(htmlToRichParagraphs());
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied to clipboard.");
    } catch {
      setStatus("Couldn't copy — select the text manually instead.", true);
    }
  });

  // No Google Drive/Docs API integration here — this copies the text and
  // opens a blank Google Doc, the same "copy for pasting elsewhere" pattern
  // used for the Ask ChatGPT/Claude tasks and Search Jobs' Copy link.
  openGoogleDocBtn.addEventListener("click", async () => {
    const text = richParagraphsToPlainText(htmlToRichParagraphs());
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied — paste (Cmd/Ctrl+V) into the new Google Doc that just opened.");
    } catch {
      setStatus("Opened Google Docs — couldn't copy automatically, copy the text manually instead.", true);
    }
    // This window is its own type:"popup" window (see popup.js's
    // chrome.windows.create call that opens generate-result.html) — a bare
    // chrome.tabs.create({url}) with no windowId defaults to "the current
    // window", which from in here means the new tab opens *inside this same
    // small popup window* instead of the user's actual browser window. Look
    // up a real type:"normal" window first and target it explicitly, same
    // pattern the other windows/*.js files use for finding "the" browser tab.
    try {
      const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
      await chrome.tabs.create({ windowId: win.id, url: "https://docs.google.com/document/u/0/" });
    } catch {
      // No normal window found (unlikely, but possible) — falls back to the
      // default target rather than silently doing nothing.
      chrome.tabs.create({ url: "https://docs.google.com/document/u/0/" });
    }
  });
}

init();
