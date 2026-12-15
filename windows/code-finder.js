const snippetsListWrapEl = document.getElementById("snippetsListWrap");
const statusEl = document.getElementById("status");
const findAgainBtn = document.getElementById("findAgainBtn");

function setStatus(text, isError = false) {
  statusEl.textContent = text || "";
  statusEl.classList.toggle("error", !!isError);
}

init();

async function init() {
  const { pendingCodeSnippets } = await chrome.storage.local.get("pendingCodeSnippets");
  renderSnippets(pendingCodeSnippets || []);
}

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

// Re-scans the page from scratch and replaces the list — reflects the
// page's current state, not an accumulating history of past scans. Fetched
// and cleaned via Apify (background.js's fetchPageTextViaApify), not read
// directly out of the tab — see Options → AI → Apify.
findAgainBtn.addEventListener("click", async () => {
  findAgainBtn.disabled = true;
  setStatus("Fetching and reading this page via Apify...");
  try {
    const tab = await getActiveTabInLastFocusedWindow();
    if (!tab.url) {
      setStatus("Couldn't find this page's URL.", true);
      return;
    }

    const response = await chrome.runtime.sendMessage({ type: "FIND_BASIC_PROCESSOR_CODE", url: tab.url });
    if (response.error) {
      setStatus(response.error, true);
      return;
    }

    const snippets = (response.snippets || []).map((code) => ({ id: crypto.randomUUID(), code }));
    await chrome.storage.local.set({ pendingCodeSnippets: snippets });
    renderSnippets(snippets);
    // scannedChars: tells you whether an empty result means "the AI looked
    // and found nothing" or "Apify never returned real page content".
    setStatus(
      snippets.length ? `Found ${snippets.length} snippet(s).` : `No basic_processor code found (scanned ${response.scannedChars || 0} character(s) of page text).`
    );
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    findAgainBtn.disabled = false;
  }
});

function renderSnippets(snippets) {
  snippetsListWrapEl.innerHTML = "";

  if (!snippets.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No basic_processor code found on this page.";
    snippetsListWrapEl.appendChild(empty);
    return;
  }

  for (const s of snippets) {
    const card = document.createElement("div");
    card.className = "codeCard";

    const codeBlock = document.createElement("pre");
    codeBlock.className = "codeBlock";
    codeBlock.textContent = s.code;
    makeCopyable(codeBlock, s.code);
    codeBlock.title = "Click to copy";
    card.appendChild(codeBlock);

    const actions = document.createElement("div");
    actions.className = "codeActions";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "secondary";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", async () => {
      const { pendingCodeSnippets: current = [] } = await chrome.storage.local.get("pendingCodeSnippets");
      const next = current.filter((item) => item.id !== s.id);
      await chrome.storage.local.set({ pendingCodeSnippets: next });
      renderSnippets(next);
    });
    actions.appendChild(removeBtn);

    const answerBtn = document.createElement("button");
    answerBtn.type = "button";
    answerBtn.textContent = "Answer";
    answerBtn.addEventListener("click", async () => {
      answerBtn.disabled = true;
      setStatus("Writing a faster version...");
      try {
        const response = await chrome.runtime.sendMessage({ type: "OPTIMIZE_BASIC_PROCESSOR", code: s.code });
        if (response.error) {
          setStatus(response.error, true);
          return;
        }

        let label = card.querySelector(".codeLabel");
        let optimizedBlock = card.querySelector(".optimizedBlock");
        let notesEl = card.querySelector(".codeNotes");
        if (!optimizedBlock) {
          label = document.createElement("div");
          label.className = "codeLabel";
          label.textContent = "Faster version";
          card.appendChild(label);

          optimizedBlock = document.createElement("pre");
          optimizedBlock.className = "codeBlock optimizedBlock";
          card.appendChild(optimizedBlock);
        }
        optimizedBlock.textContent = response.optimized || "(no optimized version returned)";
        makeCopyable(optimizedBlock, response.optimized || "");
        optimizedBlock.title = "Click to copy";

        if (response.notes) {
          if (!notesEl) {
            notesEl = document.createElement("p");
            notesEl.className = "codeNotes";
            card.appendChild(notesEl);
          }
          notesEl.textContent = response.notes;
        }
        setStatus("");
      } catch (err) {
        setStatus(err.message, true);
      } finally {
        answerBtn.disabled = false;
      }
    });
    actions.appendChild(answerBtn);

    card.appendChild(actions);
    snippetsListWrapEl.appendChild(card);
  }
}
