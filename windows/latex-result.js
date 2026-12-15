const resultTitle = document.getElementById("resultTitle");
const resultSubtitle = document.getElementById("resultSubtitle");
const texEditor = document.getElementById("texEditor");
const wordPreviewWrap = document.getElementById("wordPreviewWrap");
const wordPreview = document.getElementById("wordPreview");
const previewEmpty = document.getElementById("previewEmpty");
const previewModeRow = document.getElementById("previewModeRow");
const modeWordBtn = document.getElementById("modeWordBtn");
const modePdfBtn = document.getElementById("modePdfBtn");
const pdfPreviewWrap = document.getElementById("pdfPreviewWrap");
const pdfPreviewFrame = document.getElementById("pdfPreviewFrame");
const pdfPreviewEmpty = document.getElementById("pdfPreviewEmpty");
const recompileBtn = document.getElementById("recompileBtn");
const pdfCompileStatus = document.getElementById("pdfCompileStatus");
const downloadTexBtn = document.getElementById("downloadTexBtn");
const downloadWordBtn = document.getElementById("downloadWordBtn");
const downloadPdfBtn = document.getElementById("downloadPdfBtn");
const compileLogEl = document.getElementById("compileLog");
const statusEl = document.getElementById("status");

let currentType = null; // "cv" | "coverLetter"
let pendingResult = null;
let previewMode = "word"; // "word" | "pdf"
let compiledPdfBase64 = null;
let compiledPdfObjectUrl = null;
let compiling = false;

function setStatus(text, isError) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

function safeFileNamePart(name) {
  return (name || "").trim().replace(/\s+/g, "_").replace(/[^\w-]/g, "");
}

function resultFileName(ext, company) {
  const prefix = currentType === "cv" ? "CV" : "CoverLetter";
  const part = safeFileNamePart(company);
  return part ? `${prefix}_${part}.${ext}` : `${prefix}.${ext}`;
}

function textToDataUrl(text) {
  return `data:text/plain;charset=utf-8;base64,${btoa(unescape(encodeURIComponent(text)))}`;
}

init();

async function init() {
  const { pendingLatexResult } = await chrome.storage.local.get("pendingLatexResult");
  pendingResult = pendingLatexResult;
  if (!pendingLatexResult) {
    resultTitle.textContent = "Nothing to show";
    resultSubtitle.textContent = "Generate a LaTeX CV or cover letter from the popup — it'll open here.";
    document.querySelector(".resultLayout").classList.add("hidden");
    downloadTexBtn.classList.add("hidden");
    downloadWordBtn.classList.add("hidden");
    downloadPdfBtn.classList.add("hidden");
    return;
  }

  currentType = pendingLatexResult.type;
  resultTitle.textContent = currentType === "cv" ? "LaTeX CV" : "LaTeX cover letter";
  resultSubtitle.textContent =
    'Edit the LaTeX source on the left if you want, or just edit the preview on the right directly. Switch the right side to "Compiled PDF" for a pixel-accurate real LaTeX render instead.';
  texEditor.value = pendingLatexResult.tex || "";

  renderPreview(pendingLatexResult.cvView);

  downloadTexBtn.addEventListener("click", () => {
    chrome.downloads.download({
      url: textToDataUrl(texEditor.value),
      filename: resultFileName("tex", pendingLatexResult.company),
      saveAs: true,
    });
  });

  downloadWordBtn.addEventListener("click", downloadWord);
  downloadPdfBtn.addEventListener("click", handleDownloadPdf);
  modeWordBtn.addEventListener("click", () => switchMode("word"));
  modePdfBtn.addEventListener("click", () => switchMode("pdf"));
  recompileBtn.addEventListener("click", () => compilePdf({ force: true }));
}

function switchMode(mode) {
  previewMode = mode;
  modeWordBtn.classList.toggle("active", mode === "word");
  modePdfBtn.classList.toggle("active", mode === "pdf");
  wordPreviewWrap.classList.toggle("hidden", mode !== "word");
  pdfPreviewWrap.classList.toggle("hidden", mode !== "pdf");
  if (mode === "pdf" && !compiledPdfBase64 && !compiling) compilePdf();
}

