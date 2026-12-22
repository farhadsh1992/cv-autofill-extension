<p align="center">
  <img src="icon-design/logo_source.png" alt="Farhad's CV AutoFill logo" width="160" />
</p>

# Farhad's CV AutoFill

A Firefox/Safari/Orion WebExtension that parses your CV once, then auto-fills
job application forms — and writes tailored cover letters — using an LLM to
match your CV data (and your own past cover letter, as a style reference) to
whatever a given job site needs.

## Career Desk for macOS

The browser autofill button leaves submission to you. The separate **T-802 → Jobs → Approve & apply** action authorizes a real submission for one listed Lever posting. The worker can send personal data as soon as it fills the form. It runs locally with Ollama and uses your indexed PDF. Missing required answers, login walls and challenges need manual review. Check the report before retrying an unconfirmed submission. Generated text can contain errors.

1. Install the [local service](career/README.md). In T-802 open Jobs and copy the pairing code.
2. In Orion reload the unpacked extension, then open Settings → AI → Career Desk and select **Pair & import CV**. The pairing code grants access to the private index and model calls. Keep it secret.
3. Choose Claude primary or second, ChatGPT via Codex, Apple Intelligence, Ollama or an API provider. Save AI settings. Task-specific overrides take precedence. CLI subscriptions send prompts to their vendors. Enable ranked passages only if you want to share excerpts with the selected provider.
4. Paste LinkedIn text and select **Index profile**. Website refresh uses fixed professional topics with the configured MCP search tool. The index combines SQLite FTS5 with local embeddings, reciprocal rank fusion and a source and overlap reranker.
5. Find matches from the popup or T-802. Search is on demand. Review the employer and posting before approving. Rejections never start a worker.

## Icon

A gold-and-crimson crest (`icon-design/logo_source.png`), used as-is —
`icons/icon-16.png` / `icon-32.png` / `icon-48.png` / `icon-128.png` are all
the same image, just resized per slot, no recoloring. It's a detailed
illustration rather than a flat glyph, so at 16–32px (toolbar size) it reads
as a small colored mark rather than a crisp icon — a known tradeoff, kept
because using the artwork unmodified was the priority. The previous flat
vector mark (`icon_final_hero.svg` / `icon_final_simple.svg`, still in
`icon-design/`) is no longer used but kept for reference.

## How it works

1. **Upload your CV and (optionally) a past cover letter** from the
   extension's **Options** page — PDF, Word (.docx), or pasted text, for
   each. You can select several CV files at once, or upload more later —
   after the first one, each new upload is merged by the AI into your
   already-saved CV (new jobs/skills/details added in, nothing dropped)
   instead of replacing it, so you can build up a fuller profile from
   multiple source documents over time. The CV is sent to your active AI
   provider (OpenAI, Anthropic/Claude, Kimi/Moonshot, Gemini/Google, or
   DeepSeek — see below) and parsed into structured JSON (name, contact
   info, work history, education, skills); the cover letter is saved as
   reference text (only PDFs need an AI call to extract their text — .docx
   and pasted text are handled locally, no API call). Both are saved in the
   browser's local extension storage — nothing is uploaded anywhere else.
2. On any job application page, click **Autofill this page**. The extension
   scans visible text/textarea/select fields, sends their labels (plus your
   CV data) to the same provider, and asks it to propose values.
3. Matched fields are filled in on the page. **The extension never clicks
   Submit** — always review what got filled before you send the application.
4. Or click **Generate cover letter**. The extension fetches the job
   posting's text off the current page via Apify (same extraction Match
   Score/Find Questions/Find Code use), and asks the model to write a new
   letter grounded in your CV data, in the voice of your saved reference
   letter (never copied verbatim) — long enough to fill roughly one full
   page, with no contact info repeated at the end (that belongs on the CV,
   not the letter). If the page can't be read automatically (blocked, behind
   a login), a box appears so you can paste the posting's text in yourself
   instead. The draft appears in the popup, editable, with **Copy**,
   **Download PDF** and **Download Word** (both generated locally in the
   browser — no server involved), and — if a matching "cover letter" field
   is found on the page — **Insert into page field**. Underneath, a
   **Covered in your CV** / **Not shown in your CV** breakdown appears —
   green chips for skills/qualifications the job asks for that your saved
   CV data actually backs up, red chips for ones it doesn't — the same
   scoring "Match Score" runs, just reusing the job text already fetched
   for this generation instead of a second Apify call.
