const checkAgainBtn = document.getElementById("checkAgainBtn");
const matchResultWrap = document.getElementById("matchResultWrap");
const matchEmpty = document.getElementById("matchEmpty");
const scoreBadge = document.getElementById("scoreBadge");
const scoreJobTitle = document.getElementById("scoreJobTitle");
const scoreSalary = document.getElementById("scoreSalary");
const scoreSummary = document.getElementById("scoreSummary");
const matchedChipsEl = document.getElementById("matchedChips");
const missingChipsEl = document.getElementById("missingChips");
const topMissingKeywordsEl = document.getElementById("topMissingKeywords");
const pasteBox = document.getElementById("pasteBox");
const pasteTextarea = document.getElementById("pasteTextarea");
const scorePastedBtn = document.getElementById("scorePastedBtn");
const compareCvBtn = document.getElementById("compareCvBtn");
const compareCvFileInput = document.getElementById("compareCvFileInput");
const compareResultWrap = document.getElementById("compareResultWrap");
const compareFileLabel = document.getElementById("compareFileLabel");
const compareScoreBadge = document.getElementById("compareScoreBadge");
const compareScoreJobTitle = document.getElementById("compareScoreJobTitle");
const compareScoreSummary = document.getElementById("compareScoreSummary");
const compareMatchedChipsEl = document.getElementById("compareMatchedChips");
const compareMissingChipsEl = document.getElementById("compareMissingChips");
const compareTopMissingKeywordsEl = document.getElementById("compareTopMissingKeywords");
const statusEl = document.getElementById("status");

// Set whenever the default-CV result renders, so the "Compare with a
// different CV" score can show a +/- delta against it.
let defaultScore = null;

function setStatus(text, isError = false) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

init();

async function init() {
  const { pendingJobMatch } = await chrome.storage.local.get("pendingJobMatch");
  if (pendingJobMatch) {
    renderResult(pendingJobMatch);
  } else {
    matchEmpty.classList.remove("hidden");
  }
  checkAgainBtn.addEventListener("click", checkThisPage);
  scorePastedBtn.addEventListener("click", scorePastedText);
  compareCvBtn.addEventListener("click", startCompareWithNewCv);
  compareCvFileInput.addEventListener("change", compareWithNewCv);
}

function startCompareWithNewCv() {
  compareCvFileInput.click();
}

// This window isn't attached to any browser tab (it's its own standalone
// window, opened from the popup), so it has to look at the most recently
// focused *normal* browser window instead, and use its active tab.
// chrome.tabs.query is used here rather than the more roundabout
// chrome.windows.getLastFocused({populate:true}) + manually finding the
// active tab in its `tabs` array — that combination has turned out to
// throw natively on some browsers ("null is not an object (evaluating
// 't.active')"), seemingly from inside the browser's own implementation
// rather than anything reachable from our own code, so no amount of
// guarding our own callback fixes it. windowType:"normal" keeps this from
// ever matching *this* extension window itself (a type:"popup" window).
async function getActiveTabInLastFocusedWindow() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: "normal" });
  const tab = tabs && tabs[0];
  if (!tab) throw new Error("Couldn't find the page to check — make sure a regular browser tab is open.");
  return tab;
}

// The job URL used the very first time this window was opened (see
// popup.js's handleMatchScore) — a reliable fallback for "Compare with a
// different CV" below, which is inherently about checking against *this
// same job* rather than "whatever tab happens to be active right now", so
// there's no real need to re-detect the active tab for it at all.
async function getLastMatchedJobUrl() {
  const { lastMatchedJobUrl } = await chrome.storage.local.get("lastMatchedJobUrl");
  return lastMatchedJobUrl || null;
}

// Color the score badge on a red -> amber -> green ramp so the number reads
// at a glance without staring at the digits.
function scoreColor(score) {
  if (score >= 75) return "#2a8f3f";
  if (score >= 50) return "#c98a1a";
  return "#c9342a";
}

async function checkThisPage() {
  checkAgainBtn.disabled = true;
  setStatus("Fetching this page via Apify and scoring it against your CV...");
  try {
    const tab = await getActiveTabInLastFocusedWindow();
    if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
      setStatus("This isn't a regular web page — switch to the job posting's tab and try again.", true);
      return;
    }
    const { cvData } = await chrome.storage.local.get("cvData");
    if (!cvData) {
      setStatus("Upload your CV first (Options → Info) so there's something to score against.", true);
      return;
    }

    const response = await chrome.runtime.sendMessage({ type: "SCORE_JOB_MATCH", url: tab.url, cvData });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    await chrome.storage.local.set({ pendingJobMatch: response, lastMatchedJobUrl: tab.url });
    renderResult(response);
    setStatus(
      response.found === false ? `Scanned ${response.scannedChars || 0} character(s) of page text.` : ""
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    checkAgainBtn.disabled = false;
  }
}