async function compilePdf({ force } = {}) {
  if (compiling) return;
  if (force) {
    compiledPdfBase64 = null;
    if (compiledPdfObjectUrl) URL.revokeObjectURL(compiledPdfObjectUrl);
    compiledPdfObjectUrl = null;
  }
  compiling = true;
  recompileBtn.disabled = true;
  compileLogEl.classList.add("hidden");
  pdfPreviewFrame.classList.add("hidden");
  pdfPreviewEmpty.classList.remove("hidden");
  pdfPreviewEmpty.textContent = "Compiling...";
  pdfCompileStatus.textContent = "";
  try {
    const { latexCompileEngine = "remote" } = await chrome.storage.local.get("latexCompileEngine");
    const response = await chrome.runtime.sendMessage({
      type: "COMPILE_LATEX",
      tex: texEditor.value,
      files: (pendingResult && pendingResult.files) || [],
      engine: latexCompileEngine,
    });
    if (response.error) {
      pdfPreviewEmpty.textContent = "Compile failed — see the log below.";
      compileLogEl.textContent = response.error;
      compileLogEl.classList.remove("hidden");
      return;
    }
    compiledPdfBase64 = response.pdfBase64;
    const blob = await (await fetch(`data:application/pdf;base64,${compiledPdfBase64}`)).blob();
    compiledPdfObjectUrl = URL.createObjectURL(blob);
    pdfPreviewFrame.src = compiledPdfObjectUrl;
    pdfPreviewFrame.classList.remove("hidden");
    pdfPreviewEmpty.classList.add("hidden");
    pdfCompileStatus.textContent = "Compiled.";
  } catch (err) {
    pdfPreviewEmpty.textContent = err.message;
  } finally {
    compiling = false;
    recompileBtn.disabled = false;
  }
}

// Downloads the PDF from whichever right-side view is active: the real
// compiled PDF if that's showing (compiling first if needed), or a
// print-based PDF of the current edited Word-style preview otherwise.
async function handleDownloadPdf() {
  if (previewMode === "pdf") {
    if (!compiledPdfBase64) {
      setStatus("Still compiling — try again in a moment.");
      return;
    }
    const blob = await (await fetch(`data:application/pdf;base64,${compiledPdfBase64}`)).blob();
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: resultFileName("pdf", pendingResult.company), saveAs: true });
    setStatus("Downloaded.");
    return;
  }
  printWordPreviewToPdf();
}