5. Or click **Generate CV**. Same job-context extraction (and paste-it-
   yourself fallback) as Generate cover letter above, but
   the model re-emphasizes/reorders your *real* CV content (summary, bullet
   points, skills) for that specific role — never invents new facts — and it
   downloads as an actual `.docx` file, built locally (no external library).
   Same green/red skill-coverage breakdown appears underneath once the
   download completes. If your uploaded CV was a `.docx` with a photo and an
   accent color, both
   get pulled out automatically (Options → Your CV shows a preview) and
   reused in the generated file, instead of a plain black-and-white template.

   By default both of these show/download straight from the popup, which
   closes as soon as you click away. Turn on **Options → Appearance →
   Generate results** to have them open in a separate window instead, with a
   real editor styled like a real page — white A4 sheets on a gray canvas,
   with a second page appearing once your text overflows the first, exactly
   like Word or Google Docs. Select any text to change its font (Arial/Times
   New Roman/Courier New), size, bold, or highlight color, and a live "≈ N
   A4 pages" estimate as you edit. Both **Download PDF** and **Download
   Word** export exactly what's in the editor, styling included, on real A4
   paper — PDF is built from scratch (no font embedding, hence only those 3
   fonts) and Word uses real font/bold/highlight attributes any word
   processor understands.

   **Options → Templates** offers a third format for both: **LaTeX**, using
   your own `.tex` template (a default one — a two-column sidebar CV and a
   matching cover letter, both in navy — ships built in; upload your own to
   replace either). Only specific `<<TAGGED>>` sections get filled in —
   contact info and education come straight from your saved CV data (no AI
   involved, so it can't misstate them), title/summary/skills/experience are
   AI-tailored per job the same way the Word CV is, and everything else in
   your template (patents, publications, languages, styling) is left exactly
   as you wrote it. Switching either format to LaTeX opens a window with the
   `.tex` source on the left and, on the right, a toggle between two views:
   - **Word (editable)** — for the CV specifically, reproduces the
     template's actual look (navy header with photo, gray sidebar,
     everything from the AI-tailored sections to hand-authored ones like
     Patents/Publications), built from the filled-in LaTeX via a small
     built-in converter (`shared/latex-html.js`) — not a general
     LaTeX-to-HTML tool, just enough to understand this template's own macro
     vocabulary, so a heavily customized template may not render perfectly
     there even though it still compiles fine. Click directly into it to
     edit text. The cover letter template gets a simpler single-column
     version (no header/photo/sidebar to reproduce).
   - **Compiled PDF** — a pixel-accurate render straight from the `.tex`
     source on the left, via an actual LaTeX engine (**Recompile** after
     editing that source to update it). Compiling remotely needs a real
     LaTeX engine, which JavaScript can't provide on its own: **Options →
     Templates → LaTeX compile engine** defaults to a remote compile service
     ([latex.ytotech.com](https://latex.ytotech.com)) — the filled-in source
     (and any template images) gets sent there to render, one more third
     party seeing that text in addition to whichever AI provider wrote it.
     An in-browser (WASM) engine option exists in that same setting for a
     fully local alternative, but isn't bundled (it'd be a very large
     download) — selecting it just shows setup notes for self-hosting one.

   **Download Word** always exports the editable preview as a real,
   separately-editable `.docx` (not a LaTeX conversion). **Download PDF**
   downloads whichever view is currently showing — the actual compiled PDF
   if that's active, or (in Word view) a print of the edited preview via the
   browser's own "Save as PDF" otherwise.
6. **Add info** (popup button) pops open a small window to jot down anything
   else worth the AI knowing — saved as a resource, same as CV/cover letter.
7. **Ask AI** (popup button) opens a small chat window — WhatsApp-
   style bubbles, for when autofill couldn't confidently answer something.
   Every message is grounded in your saved CV, About Me notes, addresses,
   and resources, and the whole conversation so far is sent along with each
   new message so follow-ups work naturally. Every AI answer has a small
   copy icon next to it (the bubble itself is also click-to-copy). No
   header — just the message list and composer, with the app logo as a
   faint watermark behind the messages. The conversation is in-memory
   only — closing the window starts fresh.
   The **#** button opens your saved tasks (Options → Ask AI → Saved
   tasks) — pick one and its instructions apply to every message in that
   chat, shown as a "#label" chip, until you clear it or switch to a
   different one. The **📎** button attaches a PDF, Word (.docx), or .txt
   file — its text is extracted (PDFs via an AI call, since there's no PDF
   parser available inside a browser extension; .docx/.txt read locally)
   and saved as a permanent About Me note the moment it's attached, so it's
   remembered for every future question — and every other AI task — without
   re-attaching it again. Its own provider/model and where it opens on your
   screen are set in **Options → Ask AI**, which also has an opt-in
   **web search** toggle: off by default, and when on, the AI still answers
   from your own saved info first and only searches the web for things that
   genuinely need outside information (e.g. "what's the average salary for
   this role?") — never for anything personal about you. Only works when
   Ask AI's provider is OpenAI or Anthropic; the others don't support a
   search tool here. The same tab also has an **"Ask AI" button destination**
   setting — leave it as this extension's own chat, or switch it to open
   ChatGPT or Claude instead. The button's label switches to match — "Ask
   ChatGPT" or "Ask Claude" — and clicking it opens two windows side by
   side: ChatGPT/Claude itself, and a small "saved tasks" panel stuck to
   its right. Neither of those sites can be modified from here (no content
   script, no new permission), so this is the closest equivalent to having
   your saved tasks available there: click one to copy it, then paste into
   the chat yourself. The panel also always has a **#copy page** entry that
   copies the full text of whatever page you had open when you clicked the
   button — handy for pasting a job posting (or anything else) into
   ChatGPT/Claude and asking questions about it.
8. **Save this job** (popup button) scrapes the current page, asks the model
   to pull out the job title/company/location/a short requirements summary,
   and adds a row to an "applied jobs" table kept in the extension's own
   storage — viewable, editable, and removable any time in **Options → Jobs**.
   Each save also writes a fresh Word (`.docx`) table and a matching `.json`
   file with everything in it straight to your Downloads folder — no dialog,
   overwriting the same file each time (see the Applied jobs section below).
9. **Find Questions** (popup button, right under Save this job) scrapes the
   current page and asks the AI to find every genuine question written on it
   — a job application form field, but also an interview-prep article or
   study guide listing questions as headings, an FAQ page, or anything else
   phrased as a real question (not simple contact-info fields or basic
   dropdowns). The questions open in their own small window, with a
   **Find Questions** button there too to re-scan the page without going
   back to the popup, plus its own provider/model picker (same setting as
   Options → AI below, just also editable right there). Each question has
   **Remove** (drop it from the list) and **Answer** — for a personal
   question the AI answers grounded in your CV/About Me/addresses/resources;
   for a general/technical one (e.g. "What is Python?") it just answers
   directly from its own knowledge. Click an answer to copy it. The button's
   color and whether it shows at all are both configurable in
   **Options → Appearance**; its model is set in **Options → AI** like the
   other tasks.
10. **Find Code** (popup button, right under Find Questions) — same Apify
   extraction as Find Questions above, but looks for Python code defining a
   function named `basic_processor` on the current page instead of
   questions. Results open in their own **Page code** window, with a
   **Find Code** button there too to re-scan without going back to the
   popup. Each snippet has **Remove** and **Answer** — Answer asks the AI to
   write a faster version of that same function (same name/behavior,
   optimized for speed), shown underneath the original; click either block
   to copy it. The button's color (defaults to the same red-orange as
   Search Jobs) and whether it shows at all are configurable in
   **Options → Appearance**; its model is set in **Options → AI**, and both
   of its prompts (finding the code, writing the faster version) are
   editable in **Options → Prompts**.
