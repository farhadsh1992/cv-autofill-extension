const openOptionsBtn = document.getElementById("openOptions");
const autofillBtn = document.getElementById("autofillBtn");
const generateBtn = document.getElementById("generateBtn");
const generateCvDocxBtn = document.getElementById("generateCvDocxBtn");
const cvDocxResult = document.getElementById("cvDocxResult");
const cvDocxSkillCoverage = document.getElementById("cvDocxSkillCoverage");
const jobContextPasteBox = document.getElementById("jobContextPasteBox");
const jobContextPasteInput = document.getElementById("jobContextPasteInput");
const jobContextPasteContinueBtn = document.getElementById("jobContextPasteContinueBtn");
const jobContextPasteCancelBtn = document.getElementById("jobContextPasteCancelBtn");
const addInfoBtn = document.getElementById("addInfoBtn");
const addToCalendarBtn = document.getElementById("addToCalendarBtn");
const askBtn = document.getElementById("askBtn");
const jobSearchBtn = document.getElementById("jobSearchBtn");
const saveJobBtn = document.getElementById("saveJobBtn");
const reviewQuestionsBtn = document.getElementById("reviewQuestionsBtn");
const findCodeBtn = document.getElementById("findCodeBtn");
const matchScoreBtn = document.getElementById("matchScoreBtn");
const quickAccessSection = document.getElementById("quickAccessSection");
const quickAccessGrid = document.getElementById("quickAccessGrid");
const statusEl = document.getElementById("status");

openOptionsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

// chrome.downloads.download() needs a URL that outlives this popup. A
// blob: URL is scoped to this document — when saveAs:true opens a native
// Save dialog, the popup loses focus and MV3 closes it immediately, which
// invalidates the blob before the download can read it (a well-known
// Chrome extension gotcha). A data: URL is a self-contained string with no
// such dependency, so it survives the popup closing.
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

// Filenames are named after the company being applied to (from the AI's own
// best-guess "company" field, extracted from the scraped job page) rather
// than the applicant's own name — falls back to a bare "CV" when the
// company couldn't be determined, instead of a placeholder.
function cvFileName(company, ext) {
  const part = safeFileNamePart(company);
  return part ? `CV_${part}.${ext}` : `CV.${ext}`;
}

init();

const ASK_EXTERNAL_LABELS = { chatgpt: "Ask ChatGPT", claude: "Ask Claude" };

async function init() {
  const {
    cvData,
    calendarButtonIconMode,
    quickAccessButtons,
    askExternalMode,
    reviewQuestionsButtonVisible,
    findCodeButtonVisible,
    matchScoreButtonVisible,
  } = await chrome.storage.local.get([
    "cvData",
    "calendarButtonIconMode",
    "quickAccessButtons",
    "askExternalMode",
    "reviewQuestionsButtonVisible",
    "findCodeButtonVisible",
    "matchScoreButtonVisible",
  ]);
  renderSummary(cvData);

  // Defaults to shown — only hidden once the user explicitly turns it off in
  // Options → Appearance.
  reviewQuestionsBtn.classList.toggle("hidden", reviewQuestionsButtonVisible === false);
  findCodeBtn.classList.toggle("hidden", findCodeButtonVisible === false);
  matchScoreBtn.classList.toggle("hidden", matchScoreButtonVisible === false);

  // Button color itself is applied via a CSS custom property (--calendar-btn-bg,
  // set by shared/theme.js — same mechanism as --save-job-bg for saveJobBtn),
  // not here. This only handles the icon-vs-text display mode, which isn't a
  // color/theme concern.
  if (calendarButtonIconMode) {
    addToCalendarBtn.textContent = "📅";
    addToCalendarBtn.title = "Add to Calendar";
  }

  const askLabel = ASK_EXTERNAL_LABELS[askExternalMode] || "Ask AI";
  askBtn.textContent = askLabel;

  renderQuickAccessButtons(quickAccessButtons || []);
}

// Clipboard write with a manual-select fallback for older/blocked contexts —
// a Quick Access value has no backing element in the page, so the fallback
// here creates one, selects it, then removes it.
async function copyQuickAccessValue(value) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = value;
    tmp.style.position = "fixed";
    tmp.style.opacity = "0";
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand("copy");
    document.body.removeChild(tmp);
  }
}

// This popup can now also run as its own type:"popup" window (see the
// "Keep main window open" option in Options → Appearance) — a bare
// chrome.tabs.create({url}) with no windowId defaults to "the current
// window", which in that mode means the new tab opens *inside this same
// popup window* instead of the user's actual browser window. Look up a real
// type:"normal" window first and target it explicitly. When this is the
// native action popup (the default, not the "keep open" window), this
// behaves exactly as a bare chrome.tabs.create would have anyway.
async function openInNormalWindow(url) {
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    await chrome.tabs.create({ windowId: win.id, url });
  } catch {
    chrome.tabs.create({ url }); // no normal window found — fall back to the default target
  }
}

