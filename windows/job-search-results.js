const jobSearchWarningEl = document.getElementById("jobSearchWarning");
const jobsListWrapEl = document.getElementById("jobsListWrap");
const statusEl = document.getElementById("status");
const searchAgainBtn = document.getElementById("searchAgainBtn");
const jobModelProviderInput = document.getElementById("jobModelProviderInput");
const jobModelModelInput = document.getElementById("jobModelModelInput");
const jobModelCustomInput = document.getElementById("jobModelCustomInput");

function setStatus(text, isError = false) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = text;
    tmp.style.position = "fixed";
    tmp.style.opacity = "0";
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand("copy");
    document.body.removeChild(tmp);
  }
}

init();

async function init() {
  const { savedJobSearchResults, lastJobSearchSupported } = await chrome.storage.local.get([
    "savedJobSearchResults",
    "lastJobSearchSupported",
  ]);
  jobSearchWarningEl.classList.toggle("hidden", lastJobSearchSupported !== false);
  renderJobs(savedJobSearchResults || []);
  await initModelPicker();
}

// Same taskProviders.jobSearch/taskModels.jobSearch storage keys Options →
// AI → "Search jobs" uses — this is the same setting, just also editable
// right here, not a separate one. Model dropdown populated from the shared
// MODEL_CATALOG (see ../shared/models.js), same as every other model picker
// in this extension.
function populateJobModelOptions(provider) {
  jobModelModelInput.innerHTML = "";
  if (!provider) {
    jobModelModelInput.disabled = true;
    jobModelCustomInput.disabled = true;
    return;
  }
  jobModelModelInput.disabled = false;
  jobModelCustomInput.disabled = false;
  for (const { value, label } of MODEL_CATALOG[provider] || []) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    jobModelModelInput.appendChild(opt);
  }
}

function setJobModelFromStorage(provider, storedModel) {
  populateJobModelOptions(provider);
  if (!provider) {
    jobModelCustomInput.value = "";
    return;
  }
  const models = MODEL_CATALOG[provider] || [];
  if (storedModel && models.some((m) => m.value === storedModel)) {
    jobModelModelInput.value = storedModel;
    jobModelCustomInput.value = "";
  } else {
    jobModelCustomInput.value = storedModel || "";
  }
}

async function initModelPicker() {
  const { taskProviders = {}, taskModels = {} } = await chrome.storage.local.get(["taskProviders", "taskModels"]);
  jobModelProviderInput.value = taskProviders.jobSearch || "";
  setJobModelFromStorage(jobModelProviderInput.value, taskModels.jobSearch);
}

async function saveJobModelSetting() {
  const { taskProviders: existingProviders = {}, taskModels: existingModels = {} } = await chrome.storage.local.get([
    "taskProviders",
    "taskModels",
  ]);
  const provider = jobModelProviderInput.value;
  const custom = jobModelCustomInput.value.trim();
  const taskProviders = { ...existingProviders, jobSearch: provider };
  const taskModels = { ...existingModels, jobSearch: provider ? custom || jobModelModelInput.value : "" };
  await chrome.storage.local.set({ taskProviders, taskModels });
}

jobModelProviderInput.addEventListener("change", () => {
  populateJobModelOptions(jobModelProviderInput.value);
  jobModelCustomInput.value = "";
  saveJobModelSetting();
});
jobModelModelInput.addEventListener("change", saveJobModelSetting);
jobModelCustomInput.addEventListener("input", saveJobModelSetting);

// Same search-and-merge logic as the popup's "Search Jobs" button — kept
// here too so a search can be repeated straight from this window, without
// needing to go back and re-open the popup.
searchAgainBtn.addEventListener("click", async () => {
  const { cvData } = await chrome.storage.local.get("cvData");
  if (!cvData) {
    setStatus("Upload your CV first (Options → Info → Your CV).", true);
    return;
  }

  searchAgainBtn.disabled = true;
  try {
    setStatus("Searching for matching jobs — this can take a little while...");
    const response = await chrome.runtime.sendMessage({ type: "SEARCH_JOBS", cvData });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    const { savedJobSearchResults: existing = [] } = await chrome.storage.local.get("savedJobSearchResults");
    const existingLinks = new Set(existing.map((j) => j.link).filter(Boolean));
    const newJobs = (response.jobs || [])
      .filter((j) => !j.link || !existingLinks.has(j.link))
      .map((j) => ({ ...j, id: crypto.randomUUID(), foundAt: Date.now() }));
    const savedJobSearchResults = [...newJobs, ...existing];
    await chrome.storage.local.set({ savedJobSearchResults, lastJobSearchSupported: response.searchSupported });

    jobSearchWarningEl.classList.toggle("hidden", response.searchSupported !== false);
    renderJobs(savedJobSearchResults);
    setStatus(newJobs.length ? `Found ${newJobs.length} new job(s).` : "No new jobs found beyond what's already saved.");
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    searchAgainBtn.disabled = false;
  }
});

function renderJobs(jobs) {
  jobsListWrapEl.innerHTML = "";

  if (!jobs.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No saved jobs yet — run Search Jobs from the popup.";
    jobsListWrapEl.appendChild(empty);
    return;
  }

  for (const job of jobs) {
    const card = document.createElement("div");
    card.className = "jobCard";

    const body = document.createElement("div");
    body.className = "jobCardBody";

    const title = document.createElement("h3");
    title.textContent = job.title || "Untitled role";
    body.appendChild(title);

    const meta = document.createElement("div");
    meta.className = "jobCardMeta";
    const metaParts = [job.company, job.country, job.workMode, job.datePosted].filter(Boolean);
    meta.textContent = metaParts.join(" · ");
    body.appendChild(meta);

    if (job.whyMatch) {
      const why = document.createElement("div");
      why.className = "jobCardWhy";
      why.textContent = job.whyMatch;
      body.appendChild(why);
    }

    const actions = document.createElement("div");
    actions.className = "jobCardActions";

    if (job.link) {
      // A plain <a target="_blank"> inside a popup-type extension window
      // opens ANOTHER popup window in Chrome, not a normal tab — this is
      // the reliable way to open a real browser tab from here instead.
      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "applyLink";
      applyBtn.textContent = "Apply";
      applyBtn.addEventListener("click", () => chrome.tabs.create({ url: job.link }));
      actions.appendChild(applyBtn);

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "secondary";
      copyBtn.textContent = "Copy link";
      copyBtn.addEventListener("click", async () => {
        await copyText(job.link);
        setStatus(`Copied the link for "${job.title || "that role"}".`);
      });
      actions.appendChild(copyBtn);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "secondary";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", async () => {
      const { savedJobSearchResults: current = [] } = await chrome.storage.local.get("savedJobSearchResults");
      const next = current.filter((j) => j.id !== job.id);
      await chrome.storage.local.set({ savedJobSearchResults: next });
      renderJobs(next);
    });
    actions.appendChild(removeBtn);

    body.appendChild(actions);
    card.appendChild(body);

    const hasMatch = job.matchPercent !== undefined && job.matchPercent !== null && job.matchPercent !== "" && Number.isFinite(Number(job.matchPercent));
    if (hasMatch) {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(job.matchPercent))));
      const match = document.createElement("div");
      match.className = "jobCardMatch " + (clamped >= 80 ? "matchHigh" : clamped >= 50 ? "matchMid" : "matchLow");
      const label = document.createElement("span");
      label.className = "matchLabel";
      label.textContent = "Match";
      match.appendChild(label);
      match.appendChild(document.createTextNode(`${clamped}%`));
      card.appendChild(match);
    }

    jobsListWrapEl.appendChild(card);
  }
}