11. **Add to Calendar** (popup button) scrapes the current page — a job
   posting, an email, or anything else with a date on it — and asks the
   model to find a single concrete event (interview, deadline, meeting,
   appointment). The result opens in a small editable window where you can
   fix anything the AI got wrong, then either **Add to Google Calendar**
   (opens a pre-filled "quick add" page in a new tab) or **Download for
   Apple Calendar (.ics)** (a plain `.ics` file, built locally, that opens
   directly in Calendar.app or any other app that reads ICS files). If the
   AI can't find a clear dated event on the page, you're told so instead of
   getting a guessed date.
12. **Match Score** (popup button, next to Save this job) scrapes the
   current page via Apify and asks the AI — using its native web-search tool
   — to score how well that job posting fits your CV, grounded in your
   actual saved data, not a guess. Results open in a small **Job match
   score** window: a 0-100 score (color-coded red/amber/green), the job
   title, a salary line as a real low-high range ("from $X until $Y/year") —
   the posting's own stated range if it has one, otherwise a real
   current-market estimate from a live web search — never an invented
   number, and clearly labeled which one it is), a
   one-or-two-sentence summary of the overall fit and biggest gap, and two
   chip lists — skills/qualifications the posting asks for that your CV
   actually shows evidence of (green, "Matches your CV") versus ones it
   doesn't (red, "Not shown in your CV"). **Check this page** re-scans
   without going back to the popup. If the page can't be read automatically
   (blocked, behind a login) the AI says so and a text box appears — paste
   the posting's text in yourself and click **Score this text** to get the
   same score/salary/chip breakdown from that instead. Below that, **Compare
   with a different CV** — pick a rewritten résumé as a PDF and it's scored
   against this same job posting too, shown as its own card with a
   green/red delta next to the score (e.g. "+28") against your default CV's
   score right above it, so you can see at a glance whether the rewrite
   actually helped. This never touches your saved CV — the PDF is parsed
   with a one-off, throwaway read (not the same upload path as Options →
   Info, which merges into and overwrites your saved CV) purely to score it,
   then discarded. The button's color and whether it shows at all are
   configurable in **Options → Appearance**; its model is set in
   **Options → AI**, and its prompt is editable in **Options → Prompts**.