// chrome.tabs.create({url:"file://..."}) just VIEWS the file in a browser
// tab using whatever handling the browser itself has for that file type —
// fine for a PDF (Chrome has a built-in viewer), but a .docx/.xlsx just
// downloads or shows raw markup instead of opening in Word/Excel. There's
// no Chrome extension API to launch an arbitrary existing file path with
// its OS default app directly, so this downloads it (chrome.downloads.download
// can read a file:// source the same way chrome.tabs.create above does —
// needs "Allow access to file URLs" for this extension either way) into a
// tracked download, then opens THAT download with its default app
// (chrome.downloads.open) — same mechanism the Gmail sync feature already
// uses to open its generated Excel tracker. Note this opens a *copy* in the
// Downloads folder, not the original file in place — edits made there won't
// save back to the original path.
async function openLocalFileWithDefaultApp(path) {
  try {
    setStatus("Opening with the default application...");
    const downloadId = await chrome.downloads.download({
      url: "file://" + encodeURI(path),
      saveAs: false,
      conflictAction: "overwrite",
    });
    // chrome.downloads.open() is void in some Chrome versions,
    // promise-returning in others — cover both without assuming either.
    const maybePromise = chrome.downloads.open(downloadId);
    if (maybePromise && typeof maybePromise.then === "function") await maybePromise;
    setStatus("Opened with the default application.");
  } catch (err) {
    setStatus(err.message || "Couldn't open that file.", true);
  }
}

function renderQuickAccessButtons(buttons) {
  if (!buttons.length) return;

  quickAccessSection.classList.remove("hidden");
  quickAccessGrid.innerHTML = "";

  for (const entry of buttons) {
    const btn = document.createElement("button");
    btn.className = "quickAccessBtn";
    btn.style.backgroundColor = entry.color || "#2a8f3f";
    // entry.icon may be an emoji/short string, or a favicon image URL (set
    // via Options → Quick Access's brand/website icon pickers) — render
    // whichever it is.
    if (/^https?:\/\//i.test(entry.icon || "")) {
      const img = document.createElement("img");
      img.src = entry.icon;
      img.alt = "";
      img.style.width = "20px";
      img.style.height = "20px";
      img.style.objectFit = "contain";
      btn.appendChild(img);
    } else {
      btn.textContent = entry.icon || "";
    }
    // Always show something on hover, even if no label was set — the label
    // if there is one, otherwise the underlying text/link/file path itself.
    btn.title = entry.label || entry.value || "";

    btn.addEventListener("click", async () => {
      if (entry.type === "openFile") {
        if (entry.openWithApp) {
          await openLocalFileWithDefaultApp(entry.value);
        } else {
          openInNormalWindow("file://" + encodeURI(entry.value));
          setStatus("Opening the file in a new tab...");
        }
      } else if (entry.type === "openJobResults") {
        // type:"normal" (not "popup") — gives this window the full browser
        // toolbar, including back/forward, same reasoning as the Search
        // Jobs button in the popup itself.
        chrome.windows.create({
          url: chrome.runtime.getURL("windows/job-search-results.html"),
          type: "normal",
          width: 700,
          height: 800,
          focused: true,
        });
      } else {
        await copyQuickAccessValue(entry.value);
        setStatus("Copied.");
      }
    });

    quickAccessGrid.appendChild(btn);
  }
}

function renderSummary(cvData) {
  autofillBtn.disabled = !cvData;
  generateBtn.disabled = !cvData;
  generateCvDocxBtn.disabled = !cvData;
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
  makeCopyable(statusEl, text);
}

autofillBtn.addEventListener("click", handleAutofill);
generateBtn.addEventListener("click", handleGenerateCoverLetter);
generateCvDocxBtn.addEventListener("click", handleGenerateCvDocx);
addInfoBtn.addEventListener("click", () => {
  chrome.windows.create({ url: chrome.runtime.getURL("windows/add-resource.html"), type: "popup", width: 420, height: 460, focused: true });
});
addToCalendarBtn.addEventListener("click", handleAddToCalendar);
// Computed here (not in background.js) because a service worker has no
// `window`/`screen` object — this popup page does, since it's a real
// document. Reflects whichever display the popup itself opened on.
function askWindowBounds(position) {
  const width = 400;
  const height = 620;
  const margin = 20;
  const availW = window.screen.availWidth;
  const availH = window.screen.availHeight;
  switch (position) {
    case "top-left":
      return { left: margin, top: margin, width, height };
    case "top-right":
      return { left: Math.max(0, availW - width - margin), top: margin, width, height };
    case "bottom-left":
      return { left: margin, top: Math.max(0, availH - height - margin), width, height };
    case "bottom-right":
      return { left: Math.max(0, availW - width - margin), top: Math.max(0, availH - height - margin), width, height };
    case "center":
    default:
      return { left: Math.max(0, Math.round((availW - width) / 2)), top: Math.max(0, Math.round((availH - height) / 2)), width, height };
  }
}

const ASK_EXTERNAL_URLS = { chatgpt: "https://chatgpt.com", claude: "https://claude.ai/new" };

