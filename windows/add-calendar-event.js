const eventTitleInput = document.getElementById("eventTitle");
const eventDateInput = document.getElementById("eventDate");
const eventStartTimeInput = document.getElementById("eventStartTime");
const eventEndTimeInput = document.getElementById("eventEndTime");
const eventLocationInput = document.getElementById("eventLocation");
const eventNotesArea = document.getElementById("eventNotes");
const addToGoogleBtn = document.getElementById("addToGoogleBtn");
const addToAppleBtn = document.getElementById("addToAppleBtn");
const statusEl = document.getElementById("status");
const pasteBox = document.getElementById("pasteBox");
const pasteReason = document.getElementById("pasteReason");
const pasteText = document.getElementById("pasteText");
const extractFromPasteBtn = document.getElementById("extractFromPasteBtn");

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
  makeCopyable(statusEl, text);
}

init();

async function init() {
  const { pendingCalendarEvent } = await chrome.storage.local.get("pendingCalendarEvent");
  const event = pendingCalendarEvent || {};
  if (event.extractionFailed) {
    pasteBox.classList.remove("hidden");
    pasteReason.textContent = `Couldn't find the event automatically${event.failureReason ? ` (${event.failureReason})` : ""}. Paste the text with the details below, or fill the fields in yourself.`;
  }
  eventTitleInput.value = event.title || "";
  eventDateInput.value = event.date || "";
  eventStartTimeInput.value = event.startTime || "";
  eventEndTimeInput.value = event.endTime || "";
  eventLocationInput.value = event.location || "";
  eventNotesArea.value = event.notes || "";
}

function fillFormFromEvent(event) {
  eventTitleInput.value = event.title || "";
  eventDateInput.value = event.date || "";
  eventStartTimeInput.value = event.startTime || "";
  eventEndTimeInput.value = event.endTime || "";
  eventLocationInput.value = event.location || "";
  eventNotesArea.value = event.notes || "";
}

extractFromPasteBtn.addEventListener("click", async () => {
  const text = pasteText.value.trim();
  if (!text) {
    setStatus("Paste some text first.", true);
    return;
  }
  extractFromPasteBtn.disabled = true;
  setStatus("Asking AI to find an event in that text...");
  try {
    const response = await chrome.runtime.sendMessage({ type: "EXTRACT_EVENT", pageContext: text.slice(0, 6000) });
    if (response.error) {
      setStatus(response.error, true);
    } else if (!response.event || response.event.found === false) {
      setStatus("Still couldn't find an event with a date in that text — fill the fields in by hand.", true);
    } else {
      fillFormFromEvent(response.event);
      setStatus("Event found — review it below.");
    }
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    extractFromPasteBtn.disabled = false;
  }
});

function readEventFromForm() {
  return {
    title: eventTitleInput.value.trim(),
    date: eventDateInput.value.trim(),
    startTime: eventStartTimeInput.value.trim(),
    endTime: eventEndTimeInput.value.trim(),
    location: eventLocationInput.value.trim(),
    notes: eventNotesArea.value.trim(),
  };
}

// Same trim/replace-spaces/strip-punctuation pattern used for downloaded
// filenames elsewhere in this extension (see handleDownloadPdf in popup.js).
function safeName(name) {
  const cleaned = (name || "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^\w-]/g, "");
  return cleaned || "event";
}

// This window is its own type:"popup" window (see popup.js's
// chrome.windows.create call that opens add-calendar-event.html) — a bare
// chrome.tabs.create({url}) with no windowId defaults to "the current
// window", which from in here means the new tab opens *inside this same
// small popup window* instead of the user's actual browser window. Look up
// a real type:"normal" window first and target it explicitly.
async function openInNormalWindow(url) {
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    await chrome.tabs.create({ windowId: win.id, url });
  } catch {
    chrome.tabs.create({ url }); // no normal window found — fall back to the default target
  }
}

addToGoogleBtn.addEventListener("click", () => {
  const event = readEventFromForm();
  if (!event.date) {
    setStatus("Add a date first.", true);
    return;
  }
  const url = buildGoogleCalendarUrl(event);
  openInNormalWindow(url);
  setStatus("Opened Google Calendar in a new tab.");
});

addToAppleBtn.addEventListener("click", async () => {
  const event = readEventFromForm();
  if (!event.date) {
    setStatus("Add a date first.", true);
    return;
  }
  try {
    // ICS is plain text, so a plain data: URL is enough here — no need for
    // the base64/byte-array dance the binary (.docx/.pdf) downloads
    // elsewhere in this extension go through.
    const icsText = buildIcsFile(event);
    const url = "data:text/calendar;charset=utf-8," + encodeURIComponent(icsText);
    const filename = `${safeName(event.title)}.ics`;
    await chrome.downloads.download({ url, filename, saveAs: true });
    setStatus("Downloaded — open the file to add it to Apple Calendar.");
  } catch (err) {
    setStatus(err.message, true);
  }
});