13. **Search Jobs** (popup button) asks the AI — using its native web-search
   tool — to find current, real job postings matching your saved CV. It only
   keeps postings from the last 7 days, located in (or fully remote for)
   Europe, Canada, or the UK, ordered with Ireland/Canada/Netherlands/
   Poland/UK first, each tagged Remote/Hybrid/Onsite where stated, with a
   real apply link and a one-sentence "why this fits" note. Results open in
   a **Saved jobs** window — every search adds new matches to that same
   list (deduped by link) rather than replacing it, so they stay there
   across searches and even after closing the window, until you click
   **Remove** on one. Each job has **Apply** (opens as a normal browser tab)
   and **Copy link**. Add a dedicated 💼 button for this list to your Quick
   Access buttons (Options → Quick Access → "Add 'Saved Jobs' button") to
   reopen it any time without running a new search. This is best-effort AI
   web search, not a guaranteed job-board integration — it only gets real,
   current results when the "Search jobs" model (Options → AI) is set to
   OpenAI or Anthropic, since those are the only providers this extension
   wires up a web-search tool for; other providers still return something,
   but flagged as possibly stale/training-data-based instead of a live
   search. Options → AI also has an optional list of preferred
   websites/domains (e.g. a favorite job board or a company's careers page)
   it checks in addition to its own general search.

   **Options → AI → Automatic job search** defaults to once every 24 hours.
   Choose 1–24 searches per day or Off. Changing the frequency starts a new
   interval. Background searches require a saved CV, use the configured
   model, may incur API charges and save matches without opening a window.
   **Check LinkedIn notifications first** defaults to on. Click **Allow LinkedIn access** to
   check a signed-in background tab before each manual or scheduled search.
   Opening notifications may mark them seen. Up to 20 direct job URLs from
   the loaded notifications go to the model for review. Alerts without
   individual job links are skipped. Other sites are searched regardless.
14. **Quick Access** (popup buttons) — a row of small icon-only buttons you
   configure yourself in **Options → Quick Access**: each one either copies a
   saved snippet of text or a link to your clipboard (handy for pasting into
   a form field you're filling out) or opens a local file on this Mac (e.g. a
   portfolio PDF you reference often). 40+ built-in icon suggestions to pick
   from, plus brand-logo favicons and any other site's icon. Add or remove as
   many as you want, and pick each one's icon, color, and behavior. Opening a
   local file needs "Allow access to file URLs" turned on for this extension
   in `chrome://extensions` — a one-time toggle Chrome requires per-extension.
   For a file type the browser can't view directly (a `.docx`/`.xlsx`, which
   would otherwise just download or show raw markup in a tab), check
   **"Open with the file's default application"** on that button — it opens
   in Word/Excel/Preview/whatever's registered for that file type instead.
   Note this opens a *copy* of the file (via `chrome.downloads`, the only way
   an extension can hand a file to its default app) rather than the original
   in place, so edits made there won't save back to the source path. The row
   only appears once you've configured at least one button.
15. **Fill this field** (right-click) — type an instruction straight into any
   form field instead of leaving it blank (e.g. "add my address"), select
   that text, right-click, and choose **CV AutoFill: Fill this field**. The
   selected text is sent as an instruction — grounded in your CV, About Me
   notes, addresses, and resources — and the AI's answer replaces exactly
   what you selected. A small toast near the field confirms it worked (or
   explains what went wrong). Single field, single shot — no other fields on
   the page are touched, and nothing is scraped from the page itself.
16. **Options → About me / notes**: add as many labeled notes as you want —
   availability, preferences, anything not in your CV — or upload a PDF,
   Word (.docx), or .txt file (a diploma, certificate, reference letter) and
   its text is extracted and saved as a labeled note the same way. **Options
   → Addresses**: add labeled physical addresses (home, mailing, whatever
   applies) used to fill address-shaped form fields. **Options → Resources**:
   add links to your own websites (portfolio, GitHub, personal site) — their
   text is fetched once (you approve access per-site) and saved as extra
   context. All of this feeds into autofill, cover letters, tailored CVs, and
   Ask AI answers.

### What it deliberately won't touch

- Password fields, file-upload inputs, checkboxes/radios (ambiguous to
  auto-map safely), and hidden/disabled fields.
- Demographic/EEO self-identification questions (gender, race, ethnicity,
  veteran status, disability status, sexual orientation) — these are always
  skipped in code, even if the model suggests something, so you answer them
  yourself.
- Government ID numbers, payment details, and anything that looks like a
  password field, enforced the same way.
- The generated cover letter is never auto-inserted without you clicking
  "Insert" yourself, and it's never submitted for you either way.