// A "tasks" companion window stuck to the left of the ChatGPT/Claude window,
// the pair centered on screen together — chatgpt.com/claude.ai can't be
// modified from here (no content script, no new permission), so this is the
// closest equivalent to having saved tasks available while you're in that
// chat: a small window of its own, positioned alongside. gap is 0 so the two
// windows sit flush against each other, reading as one connected panel;
// background.js closes the other one automatically when either is closed,
// so in practice there's one close button for the pair.
function pairedExternalWindowBounds() {
  const mainWidth = 900;
  const mainHeight = 700;
  const tasksWidth = 300;
  const gap = 0;
  const availW = window.screen.availWidth;
  const availH = window.screen.availHeight;

  const totalWidth = tasksWidth + gap + mainWidth;
  const left = Math.max(0, Math.round((availW - totalWidth) / 2));
  const top = Math.max(0, Math.round((availH - mainHeight) / 2));

  return {
    tasks: { left, top, width: tasksWidth, height: mainHeight },
    main: { left: left + tasksWidth + gap, top, width: mainWidth, height: mainHeight },
  };
}

askBtn.addEventListener("click", async () => {
  const { askWindowPosition = "center", askExternalMode } = await chrome.storage.local.get(["askWindowPosition", "askExternalMode"]);
  const externalUrl = ASK_EXTERNAL_URLS[askExternalMode];

  if (externalUrl) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Fetched and cleaned via Apify (background.js's fetchPageTextViaApify),
    // same as Find Questions/Find Code — not read directly out of the tab.
    // See Options → AI → Apify.
    let pendingPageCopyText = "";
    if (tab && tab.url) {
      setStatus("Fetching and preparing a clean page copy via Apify...");
      try {
        const response = await chrome.runtime.sendMessage({ type: "CLEAN_PAGE_COPY", url: tab.url });
        if (response && !response.error && response.summary) {
          pendingPageCopyText = response.summary;
          setStatus("");
        } else if (response && response.error) {
          // Left visible rather than cleared — see the same "don't
          // overwrite the real error" fix in handleReviewQuestions.
          setStatus(response.error, true);
        }
      } catch (err) {
        setStatus(err.message, true);
      }
    }
    await chrome.storage.local.set({ pendingPageCopyText });

    const { main, tasks } = pairedExternalWindowBounds();
    const tasksWindow = await chrome.windows.create({
      url: chrome.runtime.getURL("windows/ask-tasks.html"),
      type: "popup",
      ...tasks,
    });
    const mainWindow = await chrome.windows.create({ url: externalUrl, type: "popup", focused: true, ...main });
    // Lets background.js close the other window automatically when either
    // one is closed (see its chrome.windows.onRemoved listener).
    await chrome.storage.local.set({ askWindowPair: { mainId: mainWindow.id, tasksId: tasksWindow.id } });
    return;
  }

  const bounds = askWindowBounds(askWindowPosition);
  chrome.windows.create({ url: chrome.runtime.getURL("windows/ask.html"), type: "popup", focused: true, ...bounds });
});
saveJobBtn.addEventListener("click", handleSaveJob);
jobSearchBtn.addEventListener("click", handleSearchJobs);
reviewQuestionsBtn.addEventListener("click", handleReviewQuestions);
findCodeBtn.addEventListener("click", handleFindCode);
matchScoreBtn.addEventListener("click", handleMatchScore);

async function handleAutofill() {
  autofillBtn.disabled = true;
  try {
    setStatus("Scanning form fields on this page...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: fields }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scanFormsInPage,
    });

    if (!fields || !fields.length) {
      setStatus("No fillable form fields found on this page.");
      return;
    }

    const { cvData } = await chrome.storage.local.get("cvData");
    if (!cvData) {
      setStatus("Upload your CV first.", true);
      return;
    }

    setStatus(`Found ${fields.length} field(s). Asking AI to match them to your CV...`);
    const response = await warnIfSlow(
      chrome.runtime.sendMessage({ type: "MAP_FIELDS", fields, cvData }),
      () =>
        setStatus(
          "Still matching fields after 4 minutes — if this doesn't finish, check your API key/provider setup in Options → AI Providers.",
          true
        )
    );
    if (response.error) throw new Error(response.error);

    const fieldByIndex = new Map(fields.map((f) => [f.index, f]));
    const answers = (response.answers || []).filter((a) => {
      const field = fieldByIndex.get(a.index);
      return field && !isSensitiveField(field.label);
    });

    if (!answers.length) {
      setStatus("AI couldn't confidently match any fields. Fill the rest manually.");
      return;
    }

    const [{ result: report }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillFormsInPage,
      args: [answers],
    });

    const skipped = fields.length - report.filled;
    setStatus(
      `Verified ${report.filled} field(s). ${report.skills} skills added. ${report.failed.length ? "Check " + report.failed.join(", ") + "." : ""}${skipped > 0 ? ` ${skipped} left for you to complete.` : ""} Review everything before you submit.`
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    autofillBtn.disabled = false;
  }
}

const MIN_JOB_CONTEXT_LENGTH = 40;

// Resolves with the pasted text (trimmed), or null if the user cancels.
function promptForJobContext() {
  return new Promise((resolve) => {
    jobContextPasteInput.value = "";
    jobContextPasteBox.classList.remove("hidden");
    function cleanup() {
      jobContextPasteBox.classList.add("hidden");
      jobContextPasteContinueBtn.removeEventListener("click", onContinue);
      jobContextPasteCancelBtn.removeEventListener("click", onCancel);
    }
    function onContinue() {
      const text = jobContextPasteInput.value.trim();
      cleanup();
      resolve(text || null);
    }
    function onCancel() {
      cleanup();
      resolve(null);
    }
    jobContextPasteContinueBtn.addEventListener("click", onContinue);
    jobContextPasteCancelBtn.addEventListener("click", onCancel);
  });
}