function renderPreview(cvView) {
  if (!cvView || (cvView.isCoverLetter ? !cvView.bodyHtml : !cvView.sidebarHtml && !cvView.mainHtml && !cvView.fullName)) {
    wordPreview.classList.add("hidden");
    previewEmpty.classList.remove("hidden");
    previewEmpty.textContent = "Nothing to preview yet.";
    downloadWordBtn.classList.add("hidden");
    return;
  }

  if (cvView.isCoverLetter) {
    wordPreview.innerHTML = `<div id="cvLetterBody" style="padding:16px">${cvView.bodyHtml}</div>`;
    return;
  }

  const photoSrc = cvView.photo ? `data:${cvView.photo.mime};base64,${cvView.photo.base64}` : "";
  wordPreview.innerHTML = `
    <div class="cvHeader">
      ${photoSrc ? `<img class="cvPhoto" id="cvPhotoImg" src="${photoSrc}" alt="">` : ""}
      <div class="cvHeaderText">
        <p class="cvName" id="cvName">${escapeHtml(cvView.fullName || "Your Name")}</p>
        <p class="cvTitle" id="cvTitle">${escapeHtml(cvView.title || "")}</p>
      </div>
    </div>
    <div class="cvBody">
      <div class="cvSidebar" id="cvSidebar">${cvView.sidebarHtml || ""}</div>
      <div class="cvMain" id="cvMain">${cvView.mainHtml || ""}</div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---- DOM (post-edit) -> plain "blocks" for generateStyledCvDocx ----

function runsFromInline(node, state) {
  const runs = [];
  function walk(n, st) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (n.textContent) runs.push({ text: n.textContent, bold: st.bold, italic: st.italic, href: st.href });
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const tag = n.tagName.toLowerCase();
    if (tag === "br") {
      runs.push({ text: "\n", bold: st.bold, italic: st.italic, href: st.href });
      return;
    }
    const next = { ...st };
    if (tag === "b" || tag === "strong") next.bold = true;
    if (tag === "i" || tag === "em") next.italic = true;
    if (tag === "a") next.href = n.getAttribute("href") || st.href;
    if (n.classList && n.classList.contains("lx-italic")) next.italic = true;
    for (const child of n.childNodes) walk(child, next);
  }
  walk(node, state || {});
  return runs;
}

function domToBlocks(container) {
  if (!container) return [];
  const blocks = [];
  function walkBlock(node) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent.trim();
        if (t) blocks.push({ type: "para", runs: [{ text: t }] });
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      if (tag === "h3") blocks.push({ type: "heading", level: 3, text: child.textContent.trim() });
      else if (tag === "h4") blocks.push({ type: "heading", level: 4, text: child.textContent.trim() });
      else if (tag === "ul" || tag === "ol") {
        const items = Array.from(child.children)
          .filter((li) => li.tagName.toLowerCase() === "li")
          .map((li) => runsFromInline(li))
          .filter((runs) => runs.some((r) => r.text.trim()));
        if (items.length) blocks.push({ type: "bullets", items });
      } else if (tag === "p") {
        const runs = runsFromInline(child).filter((r) => r.text !== "");
        if (runs.some((r) => r.text.trim())) blocks.push({ type: "para", runs });
      } else if (tag === "div") {
        walkBlock(child); // flatten wrapper divs (.lx-entry, .lx-jobheader, ...)
      }
    }
  }
  walkBlock(container);
  return blocks;
}

async function downloadWord() {
  try {
    setStatus("Building Word file...");
    const cvView = (pendingResult && pendingResult.cvView) || {};

    if (cvView.isCoverLetter) {
      const bodyEl = document.getElementById("cvLetterBody");
      const text = bodyEl ? bodyEl.innerText : "";
      const bytes = generateCoverLetterDocx(text);
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      const url = URL.createObjectURL(blob);
      await chrome.downloads.download({ url, filename: resultFileName("docx", pendingResult.company), saveAs: true });
      setStatus("Downloaded.");
      return;
    }

    const nameEl = document.getElementById("cvName");
    const titleEl = document.getElementById("cvTitle");
    const fullName = nameEl ? nameEl.textContent.trim() : cvView.fullName;
    const title = titleEl ? titleEl.textContent.trim() : cvView.title;

    const sidebarBlocks = domToBlocks(document.getElementById("cvSidebar"));
    const mainBlocks = domToBlocks(document.getElementById("cvMain"));

    const bytes = generateStyledCvDocx({
      fullName,
      title,
      photoBase64: cvView.photo && cvView.photo.base64,
      photoMime: cvView.photo && cvView.photo.mime,
      sidebarBlocks,
      mainBlocks,
    });

    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: resultFileName("docx", pendingResult.company), saveAs: true });
    setStatus("Downloaded.");
  } catch (err) {
    setStatus(err.message, true);
  }
}

// Prints the current (possibly edited) preview to PDF via the browser's own
// print dialog ("Save as PDF") — simplest reliable way to get a PDF from
// live-edited HTML without a server or a heavy client-side PDF library.
function printWordPreviewToPdf() {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    setStatus("Pop-up blocked — allow pop-ups for this page to print to PDF.", true);
    return;
  }
  const styleEl = document.querySelector("style");
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(
    resultFileName("pdf", pendingResult && pendingResult.company)
  )}</title><style>${styleEl ? styleEl.innerHTML : ""}
  body { margin: 0; }
  #wordPreview { font-family: Georgia, "Times New Roman", serif; }
  </style></head><body>${wordPreview.outerHTML}</body></html>`);
  printWindow.document.close();
  printWindow.onload = () => {
    printWindow.focus();
    printWindow.print();
  };
  setStatus('Opened the print dialog in a new tab — choose "Save as PDF".');
}
