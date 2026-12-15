const questionsListWrapEl = document.getElementById("questionsListWrap");
const statusEl = document.getElementById("status");
const questionsModelProviderInput = document.getElementById("questionsModelProviderInput");
const questionsModelModelInput = document.getElementById("questionsModelModelInput");
const questionsModelCustomInput = document.getElementById("questionsModelCustomInput");
const reviewAgainBtn = document.getElementById("reviewAgainBtn");

function setStatus(text, isError = false) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

init();

async function init() {
  const { pendingPageQuestions } = await chrome.storage.local.get("pendingPageQuestions");
  renderQuestions(pendingPageQuestions || []);
  await initModelPicker();
}

// Same taskProviders.answerQuestions/taskModels.answerQuestions storage keys
// Options → AI → "Answer Questions" uses — this is the same setting, just
// also editable right here, not a separate one (same pattern as the model
// picker in windows/job-search-results.js). Model dropdown populated from
// the shared MODEL_CATALOG (see ../shared/models.js).
function populateQuestionsModelOptions(provider) {
  questionsModelModelInput.innerHTML = "";
  if (!provider) {
    questionsModelModelInput.disabled = true;
    questionsModelCustomInput.disabled = true;
    return;
  }
  questionsModelModelInput.disabled = false;
  questionsModelCustomInput.disabled = false;
  for (const { value, label } of MODEL_CATALOG[provider] || []) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    questionsModelModelInput.appendChild(opt);
  }
}

function setQuestionsModelFromStorage(provider, storedModel) {
  populateQuestionsModelOptions(provider);
  if (!provider) {
    questionsModelCustomInput.value = "";
    return;
  }
  const models = MODEL_CATALOG[provider] || [];
  if (storedModel && models.some((m) => m.value === storedModel)) {
    questionsModelModelInput.value = storedModel;
    questionsModelCustomInput.value = "";
  } else {
    questionsModelCustomInput.value = storedModel || "";
  }
}

async function initModelPicker() {
  const { taskProviders = {}, taskModels = {} } = await chrome.storage.local.get(["taskProviders", "taskModels"]);
  questionsModelProviderInput.value = taskProviders.answerQuestions || "";
  setQuestionsModelFromStorage(questionsModelProviderInput.value, taskModels.answerQuestions);
}

async function saveQuestionsModelSetting() {
  const { taskProviders: existingProviders = {}, taskModels: existingModels = {} } = await chrome.storage.local.get([
    "taskProviders",
    "taskModels",
  ]);
  const provider = questionsModelProviderInput.value;
  const custom = questionsModelCustomInput.value.trim();
  const taskProviders = { ...existingProviders, answerQuestions: provider };
  const taskModels = { ...existingModels, answerQuestions: provider ? custom || questionsModelModelInput.value : "" };
  await chrome.storage.local.set({ taskProviders, taskModels });
}

questionsModelProviderInput.addEventListener("change", () => {
  populateQuestionsModelOptions(questionsModelProviderInput.value);
  questionsModelCustomInput.value = "";
  saveQuestionsModelSetting();
});
questionsModelModelInput.addEventListener("change", saveQuestionsModelSetting);
questionsModelCustomInput.addEventListener("input", saveQuestionsModelSetting);

// This window isn't attached to any browser tab (it's its own standalone
// window, opened from the popup), so unlike a popup script's
// chrome.tabs.query({currentWindow: true}) — which would just query this
// window's own (nonexistent) tabs — this has to look at the most recently
// focused *normal* browser window instead, and use its active tab.
// chrome.tabs.query is used here rather than the more roundabout
// chrome.windows.getLastFocused({populate:true}) + manually finding the
// active tab in its `tabs` array — that combination has turned out to
// throw natively on some browsers ("null is not an object (evaluating
// 't.active')"), seemingly from inside the browser's own implementation
// rather than anything reachable from our own code. windowType:"normal"
// keeps this from ever matching *this* extension window itself (a
// type:"popup" window).
async function getActiveTabInLastFocusedWindow() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: "normal" });
  const tab = tabs && tabs[0];
  if (!tab) throw new Error("Couldn't find the page to scan — make sure a regular browser tab is open.");
  return tab;
}

// Re-scans the page from scratch and replaces the list (not merged/deduped
// like Search Jobs) — this reflects the page's current state, not an
// accumulating history of past scans. Fetched and cleaned via Apify
// (background.js's fetchPageTextViaApify), not read directly out of the
// tab — see Options → AI → Apify.
reviewAgainBtn.addEventListener("click", async () => {
  reviewAgainBtn.disabled = true;
  setStatus("Fetching and reading this page via Apify...");
  try {
    const tab = await getActiveTabInLastFocusedWindow();
    if (!tab.url) {
      setStatus("Couldn't find this page's URL.", true);
      return;
    }

    const response = await chrome.runtime.sendMessage({ type: "REVIEW_PAGE_QUESTIONS", url: tab.url });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    const questions = (response.questions || []).map((text) => ({ id: crypto.randomUUID(), text }));
    await chrome.storage.local.set({ pendingPageQuestions: questions });
    renderQuestions(questions);
    // scannedChars: see the doc comment on handleReviewPageQuestions in
    // background.js — tells you whether an empty result means "the AI
    // looked and found nothing" or "it never got real page text at all".
    setStatus(questions.length ? `Found ${questions.length} question(s).` : `No questions found (scanned ${response.scannedChars || 0} character(s) of page text).`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    reviewAgainBtn.disabled = false;
  }
});

function renderQuestions(questions) {
  questionsListWrapEl.innerHTML = "";

  if (!questions.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No open-ended questions found on this page.";
    questionsListWrapEl.appendChild(empty);
    return;
  }

  for (const q of questions) {
    const card = document.createElement("div");
    card.className = "questionCard";

    const text = document.createElement("div");
    text.className = "questionText";
    text.textContent = q.text;
    card.appendChild(text);

    const actions = document.createElement("div");
    actions.className = "questionActions";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "secondary";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", async () => {
      const { pendingPageQuestions: current = [] } = await chrome.storage.local.get("pendingPageQuestions");
      const next = current.filter((item) => item.id !== q.id);
      await chrome.storage.local.set({ pendingPageQuestions: next });
      renderQuestions(next);
    });
    actions.appendChild(removeBtn);

    const answerBtn = document.createElement("button");
    answerBtn.type = "button";
    answerBtn.textContent = "Answer";
    answerBtn.addEventListener("click", async () => {
      answerBtn.disabled = true;
      setStatus("Answering...");
      try {
        const { cvData } = await chrome.storage.local.get("cvData");
        const response = await chrome.runtime.sendMessage({ type: "ANSWER_PAGE_QUESTION", question: q.text, cvData });
        if (response.error) {
          setStatus(response.error, true);
          return;
        }

        let answerBox = card.querySelector(".answerBox");
        if (!answerBox) {
          answerBox = document.createElement("div");
          answerBox.className = "answerBox";
          card.appendChild(answerBox);
        }
        answerBox.textContent = response.answer || "(no answer)";
        makeCopyable(answerBox, response.answer || "");
        answerBox.title = "Click to copy";
        setStatus("");
      } catch (err) {
        setStatus(err.message, true);
      } finally {
        answerBtn.disabled = false;
      }
    });
    actions.appendChild(answerBtn);

    card.appendChild(actions);
    questionsListWrapEl.appendChild(card);
  }
}