// Fetches this page's job-posting text via Apify (background.js's
// fetchPageTextViaApify) — same extraction as Match Score/Find Questions/
// Find Code, replacing the old local document.body.innerText scrape here.
// If extraction comes up empty or too short (blocked page, login wall,
// heavy client-side rendering, etc.), shows a paste box so the user can
// supply the text themselves instead of silently generating from
// near-nothing. Returns null if the user cancels that prompt.
async function getJobContext(tab) {
  let text = "";
  try {
    const response = await chrome.runtime.sendMessage({ type: "FETCH_PAGE_TEXT", url: tab.url });
    if (response && !response.error) text = response.text || "";
  } catch {
    // Apify token missing/network error, etc. — fall through to the paste prompt.
  }
  if (text.trim().length >= MIN_JOB_CONTEXT_LENGTH) return text.slice(0, 6000);

  setStatus("Couldn't automatically read this page — paste the job posting's text below.", true);
  const pasted = await promptForJobContext();
  if (pasted == null) {
    setStatus("Cancelled.");
    return null;
  }
  return pasted.slice(0, 6000);
}

// Shows which tools/skills the job asks for are backed up by the
// applicant's real CV data (green, "matched") versus not shown anywhere in
// it (red, "missing") — reuses the exact same scoring the "Match Score"
// popup button runs (SCORE_JOB_MATCH_TEXT), just fed the jobContext already
// fetched for this generation instead of fetching the page again. Renders
// straight into `container`; silently does nothing on failure (a missing
// breakdown isn't worth blocking or cluttering the status line over, since
// the cover letter/CV itself already generated fine).
async function renderSkillCoverage(container, cvData, jobContext) {
  if (!jobContext) return;
  try {
    const response = await chrome.runtime.sendMessage({ type: "SCORE_JOB_MATCH_TEXT", text: jobContext, cvData });
    if (!response || response.error || response.found === false) return;

    const matched = response.matchedSkills || [];
    const missing = response.missingSkills || [];
    if (!matched.length && !missing.length) return;

    container.innerHTML = "";
    const buildRow = (heading, items, className) => {
      const h = document.createElement("p");
      h.className = "skillCoverageHeading";
      h.textContent = heading;
      container.appendChild(h);
      const row = document.createElement("div");
      row.className = "chipRow";
      for (const item of items) {
        const chip = document.createElement("span");
        chip.className = `chip ${className}`;
        chip.textContent = item;
        row.appendChild(chip);
      }
      container.appendChild(row);
    };
    if (matched.length) buildRow("Covered in your CV", matched, "matched");
    if (missing.length) buildRow("Not shown in your CV", missing, "missing");
    container.classList.remove("hidden");
  } catch {
    // Best-effort only — see comment above.
  }
}

// Bare "try to auto-extract" step, with no paste fallback of its own —
// unlike getJobContext above (still used by Generate CV), which also shows
// this popup's own inline paste box on failure. handleGenerateCoverLetter
// below deliberately never falls back to that box: it only works while this
// action popup stays open and focused, but a real action popup closes the
// instant it loses focus — exactly what happens the moment the user
// switches to the job's own tab to go copy its text, silently killing the
// whole in-progress request. So this always hands off to background.js
// instead (PREPARE_COVER_LETTER), which opens a real window that doesn't
// have that problem, regardless of whether extraction here succeeded.
async function fetchPageTextOrNull(tab) {
  let text = "";
  try {
    const response = await chrome.runtime.sendMessage({ type: "FETCH_PAGE_TEXT", url: tab.url });
    if (response && !response.error) text = response.text || "";
  } catch {
    // fall through — null return signals the caller to hand off to the paste-fallback flow
  }
  return text.trim().length >= MIN_JOB_CONTEXT_LENGTH ? text.slice(0, 6000) : null;
}

const SLOW_GENERATION_WARNING_MS = 4 * 60 * 1000;

// Doesn't touch or abort `promise` itself — the AI call it's wrapping might
// still finish fine — this just surfaces a hint if it's taking unusually
// long, since a hung request with no other feedback (stuck on "Writing a
// tailored cover letter...") looks identical to "generate cover letter does
// not work" whether the actual cause is a slow provider or a broken/missing
// API key.
function warnIfSlow(promise, onSlow) {
  const timer = setTimeout(onSlow, SLOW_GENERATION_WARNING_MS);
  return promise.finally(() => clearTimeout(timer));
}

