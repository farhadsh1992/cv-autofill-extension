const taskListEl = document.getElementById("taskList");
const statusEl = document.getElementById("status");

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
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

function addTaskButton(label, className, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  taskListEl.appendChild(btn);
  return btn;
}

async function init() {
  const { askAIPresets = [], pendingPageCopyText = "" } = await chrome.storage.local.get(["askAIPresets", "pendingPageCopyText"]);
  taskListEl.innerHTML = "";

  // Always available (even with no other saved tasks) — copies an
  // AI-cleaned version of whatever page was open when this window was
  // opened (see popup.js's askBtn handler + handleCleanPageCopy in
  // background.js), so it can be pasted into ChatGPT/Claude to ask
  // questions about that page.
  const copyPageBtn = addTaskButton("copy page", "taskItem copyPage", async () => {
    if (!pendingPageCopyText) {
      setStatus("No page content captured for this — try reopening from the popup.", true);
      return;
    }
    await copyText(pendingPageCopyText);
    setStatus("Copied the page — paste it into the chat.");
  });
  copyPageBtn.title = "Copies a clean, AI-organized version of the page you had open when you clicked Ask ChatGPT/Ask Claude.";

  if (!askAIPresets.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No other saved tasks yet — add some in Options → Ask AI.";
    taskListEl.appendChild(empty);
    return;
  }

  for (const preset of askAIPresets) {
    const btn = addTaskButton(preset.label || "Task", "taskItem", async () => {
      await copyText(preset.prompt || "");
      setStatus(`Copied "${preset.label || "Task"}" — paste it into the chat.`);
    });
    btn.title = preset.prompt || "";
  }
}

init();