- Fetching a resource website requires your explicit one-time permission
  grant for that specific site (via the browser's own permission prompt) —
  it's never fetched silently, and only the sites you add are ever touched.

## Options page layout

The Options page is split into six tabs: **Appearance**, **AI**, **Ask AI**,
**Info**, **Jobs**, and **Prompts**.

- **Appearance** — Theme (System/Light/Dark, overriding your OS everywhere
  in the extension — popup, options, and the small windows) and Button color
  (a color picker for the accent color used on buttons and links), plus a
  separate color picker each for the "Save this job", "Add to Calendar",
  "Find Questions", "Find Code", "Match Score", and "Ask AI" buttons'
  *backgrounds*, plus a **Button text colors** list with an independent text
  color for each of "Generate cover letter", "Generate CV", "Add info",
  "Add to Calendar", "Ask AI", "Search Jobs", "Save this job", and "Match
  Score" — separate from their background color, so either can change
  without the other. Also a toggle to show "Add to Calendar" as a 📅 icon
  instead of text. Also **Main popup window**: normally the toolbar icon
  opens the
  standard Chrome popup, which closes the instant you click anywhere else —
  turn this on to open the same content as its own window instead, which
  only closes when you close it. All of these apply instantly and save
  automatically, no Save button needed.
- **AI** — leads with **Model per action**: optionally send autofill, CV
  rebuilding, cover letter rebuilding, calendar-event extraction, and job
  search to a different provider *and* a different model of that provider,
  instead of all sharing the one "active" choice below (e.g. a cheap model
  for autofill, a stronger one for rewriting your CV). Each task defaults to
  "Active provider" until set otherwise — picking a specific provider there
  reveals a model dropdown for it. Just below that, a **Preferred websites
  for job search** list lets you add sites (a favorite job board, a
  company's careers page) for "Search Jobs" to specifically check alongside
  its own general web search. Below that: the estimated spend counter, and
  the seven providers' API keys/models plus which one is "active" (the
  default every task without its own override uses).
- **Ask AI** — settings for the "Ask AI" chat window specifically,
  separate from the AI tab above:
  - **Model** — its own provider + model picker (same shape as Model per
    action; auto-saves as soon as you change it, unlike the AI tab's
    batched Save button).
  - **Chat window position** — where the window opens on your screen
    (Center, or one of the four corners).
  - **Saved tasks** — reusable instructions with a label, e.g. "Interview
    prep". Pull one up with the **#** button in the chat window instead of
    retyping its instructions every time; it stays attached to every
    message in that chat (shown as a small "#label" chip) until cleared or
    swapped for another.
- **Info** — your CV, cover letter, About Me notes, addresses, resources,
  and backup export/import. Everything the AI draws on as context.
- **Jobs** — which model extracts job details for "Save this job", the
  export file name, and the live table of every job you've saved (edit
  Results, remove rows, re-export any time). Also **Sync from Gmail**: scans
  your Gmail for job-application emails from the last 90 days (LinkedIn,
  Indeed, and direct/ATS senders like Ashby, Greenhouse, Lever, Workday,
  etc.) and builds a color-coded Excel tracker straight to your Downloads
  folder, overwriting the same file each click; title/company/status are
  extracted with pattern-matching, so a few rows may need a manual fix
  afterward. Needs a one-time Gmail sign-in (read-only) via Chrome's built-in
  Identity API the first time you click it — **Chrome only**, since Firefox,
  Safari, and Orion don't implement that API (Firefox's `identity` namespace
  lacks `getAuthToken`; Safari/Orion have no `identity` namespace at all).
- **Quick Access** — add or remove the small icon-only buttons shown in the
  popup, each with its own icon, color, and behavior (copy text, copy a
  link, or open a local file).
- **Prompts** — the exact instructions sent to the AI for each of the ten
  tasks this extension performs (Parse CV, Autofill this page, Extract cover
  letter text, Extract document text, Generate cover letter, Tailor CV, Ask
  AI, Save this job, Add to Calendar, Search Jobs), editable and saved per task. The built-in default text
  for each lives in `shared/prompts.js` (`DEFAULT_PROMPTS`), shared with
  `background.js`; edits are stored separately as overrides
  (`chrome.storage.local.promptOverrides`), so leaving a box unchanged or
  empty and saving just falls back to the default. Included in backup
  export/import, same as everything else.

## Terminal providers (Claude Code / Codex — no API key)

Besides the five API-key providers, Options → AI also offers **Claude Code
(Terminal)** and **OpenAI Codex (Terminal)** — these run through the
`claude`/`codex` CLI already logged into this Mac's Terminal (your Pro/Max or
Plus/Pro/Team subscription), instead of a per-token API key.