// Always hands off to background.js after (at most) one auto-extraction
// attempt — never generates directly from here anymore. This action popup
// closes the instant it loses focus (a real action popup, not a window —
// see openPopupAsWindow), which would silently kill an in-progress request
// the moment the user does anything that takes focus away, e.g. switching
// tabs, or the review window below itself taking focus. background.js's
// windows/job-context-paste.html window (opened by PREPARE_COVER_LETTER,
// see handlePrepareCoverLetter in background.js — same flow that used to be
// paste-fallback-only, now always used) shows the extracted job text either
// way — pre-filled and editable if extraction found something, empty with a
// "paste it yourself" prompt if it didn't — plus a field for any extra info
// to fold into the letter, and only starts generating once the user clicks
// Generate there. That entire rest of the flow (generation, opening the
// result window) then runs independently of this popup too.
async function handleGenerateCoverLetter() {
  generateBtn.disabled = true;
  try {
    const { cvData, coverLetterText } = await chrome.storage.local.get(["cvData", "coverLetterText"]);
    if (!cvData) {
      setStatus("Upload your CV first.", true);
      return;
    }

    setStatus("Fetching this page via Apify for job context...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const jobContext = await fetchPageTextOrNull(tab);

    const { coverLetterFormat } = await chrome.storage.local.get("coverLetterFormat");
    chrome.runtime.sendMessage({
      type: "PREPARE_COVER_LETTER",
      jobContext: jobContext || "",
      extractionFailed: jobContext == null,
      cvData,
      coverLetterText,
      coverLetterFormat,
    });
    // Intentionally not awaited above — see the doc comment above.
    setStatus(
      jobContext == null
        ? "Couldn't automatically read this page — opening a window for you to add the job info yourself."
        : "Opening a window to review the job info before generating..."
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    generateBtn.disabled = false;
  }
}

async function handleGenerateCvDocx() {
  generateCvDocxBtn.disabled = true;
  cvDocxResult.classList.add("hidden");
  cvDocxSkillCoverage.classList.add("hidden");
  try {
    const { cvData, cvStyle } = await chrome.storage.local.get(["cvData", "cvStyle"]);
    if (!cvData) {
      setStatus("Upload your CV first.", true);
      return;
    }

    setStatus("Fetching this page via Apify for job context...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const jobContext = await getJobContext(tab);
    if (jobContext == null) return;

    setStatus("Tailoring your CV for this job...");

    const { cvFormat } = await chrome.storage.local.get("cvFormat");
    if (cvFormat === "latex") {
      const latexResponse = await chrome.runtime.sendMessage({ type: "GENERATE_LATEX_CV", cvData, jobContext });
      if (latexResponse.error) throw new Error(latexResponse.error);
      await chrome.storage.local.set({
        pendingLatexResult: { type: "cv", ...latexResponse, generatedAt: Date.now() },
      });
      chrome.windows.create({ url: chrome.runtime.getURL("windows/latex-result.html"), type: "popup", width: 1400, height: 850, focused: true });
      setStatus("Tailored CV ready — opened in a new window.");
      return;
    }

    const response = await chrome.runtime.sendMessage({ type: "GENERATE_CV_DOCX", cvData, jobContext });
    if (response.error) throw new Error(response.error);

    const { openGenerateInWindow } = await chrome.storage.local.get("openGenerateInWindow");
    if (openGenerateInWindow) {
      await chrome.storage.local.set({
        pendingGenerateResult: {
          type: "cv",
          tailoredCv: response.tailoredCv,
          company: response.company,
          jobContext,
          cvStyle,
          generatedAt: Date.now(),
        },
      });
      // Wider than the other windows/*.html popups — this one shows the
      // editor and a live PDF preview side by side (see generate-result.html).
      chrome.windows.create({ url: chrome.runtime.getURL("windows/generate-result.html"), type: "popup", width: 1400, height: 850, focused: true });
      setStatus("Tailored CV ready — opened in a new window.");
      return;
    }

    const bytes = generateStyledCvDocx(cvJsonToStyledCvView(response.tailoredCv, cvStyle));
    const url = bytesToDataUrl(bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const filename = cvFileName(response.company, "docx");

    await chrome.downloads.download({ url, filename, saveAs: true });
    setStatus("Tailored CV downloaded as a Word document. Review it before sending.");
    cvDocxResult.classList.remove("hidden");
    renderSkillCoverage(cvDocxSkillCoverage, cvData, jobContext);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    generateCvDocxBtn.disabled = false;
  }
}

// Extraction, storage, and the actual downloads all happen in the
// background service worker (not here), so the save still completes even
// if this popup closes mid-flight (e.g. the user clicks away) before the
// response comes back.
async function handleSaveJob() {
  saveJobBtn.disabled = true;
  try {
    setStatus("Reading this page for job details...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: scraped }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeJobContextInPage,
    });
    const jobContext = [scraped.title, scraped.metaDesc, scraped.bodyText].filter(Boolean).join("\n\n").slice(0, 6000);

    setStatus("Extracting job details and saving...");
    chrome.runtime.sendMessage({ type: "SAVE_JOB", jobContext, url: tab.url || "" }).then((response) => {
      if (response && !response.error) {
        setStatus(`Saved "${response.job.title || "this job"}".`);
      } else if (response && response.error) {
        setStatus(response.error, true);
      }
    });
    // Intentionally not awaited above — see the doc comment for why.
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    saveJobBtn.disabled = false;
  }
}

// Scrapes whatever page is currently open — a job posting, an email, or
// anything else — exactly like handleSaveJob does, and asks the AI to find
// a single dated event in it. The user reviews/edits the result and adds it
// to Google or Apple Calendar from the small window this opens.
async function handleAddToCalendar() {
  addToCalendarBtn.disabled = true;
  let event = null;
  let failureReason = "";
  try {
    setStatus("Reading this page for an event...");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result: scraped }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeJobContextInPage,
    });
    const pageContext = [scraped.title, scraped.metaDesc, scraped.bodyText].filter(Boolean).join("\n\n").slice(0, 6000);

    setStatus("Asking AI to find an event on this page...");
    const response = await chrome.runtime.sendMessage({ type: "EXTRACT_EVENT", pageContext });
    if (response.error) failureReason = response.error;
    else if (!response.event || response.event.found === false) failureReason = "No event with a date was found on this page.";
    else event = response.event;
  } catch (err) {
    failureReason = err.message;
  }

  // Either way the window opens: with the extracted event pre-filled, or —
  // if anything in reading/extracting failed — empty, with a paste box so
  // the text (or the details themselves) can be supplied by hand instead of
  // the button just flashing an error in this small popup.
  try {
    await chrome.storage.local.set({ pendingCalendarEvent: event || { extractionFailed: true, failureReason } });
    chrome.windows.create({ url: chrome.runtime.getURL("windows/add-calendar-event.html"), type: "popup", width: 420, height: 680, focused: true });
    setStatus(
      event ? "Event found — opened in a new window." : "Couldn't read an event automatically — opened a window so you can paste it yourself.",
      !event
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    addToCalendarBtn.disabled = false;
  }
}

// Asks the AI (with its native web-search tool forced on in background.js)
// to find current job postings matching the saved CV. No page scraping here
// — unlike Save this job/Add to Calendar, this doesn't depend on which page
// is open at all.
async function handleSearchJobs() {
  const { cvData } = await chrome.storage.local.get("cvData");
  if (!cvData) {
    setStatus("Upload your CV first.", true);
    return;
  }

  jobSearchBtn.disabled = true;
  try {
    setStatus("Searching for matching jobs — this can take a little while...");
    const response = await chrome.runtime.sendMessage({ type: "SEARCH_JOBS", cvData });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    const newJobs = response.jobs;
    // type:"normal" (not "popup") gives this window a real toolbar,
    // including back/forward — a plain "popup" window has no navigation
    // chrome at all, which isn't something a content script can add.
    chrome.windows.create({ url: chrome.runtime.getURL("windows/job-search-results.html"), type: "normal", width: 700, height: 800, focused: true });
    setStatus(
      newJobs.length
        ? `Found ${newJobs.length} new job(s) — added to your saved list.`
        : "No new jobs found beyond what's already saved."
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    jobSearchBtn.disabled = false;
  }
}

// Scans this page for open-ended questions, then opens
// windows/page-questions.html to list them — Remove or have the AI Answer
// each one from there (answering is a per-question action, done in that
// window, not here). Both finding the questions and answering them go
// through the AI (REVIEW_PAGE_QUESTIONS / ANSWER_PAGE_QUESTION in
// background.js) — general/technical questions (not just ones about the
// applicant personally) are answered from the model's own knowledge.
async function handleReviewQuestions() {
  reviewQuestionsBtn.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) {
      setStatus("Couldn't find this page's URL.", true);
      return;
    }

    // Fetched and cleaned via Apify (background.js's fetchPageTextViaApify),
    // not read directly out of the tab — see Options → AI → Apify.
    setStatus("Fetching and reading this page via Apify...");
    const response = await chrome.runtime.sendMessage({ type: "REVIEW_PAGE_QUESTIONS", url: tab.url });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    await chrome.storage.local.set({
      pendingPageQuestions: (response.questions || []).map((text) => ({ id: crypto.randomUUID(), text })),
    });
    chrome.windows.create({ url: chrome.runtime.getURL("windows/page-questions.html"), type: "popup", width: 480, height: 700, focused: true });
    setStatus(
      response.questions && response.questions.length
        ? `Found ${response.questions.length} question(s).`
        : `No questions found (${response.scannedChars || 0} character(s) scanned).`
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    reviewQuestionsBtn.disabled = false;
  }
}

// Same Apify-extraction pattern as handleReviewQuestions above, looking for
// Python code defining a "basic_processor" function instead of questions.
async function handleFindCode() {
  findCodeBtn.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) {
      setStatus("Couldn't find this page's URL.", true);
      return;
    }

    setStatus("Fetching and reading this page via Apify...");
    const response = await chrome.runtime.sendMessage({ type: "FIND_BASIC_PROCESSOR_CODE", url: tab.url });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    await chrome.storage.local.set({
      pendingCodeSnippets: (response.snippets || []).map((code) => ({ id: crypto.randomUUID(), code })),
    });
    chrome.windows.create({ url: chrome.runtime.getURL("windows/code-finder.html"), type: "popup", width: 700, height: 800, focused: true });
    setStatus(
      response.snippets && response.snippets.length
        ? `Found ${response.snippets.length} snippet(s).`
        : `No basic_processor code found (${response.scannedChars || 0} character(s) scanned).`
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    findCodeBtn.disabled = false;
  }
}

