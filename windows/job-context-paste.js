const messageEl = document.getElementById("message");
const jobContextInput = document.getElementById("jobContextInput");
const extraInfoInput = document.getElementById("extraInfoInput");
const startGenerateBtn = document.getElementById("startGenerateBtn");
const cancelBtn = document.getElementById("cancelBtn");
const statusEl = document.getElementById("status");

let requestId = null;

function setStatus(text, isError = false) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

init();

// Shown before every "Generate cover letter" — not only when automatic
// extraction fails — so there's always a chance to review/correct what was
// found (or supply it yourself) and add any extra instructions, before
// generation starts. pendingCoverLetterPrep.jobContext pre-fills the
// textarea when extraction found something; extractionFailed only changes
// the wording of the message above it.
async function init() {
  const { pendingCoverLetterPrep } = await chrome.storage.local.get("pendingCoverLetterPrep");
  requestId = (pendingCoverLetterPrep && pendingCoverLetterPrep.requestId) || null;
  jobContextInput.value = (pendingCoverLetterPrep && pendingCoverLetterPrep.jobContext) || "";
  messageEl.textContent =
    pendingCoverLetterPrep && pendingCoverLetterPrep.extractionFailed
      ? "Couldn't automatically read this page — paste the job posting's text below."
      : "Here's what was found on the page — review, edit, or replace it, then add anything else to consider below.";
}

// Written to storage rather than sent as a runtime message — background.js
// picks this up via a top-level chrome.storage.onChanged listener, which
// (unlike a listener tied to one in-flight message/Promise) keeps working
// even if the service worker gets torn down and restarted while this window
// sits open waiting on you, e.g. while you're still reviewing/editing the
// text. That's the whole point of this being its own real window instead of
// a box inside the extension's popup: the popup closes the instant it loses
// focus (including to this window), which would otherwise silently kill
// this request.
startGenerateBtn.addEventListener("click", async () => {
  startGenerateBtn.disabled = true;
  cancelBtn.disabled = true;
  setStatus("Generating your cover letter...");
  await chrome.storage.local.set({
    coverLetterPrepResult: { requestId, jobContext: jobContextInput.value.trim(), extraInfo: extraInfoInput.value.trim() },
  });
});

cancelBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({ coverLetterPrepResult: { requestId, cancelled: true } });
  window.close();
});

// background.js reports back here (also via storage, for the same
// SW-restart-safety reason above) once generation finishes or fails, keyed
// to this same requestId so a stale/unrelated flow's result can't close or
// relabel this window.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.jobContextFlowStatus) return;
  const status = changes.jobContextFlowStatus.newValue;
  if (!status || status.requestId !== requestId) return;
  if (status.state === "done") {
    window.close();
  } else if (status.state === "error") {
    setStatus(status.message || "Something went wrong.", true);
    cancelBtn.textContent = "Close";
    cancelBtn.disabled = false;
  } else if (status.state === "slow") {
    // Generation is still running (not failed) — just a hint, so this
    // doesn't re-enable the buttons or offer a Close, unlike the error case.
    setStatus(
      "Still generating after 4 minutes — if this doesn't finish, check your API key/provider setup in Options → AI Providers.",
      true
    );
  }
});