A browser extension can't spawn a process itself — no `child_process`, no
shell access, nothing, in any browser, by design. What makes this work is
[Chrome/Firefox Native Messaging](https://developer.chrome.com/docs/apps/nativeMessaging):
a small, separately-registered bridge that lets the extension launch a
native program and exchange JSON messages with it over stdin/stdout. Rather
than a standalone helper binary, the "native program" here is the sibling
[Mac app](https://github.com/farhadsh1992/cv-autofill-mac-app)'s own
executable — the browser launches it in a headless mode it detects itself
(see `NativeMessagingHost.swift` / `CVAutoFillApp.swift` in that repo), which
reuses the exact same Claude Code / Codex integration the Mac app's own GUI
uses, no duplicate logic to maintain. Each request is a fresh, separate
launch of that binary — it doesn't reach into an already-open GUI window if
you happen to have one open, and there's no live-terminal view here the way
the Mac app has (native messaging is one request, one response — for
watching a call happen live, use the Mac app itself).

**Chrome and Firefox only.** Safari and Orion don't support this native
messaging mechanism — a Safari/Orion extension talking to a helper app needs
a completely different architecture (bundled app + XPC), which isn't built
here.

**One-time setup, from Terminal** (the extension can't run this for you —
that's the whole reason a bridge is needed in the first place):

```bash
cd native-host
bash install.sh
```

It finds the Mac app (checks `/Applications` and the sibling
`cv_autofill_mac_app/dist/` build, or asks for the path), then asks for this
extension's ID from each browser (`chrome://extensions` with Developer mode
on; `about:debugging#/runtime/this-firefox` for Firefox) and writes the
native messaging host manifest(s) that point at it. Re-run it if you move or
rebuild the Mac app afterward — the manifest has an absolute path baked in.
Options → AI → Claude Code/OpenAI Codex has a "Check bridge" button to
confirm it's wired up.

## Setup

**Options → AI provider** lets you add a key for as many of the five
API-key providers as you want — they're all kept ready to use — then pick
which one is **active** with the "Currently using" dropdown (this dropdown
also includes the two terminal providers described above, once their bridge
is set up). Switch anytime without re-entering anything.

- OpenAI: https://platform.openai.com/api-keys (`gpt-4o-mini` is the default model; the GPT-5.6 family — `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna` — is also in the dropdown)
- Anthropic: https://console.anthropic.com/settings/keys (`claude-sonnet-5` is the default model)
- Kimi (Moonshot): https://platform.moonshot.ai/console/api-keys (`kimi-k2.5` is the default model)
- Gemini (Google): https://aistudio.google.com/apikey (`gemini-3.5-flash` is the default model)
- DeepSeek: https://platform.deepseek.com/api_keys (`deepseek-v4-flash` is the default model)

Every model picker (per-provider defaults above, and the per-action "Model per
action" pickers) also has a small text field next to it for typing any model
ID directly — use it if a provider ships something newer than what's in the
dropdown, without waiting for this extension to be updated.

Each needs a real API key from that provider's own developer console, billed
per call — none of them offer a public "log in with your consumer chat
account" flow for third-party extensions like this one, so there's no way to
reuse a ChatGPT Plus / Claude Pro / Gemini Advanced subscription here.
**DeepSeek is no exception**: its weights are open-source, but this hosted
API bills per token just like the other four — only DeepSeek's own consumer
chat app (chat.deepseek.com) is free, and that's a separate product this
extension doesn't use.

**Kimi and DeepSeek don't support reading uploaded PDF files** (Kimi's API
only documents a separate file-upload endpoint, not inline PDFs in a chat
message; DeepSeek's is text-only) — CV, cover letter, and About-Me PDF
uploads need OpenAI, Anthropic, or Gemini active instead. Everything else
(autofill, cover letter writing, CV tailoring, Ask AI) works with any of
the five.

### Estimated spend

The top of Options shows a running total, estimated from each model's
published price per token and updated after every AI call. This is a
best-effort estimate for your own awareness, not a real invoice — check
each provider's own billing dashboard for what you're actually charged.
"Reset counter" zeroes it out (e.g. after checking your real bill).

### Backup

Options → Backup has **Export backup** and **Import backup**. Export
downloads a single JSON file with everything: CV, cover letter, About Me
notes, addresses, resources, CV style, and your saved API keys for all four
providers — enough to fully restore the extension after a reinstall or on a
new browser via Import. **This file contains your API keys in plain text —
keep it somewhere private and never commit it to a Git repo or share it.**
To "update" a backup, just export again over the same file/location.

(An earlier version of this tried to let you pick a folder to auto-mirror
into on every save, using the File System Access API — that's confirmed
broken specifically inside browser extension pages regardless of any
permission grant, [not just on this Mac](https://issues.chromium.org/issues/40240444).
It's also Chromium-only, so it wouldn't have worked in Firefox/Safari either.
Plain Export/Import via the browser's normal file dialogs works reliably
everywhere this extension runs, so that's what's here instead.) The
extension always reads from its own internal storage either way — a backup
file is just a snapshot, never the source of truth.

This same backup JSON is also what the [Mac app](https://github.com/farhadsh1992/cv-autofill-mac-app)'s
own Export/Import backup reads and writes (Settings → Backup there) — export
from one, import into the other, to move your CV, resources, applied jobs,
and API keys across. It's manual, not automatic (the two run in completely
separate sandboxes with no shared storage — see that repo's README for why),
and a few things don't survive the trip either way: the Mac app doesn't
support Kimi/Gemini keys or Addresses yet, and folds About Me notes into a
single text field instead of keeping them labeled separately.

### Applied jobs

**Save this job** (popup) and **Options → Jobs** share the same underlying
table (`chrome.storage.local`, key `savedJobs`) — that's the real source of
truth, always live, always current, editable/removable right there in
Options regardless of what happens with any exported file.

Every save also writes a fresh `<file name>.docx` (a landscape table:
Job title / Company / Date / Location / Requirements / Link / Results) and a
matching `.json` straight to your browser's default downloads folder — no
save dialog, and each save overwrites the same file (`conflictAction:
"overwrite"`) instead of piling up `(1)`, `(2)`, ... copies like a normal
repeated download would. Unlike Backup above, this one doesn't let you pick
a custom location — it trades that off for a one-click save with nothing to
confirm. If you want the files somewhere else, move them after the fact, or
just skip them and use the live table in Options → Jobs directly.

### Sync from Gmail setup (one-time, Chrome only)

**Sync from Gmail** (Options → Jobs) uses Chrome's Identity API, which signs
you in through your own registered Google Cloud OAuth client rather than a
generic key — `manifest.json`'s `oauth2.client_id` ships as a placeholder
(`REPLACE_WITH_YOUR_GOOGLE_CLOUD_OAUTH_CLIENT_ID.apps.googleusercontent.com`)
that has to be swapped for a real one before this feature will work.

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and
   create a new project (or pick an existing one) from the project dropdown
   at the top.
2. **Enable the Gmail API**: left sidebar → *APIs & Services* → *Library* →
   search "Gmail API" → **Enable**.
3. **Configure the OAuth consent screen**: *APIs & Services* → *OAuth
   consent screen*.
   - User type: **External** (still works for personal use without Google
     review, as long as you add yourself as a test user in the next step).
   - Fill in an app name (e.g. "CV AutoFill Gmail Sync"), your email as the
     support email and developer contact.
   - **Scopes**: add `https://www.googleapis.com/auth/gmail.readonly`.
   - **Test users**: add your own Gmail address here. While the app stays
     in "Testing" status (the default, no Google review needed), only
     accounts listed here can sign in — that's fine, it's just you.
4. **Create the OAuth client**: *APIs & Services* → *Credentials* → **Create
   Credentials** → **OAuth client ID**.
   - Application type: **Chrome Extension**.
   - Item ID: `ohmobalpgggaefnlbmebbkcnjbimioca` — this extension's ID is
     fixed by the `key` field already in `manifest.json`, so it's the same
     value however/wherever you load the extension. (You can double-check
     it matches what `chrome://extensions` shows once loaded, in case that
     ever changes.)
   - Click **Create** — you'll be shown a Client ID ending in
     `.apps.googleusercontent.com`. Copy it.
5. Open `manifest.json` in this folder and replace the placeholder with the
   real value:
   ```json
   "oauth2": {
     "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]
   },
   ```
6. Reload the extension at `chrome://extensions` (the reload icon on its
   card) so the new manifest takes effect.
7. Click **Update Excel from Gmail** (Options → Jobs) — a Google sign-in
   popup appears. Since the app is unverified (fine for personal-only use),
   you'll see a "Google hasn't verified this app" screen — click
   **Advanced** → **Go to [your app name] (unsafe)**, then approve the
   read-only Gmail scope. This consent is one-time per ~7 days while the app
   stays in Testing mode; re-approving after that is just clicking through
   the same screen again.

This is Chrome-only — see "Sync from Gmail" above for why Firefox, Safari,
and Orion can't use it.

## Load it in Firefox (development / personal use)

1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `manifest.json` inside this folder.
4. The extension icon appears in the toolbar. It stays loaded until you
   restart Firefox (temporary add-ons don't persist across restarts). For a
   permanent install you'd need to sign it via
   [addons.mozilla.org](https://addons.mozilla.org) (self-distribution
   signing is free, even unlisted).

## Load it in Safari (macOS)

Safari can't load a raw WebExtension folder directly — Apple requires
WebExtensions to be wrapped in a native app/Xcode project. Apple provides a
converter for exactly this:

```bash
xcrun safari-web-extension-converter [path of app]
```

This generates an Xcode project wrapping the extension. Then:

1. Open the generated `.xcodeproj` in Xcode.
2. Build and run it (▶) — this installs a small host app plus the Safari
   extension.
3. In Safari, go to **Settings → Extensions**, enable "Farhad's CV AutoFill".
4. You may also need **Settings → Advanced → Show features for web
   developers**, then **Developer → Allow Unsigned Extensions**, since this
   isn't notarized/App-Store-signed.

You'll need Xcode installed and a free Apple ID for local signing (no paid
Developer Program needed just to run it locally on your own Mac). To
actually distribute it to other people via the App Store, you'd need a paid
Apple Developer account and to go through App Review.

## Load it in Orion (macOS)

Orion (Kagi's browser) can load an unpacked WebExtension folder directly —
no Xcode conversion needed. Open **Settings → Extensions**, use its
install-from-folder option (may be behind a developer-mode toggle), and
point it at this folder. See [INSTALL.txt](INSTALL.txt) for more detail.

## Files

```
manifest.json           Manifest V3 config
background.js           Service worker — calls OpenAI/Anthropic/Kimi/Gemini/DeepSeek APIs, tracks estimated spend
shared/blocklist.js     Sensitive-field keyword filter, shared by background + popup
shared/theme.js         Applies manual theme/accent-color overrides on every page
shared/prompts.js       Default per-task AI instruction text (DEFAULT_PROMPTS), shared by
                        background.js and options.js's Prompts tab
shared/models.js        Per-provider model catalog (MODEL_CATALOG), shared by background.js and
                        options.js's Model per action pickers
native-host/install.sh  One-time setup for the Claude Code/Codex terminal providers — registers
                        the sibling Mac app as a Chrome/Firefox native messaging host
lib/docx.js             Standalone .docx → plain text/style extractor (no external library)
lib/pdf-writer.js       Standalone plain text → PDF writer (no external library)
lib/docx-writer.js      Standalone plain data → .docx writer (CV template + optional photo/color,
                        a plain bordered-table doc for the applied-jobs export, and a plain
                        paragraph doc for the cover letter export)
lib/calendar.js         Standalone ICS file writer + Google Calendar "quick add" URL builder,
                        used by "Add to Calendar"
popup/                  Toolbar popup UI — autofill, cover letter, tailored CV, add info,
                        add to calendar, ask AI
options/                Appearance/AI/Info/Jobs/Prompts tabs — theme & color, provider keys &
                        per-action model routing & spend estimate, CV/cover letter upload,
                        about me, addresses, resources, export/import backup, applied jobs,
                        per-task prompt editor
windows/                Small popup windows opened from the toolbar popup ("Add info",
                        "Add to Calendar", "Ask AI", "Search Jobs" results)
```

Both `popup/` and `options/` follow the OS/browser color scheme automatically
(`prefers-color-scheme`, with an explicit `color-scheme: light dark` so
Chromium doesn't apply its own forced-dark heuristics on top).

## Limitations

- Free-text "Why do you want to work here?"-style answers (in Autofill) and
  the generated cover letter are both grounded in your CV data, but read
  them before submitting — they can still be generic if your CV or the job
  page doesn't give the model much to work with.
- Field-upload buttons (attach your resume as a file) can't be filled
  programmatically for security reasons in all browsers — you'll still
  attach your CV file yourself.
- Very unusual form markup (heavy custom JS widgets, shadow DOM, iframes)
  may not be detected by the field scanner.
- The `.docx` text extractor is a minimal, dependency-free implementation —
  it handles standard Word/Google Docs/LibreOffice output well, but complex
  layouts (tables, text boxes, multi-column) may lose some structure. If
  extraction looks wrong, paste the text instead.
- The generated tailored CV `.docx` is a clean, simple, single-style layout —
  it does not try to reproduce the exact visual formatting of whatever CV
  file you originally uploaded (fonts, tables, multi-column layouts). It's a
  content rewrite, not a template clone. The one exception: if the source
  was a `.docx` with an embedded photo and/or a theme accent color, those
  two specific things get carried over — nothing else about the layout.
- Photo/color extraction only works for `.docx` uploads, not PDF — PDFs
  don't expose an embedded image or theme color the same structured way,
  and there's no local PDF-rendering capability in the extension to work
  around that. Uploading as `.docx` is the way to get this.
- Resource website fetching is a plain `fetch()` + HTML-to-text pass — pages
  that require login (most of LinkedIn, for instance) or render their content
  via client-side JavaScript will often come back mostly empty. Static pages
  (a personal site, a GitHub profile README) work well.

## License

[MIT](LICENSE)

### B 2.0.10 and later

Autofill makes one AI mapping request for the page. Local JavaScript matches dropdown labels, waits for suggestions and checks for visible skill tags. It skips ambiguous choices. Review the report before submitting, especially on custom widgets.

Settings → Info includes Backup and GitHub updates. A backup contains personal records, prompts, model routing, private API keys, Career Desk pairing and weekly check preferences. Browser permissions, active windows, temporary actions and external databases stay separate. Only import a trusted file.

Weekly checks use the public GitHub latest release endpoint. A newer stable vX.Y.Z tag prompts you in the popup. Use Check for updates for a manual check. View release works without the Mac helper.

On this Mac, Orion and Ishtar load an installed copy at ~/Library/Application Support/CV AutoFill Updater/Extension, not this checkout, and Safari uses its signed wrapper in ~/Applications. Run `bash scripts/setup-updater.sh` once, then `bash scripts/install-extension.sh` to install the current checkout into all three. Update on this Mac opens a confirmation dialog. After approval the helper downloads the selected GitHub release ZIP, checks its SHA-256 against the release, replaces the installed copy, backs up the old Safari app and signs the updated resources using the same installed development certificate. Restart Safari and Ishtar and reload the extension in Orion. The helper needs no Git checkout, only the signing tools and the original signing identity. Re-run setup after changing helper scripts.

### Muse.ai CLI

Settings → AI offers Muse.ai CLI as a text provider through paired Career Desk. It uses the third-party [muse-cli client](https://github.com/nikships/muse-cli) in a uv tool environment on the Mac. Install the client separately if you trust it, sign in using its instructions, and check `muse-cli status`. After changing the Python bridge run `python3 career/install.py` on an existing Career Desk installation.

Each call creates a persistent Muse side chat. The request can include CV details and untrusted page text. Use a Muse account with tools disabled. The extension cannot enforce remote agent permissions. Credentials stay with the CLI and are excluded from extension backups. PDF uploads require a document-capable provider.