// Same Apify-extraction pattern as handleReviewQuestions/handleFindCode
// above, plus the applicant's saved cvData — the AI scores how well this
// page's job posting fits it, listing matched vs. missing skills.
async function handleMatchScore() {
  matchScoreBtn.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) {
      setStatus("Couldn't find this page's URL.", true);
      return;
    }
    const { cvData } = await chrome.storage.local.get("cvData");
    if (!cvData) {
      setStatus("Upload your CV first (Options → Info).", true);
      return;
    }

    setStatus("Fetching this page via Apify and scoring it against your CV...");
    const response = await chrome.runtime.sendMessage({ type: "SCORE_JOB_MATCH", url: tab.url, cvData });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    // lastMatchedJobUrl lets the Match Score window's "Check this page" and
    // "Compare with a different CV" re-run against this same job without
    // needing to look up "the active tab" from inside that standalone
    // window — chrome.windows.getLastFocused({populate:true}) has turned
    // out to throw natively on some browsers there (see job-match.js).
    await chrome.storage.local.set({ pendingJobMatch: response, lastMatchedJobUrl: tab.url });
    chrome.windows.create({ url: chrome.runtime.getURL("windows/job-match.html"), type: "popup", width: 480, height: 640, focused: true });
    setStatus(`Score: ${response.score}/100.`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    matchScoreBtn.disabled = false;
  }
}