async function scorePastedText() {
  const text = pasteTextarea.value.trim();
  if (!text) {
    setStatus("Paste the job posting's text first.", true);
    return;
  }
  scorePastedBtn.disabled = true;
  setStatus("Scoring the pasted text against your CV...");
  try {
    const { cvData } = await chrome.storage.local.get("cvData");
    if (!cvData) {
      setStatus("Upload your CV first (Options → Info) so there's something to score against.", true);
      return;
    }
    const response = await chrome.runtime.sendMessage({ type: "SCORE_JOB_MATCH_TEXT", text, cvData });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }
    // No URL for pasted text — clear any stale one from a previous page so
    // "Compare with a different CV" doesn't silently score against the
    // wrong job.
    await chrome.storage.local.set({ pendingJobMatch: response });
    await chrome.storage.local.remove("lastMatchedJobUrl");
    renderResult(response);
    setStatus(response.found === false ? "Still couldn't find a job posting in that text." : "");
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    scorePastedBtn.disabled = false;
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Parses the newly-picked PDF into CV data via a one-off, non-destructive
// read (PARSE_CV_TEMP — never touches the saved "cvData"), then scores the
// same job page against it, so a rewritten résumé can be checked against
// this job without ever overwriting or blending into the real saved CV.
async function compareWithNewCv() {
  const file = compareCvFileInput.files && compareCvFileInput.files[0];
  compareCvFileInput.value = ""; // allow re-picking the same file later
  if (!file) return;

  compareCvBtn.disabled = true;
  setStatus(`Reading ${file.name} and scoring it against this job...`);
  try {
    // Prefer the job URL from when this window was first opened — this is
    // a comparison against *that same job*, not whatever tab happens to be
    // active right now, so there's nothing to gain from re-detecting the
    // active tab here (and it sidesteps the tab-lookup crash entirely).
    // Falls back to re-detecting the active tab if that's missing *or*
    // isn't actually a regular web page (e.g. a stale value predating this
    // caching, or the tab having since navigated to a chrome://... page) —
    // trusting it blindly would otherwise surface as a confusing Apify
    // "not a valid URL" error instead of a real page ever being read.
    const isHttpUrl = (u) => typeof u === "string" && /^https?:\/\//i.test(u);
    let url = await getLastMatchedJobUrl();
    if (!isHttpUrl(url)) {
      const tab = await getActiveTabInLastFocusedWindow();
      url = tab.url;
    }
    if (!isHttpUrl(url)) {
      setStatus("Couldn't find this job's page — switch to its tab and click \"Check this page\" first.", true);
      return;
    }

    const base64 = await fileToBase64(file);
    const parseResponse = await chrome.runtime.sendMessage({
      type: "PARSE_CV_TEMP",
      documents: [{ isPdf: true, base64 }],
    });
    if (parseResponse.error) {
      setStatus(parseResponse.error, true);
      return;
    }

    const scoreResponse = await chrome.runtime.sendMessage({
      type: "SCORE_JOB_MATCH",
      url,
      cvData: parseResponse.cvData,
    });
    if (scoreResponse.error) {
      setStatus(scoreResponse.error, true);
      return;
    }

    renderCompareResult(file.name, scoreResponse);
    setStatus(scoreResponse.found === false ? "Still couldn't find a job posting on this page." : "");
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    compareCvBtn.disabled = false;
  }
}

function renderCompareResult(fileName, result) {
  compareResultWrap.classList.remove("hidden");

  let deltaHtml = "";
  if (defaultScore != null && result.found !== false) {
    const delta = result.score - defaultScore;
    const cls = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const sign = delta > 0 ? "+" : "";
    deltaHtml = ` (vs your default CV: <span class="scoreDelta ${cls}">${sign}${delta}</span>)`;
  }
  compareFileLabel.innerHTML = `${escapeHtml(fileName)}${deltaHtml}`;

  compareScoreBadge.textContent = String(result.score);
  compareScoreBadge.style.background = scoreColor(result.score);
  compareScoreJobTitle.textContent = result.jobTitle || "This job posting";
  compareScoreSummary.textContent = result.summary || "";

  renderChips(compareMatchedChipsEl, result.matchedSkills || [], "matched", "No clear matches found.");
  renderChips(compareMissingChipsEl, result.missingSkills || [], "missing", "Nothing missing — full coverage.");
  renderChips(compareTopMissingKeywordsEl, result.topMissingKeywords || [], "keyword", "No specific keywords to add.");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderResult(result) {
  matchEmpty.classList.add("hidden");
  matchResultWrap.classList.remove("hidden");
  pasteBox.classList.toggle("hidden", result.found !== false);
  defaultScore = result.found === false ? null : result.score;

  scoreBadge.textContent = String(result.score);
  scoreBadge.style.background = scoreColor(result.score);
  scoreJobTitle.textContent = result.jobTitle || "This job posting";
  renderSalary(result);
  scoreSummary.textContent = result.summary || "";

  renderChips(matchedChipsEl, result.matchedSkills || [], "matched", "No clear matches found.");
  renderChips(missingChipsEl, result.missingSkills || [], "missing", "Nothing missing — full coverage.");
  renderChips(topMissingKeywordsEl, result.topMissingKeywords || [], "keyword", "No specific keywords to add.");
}

function formatSalaryAmount(amount, currency) {
  const num = amount.toLocaleString();
  // A currency CODE (e.g. "USD") reads better after the number; a symbol
  // (e.g. "$", "€") reads better before it.
  return currency && currency.length > 1 ? `${num} ${currency}` : `${currency}${num}`;
}

function renderSalary(result) {
  const { salaryMin = 0, salaryMax = 0, salaryCurrency = "", salaryPeriod = "", salarySource } = result;
  if (!salaryMin && !salaryMax) {
    scoreSalary.textContent = "Salary: not stated, and no reliable estimate found.";
    scoreSalary.classList.add("unknown");
    return;
  }
  scoreSalary.classList.remove("unknown");
  const period = salaryPeriod ? `/${salaryPeriod}` : "";
  const range =
    salaryMin === salaryMax
      ? `${formatSalaryAmount(salaryMin, salaryCurrency)}${period}`
      : `from ${formatSalaryAmount(salaryMin, salaryCurrency)} until ${formatSalaryAmount(salaryMax, salaryCurrency)}${period}`;
  scoreSalary.textContent = `💰 ${range} ${salarySource === "posting" ? "(from posting)" : "(estimated)"}`;
}

function renderChips(container, items, className, emptyText) {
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
    chip.className = `chip ${className}`;
    chip.textContent = item;
    container.appendChild(chip);
  }
}