// ---- Functions below are injected into the target page via chrome.scripting.executeScript. ----
// They must be fully self-contained (no references to variables outside their own body).

function scanFormsInPage() {
  function getLabelText(el) {
    if (el.labels && el.labels.length) {
      return Array.from(el.labels)
        .map((l) => l.innerText)
        .join(" ")
        .trim();
    }
    const aria = el.getAttribute("aria-label");
    if (aria) return aria.trim();
    const ids = el.getAttribute("aria-labelledby");
    if (ids) {
      const label = ids.split(/\s+/).map(id => document.getElementById(id)?.innerText).filter(Boolean).join(" ");
      if (label) return label;
    }
    const group = el.closest('[data-automation-id^="formField"], [role="group"]');
    const caption = group?.querySelector("label,legend")?.innerText;
    if (caption) return caption;
    const describedBy = el.getAttribute("aria-describedby");
    if (describedBy) {
      const d = document.getElementById(describedBy);
      if (d && d.innerText) return d.innerText.trim();
    }
    const closestLabel = el.closest("label");
    if (closestLabel) return closestLabel.innerText.trim();
    const container = el.closest("div, fieldset, li, tr, p");
    if (container) {
      const labelEl = container.querySelector("label, legend, .label");
      if (labelEl && labelEl !== el) return labelEl.innerText.trim();
    }
    if (el.placeholder) return el.placeholder.trim();
    return el.name || el.id || "";
  }

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  const SKIP_TYPES = new Set(["hidden", "password", "file", "submit", "button", "image", "reset", "checkbox", "radio"]);

  document.querySelectorAll("[data-cv-autofill-idx]").forEach(el => el.removeAttribute("data-cv-autofill-idx"));
  const widgets = '[role="combobox"],[aria-haspopup="listbox"],[data-automation-id="selectWidget"]';
  const fields = [];
  for (const el of document.querySelectorAll("input,textarea,select," + widgets)) {
    if (!isVisible(el) || el.disabled || el.matches('[aria-disabled="true"],[type="submit"],[type="reset"]')) continue;
    const native = el.matches("select");
    const combo = !native && (el.matches(widgets) || el.hasAttribute("aria-autocomplete") ||
      el.closest('[role="combobox"],[data-automation-id="multiSelectContainer"]'));
    if (!native && !el.matches("input,textarea") &&
        (el.querySelector("input,select") || el.type === "submit" && el.form)) continue;
    if (SKIP_TYPES.has(el.type) && !(combo && el.matches("button"))) continue;
    if ((!combo && el.readOnly) || (native && el.multiple)) continue;
    const label = getLabelText(el);
    const skills = el.matches("input") && /\bskills?\b/i.test([label, el.placeholder, el.name, el.id].join(" ")) &&
      (combo || el.closest('[class*="tags" i],[class*="token" i]') || /enter|keyword|add skill/i.test(el.placeholder));
    if (el.matches("input,textarea") && el.value.trim()) continue;
    const index = fields.length;
    el.setAttribute("data-cv-autofill-idx", index);
    fields.push({
      index, label, name: el.name || "", id: el.id, tag: el.localName,
      type: skills ? "skills" : combo ? "combobox" : el.type,
      options: native ? Array.from(el.options).filter(o => !o.disabled).map(o => o.text.trim()) : undefined
    });
  }
  return fields;
}

async function fillFormsInPage(answers) {
  const report = { filled: 0, skills: 0, failed: [] };
  const norm = s => String(s ?? "").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function waitFor(test) {
    for (let n = 0; n < 20; n++) {
      if (test()) return true;
      await sleep(100);
    }
    return false;
  }
  function write(el, value) {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
    if (!setter) return;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
  const listSelector = '[role="listbox"],[data-automation-id="promptOptions"]';
  function list(el, group) {
    const owner = el.closest("[aria-controls],[aria-owns]") || el;
    const ids = owner.getAttribute("aria-controls") || owner.getAttribute("aria-owns");
    if (ids) return ids.split(/\s+/).map(id => document.getElementById(id)).find(l => l && visible(l));
    const local = [...group.querySelectorAll(listSelector)].filter(visible);
    if (local.length) return local.length === 1 ? local[0] : null;
    const open = [...document.querySelectorAll(listSelector)].filter(visible);
    return open.length === 1 && (document.activeElement === el || el.getAttribute("aria-expanded") === "true") ? open[0] : null;
  }
  async function choose(el, value, skills) {
    const group = el.closest('[data-automation-id^="formField"],[data-automation-id="multiSelectContainer"],[role="group"],[class*="tags" i]') || el.parentElement;
    const token = () => [...group.querySelectorAll('[data-automation-id="selectedItem"],[data-automation-id="selectedItemList"] li,[class*="chip" i],[class*="multiValue"],[class*="tag" i], [data-value], [role="listitem"]')]
      .some(t => !t.closest(listSelector) && visible(t) && [t.innerText,t.dataset.value,t.getAttribute("aria-label")].some(s => norm(s).replace(/\s*×$/, "") === norm(value)));
    if (skills && token()) return true;
    const editable = el.matches("input") && !el.readOnly;
    if (editable && el.value) return false;
    el.focus();
    if (!list(el, group)) el.click();
    if (editable) write(el, value);
    let match;
    await waitFor(() => {
      const menu = list(el, group);
      if (!menu) return false;
      const options = [...menu.querySelectorAll('[role="option"],[data-automation-id="promptOption"]')]
        .filter(o => visible(o) && !o.closest('[aria-disabled="true"],:disabled') && norm(o.innerText) === norm(value));
      match = options.length === 1 ? options[0] : null;
      return match;
    });
    if (match && !match.closest('a,button[type="submit"]') && !(match.form && match.type === "submit")) match.click();
    else if (skills && editable && !list(el,group) && !el.hasAttribute("aria-autocomplete") && !el.matches('[role="combobox"]')) {
      for (const type of ["keydown","keyup"]) el.dispatchEvent(new KeyboardEvent(type,{ key:"Enter",code:"Enter",bubbles:true,cancelable:true }));
    } else {
      if (editable && el.value === value) write(el, "");
      el.blur();
      return false;
    }
    await sleep(140);
    const accepted = await waitFor(() => skills ? token() :
      el.isConnected && !list(el, group) && el.getAttribute("aria-invalid") !== "true" &&
      [el.value,el.innerText,el.getAttribute("aria-valuetext")].some(s => norm(s) === norm(value)));
    if (!accepted && editable && el.value === value) write(el, "");
    if (accepted && skills) report.skills++;
    return accepted;
  }
  for (const { index, value, type, label } of answers) {
    if (!Number.isInteger(index)) continue;
    const el = document.querySelector('[data-cv-autofill-idx="' + index + '"]');
    let ok = false;
    try {
      if (!el || el.disabled || !visible(el)) throw Error();
      if (type === "skills" || type === "combobox") {
        ok = true;
        for (const item of [].concat(value)) {
          if (!el.isConnected || !await choose(el,item,type === "skills")) ok = false;
        }
      } else {
        const select = el.matches("select");
        if (!select && el.value.trim()) throw Error();
        const enabled = select && [...el.options].filter(o => !o.matches(":disabled") && o.value);
        let options = select && enabled.filter(o => norm(o.text) === norm(value));
        if (select && !options.length) options = enabled.filter(o => o.value === value);
        if (select && options.length !== 1) throw Error();
        const expected = select ? options[0].value : String(value);
        write(el,expected);
        el.dispatchEvent(new Event("change",{bubbles:true}));
        el.dispatchEvent(new Event("blur",{bubbles:true}));
        await sleep(140);
        ok = el.isConnected && el.value === expected && el.validity.valid && el.getAttribute("aria-invalid") !== "true";
      }
    } catch { ok = false; }
    if (ok) report.filled++;
    else report.failed.push(label || "field " + (index + 1));
  }
  return report;
}

function scrapeJobContextInPage() {
  const title = document.title || "";
  const metaDesc =
    document.querySelector('meta[name="description"]')?.content ||
    document.querySelector('meta[property="og:description"]')?.content ||
    "";
  const bodyText = document.body ? document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 4000) : "";
  return { title, metaDesc, bodyText };
}


document.getElementById("discoverDesk").onclick = async function () {
  const output = document.getElementById("deskStatus");
  this.disabled = true;
  output.textContent = "Searching job boards…";
  try {
    const n = await careerRequest("discover");
    output.textContent = n + " new matches · Review in T-802 → Jobs";
  } catch (e) { output.textContent = e.message; }
  finally { this.disabled = false; }
};

chrome.storage.local.get(["releaseCheck","weeklyUpdates"]).then(({releaseCheck,weeklyUpdates = true}) => {
  if (!weeklyUpdates || !releaseCheck?.available || releaseCheck.build !== chrome.runtime.getManifest().version) return;
  const notice = document.getElementById("upgradeNotice");
  notice.hidden = false;
  notice.textContent = "Update to B " + releaseCheck.version + "? Review update";
  notice.onclick = () => chrome.tabs.create({url:chrome.runtime.getURL("options/options.html#updates")});
});
