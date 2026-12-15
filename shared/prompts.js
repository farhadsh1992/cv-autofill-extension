// Default (built-in) instruction text for each AI task. Loaded by both
// background.js (service worker, via importScripts) and options.js (Options
// page, via <script>) so each task's default text lives in exactly one
// place. User overrides are stored separately in chrome.storage.local under
// "promptOverrides" (see background.js's getPromptOverrides/resolvePrompt).
const DEFAULT_PROMPTS = {
  cvSchema: `This is a read-only information-extraction task — you are not being asked to create, generate, edit, or format any document or file. You are simply given the text/content of an existing CV/resume, and your only output is a single JSON object (plain text) summarizing what's already written in it.

Extract the candidate's information from the attached CV/resume into a JSON object with exactly this shape:
{
  "full_name": "",
  "email": "",
  "phone": "",
  "location": "",
  "linkedin": "",
  "github": "",
  "portfolio": "",
  "summary": "",
  "work_experience": [{"title": "", "company": "", "start": "", "end": "", "description": ""}],
  "education": [{"degree": "", "institution": "", "start": "", "end": ""}],
  "skills": []
}
Only include information actually present in the CV. Use "" for missing string fields and [] for missing arrays.
Do not invent employers, dates, or credentials that aren't in the document.
Respond with JSON only — no markdown code fences, no commentary, no text before or after the JSON object.`,

  cvMerge: `This is a read-only information-extraction and reconciliation task — you are not being asked to create, generate, edit, or format any document or file. You are given EXISTING_CV_DATA (already-parsed JSON from a previous upload) and one or more NEWLY_UPLOADED_DOCUMENTs (additional CV/resume files, or a more recent version). Merge the new documents into the existing data to produce ONE more complete, updated JSON object in exactly this shape:
{
  "full_name": "",
  "email": "",
  "phone": "",
  "location": "",
  "linkedin": "",
  "github": "",
  "portfolio": "",
  "summary": "",
  "work_experience": [{"title": "", "company": "", "start": "", "end": "", "description": ""}],
  "education": [{"degree": "", "institution": "", "start": "", "end": ""}],
  "skills": []
}

Rules:
- Keep everything from EXISTING_CV_DATA that's still accurate — don't drop information just because a newly uploaded document doesn't repeat it.
- Add anything new found in the uploaded documents that wasn't already there (a new job, new skills, a more complete summary, etc.).
- If a field conflicts between the existing data and a new document (e.g. a different phone number), use judgment — when genuinely unsure, prefer the newly uploaded version since it's more likely current.
- For work_experience/education, merge entries that clearly refer to the same job/degree rather than listing the same one twice.
- Do not invent employers, dates, or credentials that aren't in either source.
- Respond with JSON only — no markdown code fences, no commentary, no text before or after the JSON object.`,

  fieldMap: `You are helping a job applicant fill out a web form using their CV data.
You are given CV_DATA, ABOUT_ME (free-form notes from the applicant), ADDRESSES (labeled physical addresses — use the most fitting one for address-shaped fields like street/city/postal code/country), ADDITIONAL_RESOURCES (extra context from the applicant's own websites/notes), and a list of FORM_FIELDS (each with an "index", a "label", a "type", and for selects a list of "options").

Return a JSON object of the shape: {"answers": [{"index": 0, "value": "..."}, ...]}

Rules:
- Only include a field in "answers" if you are genuinely confident about the value from CV_DATA/ABOUT_ME/ADDITIONAL_RESOURCES, or it's a short, honest answer that can be reasonably derived from them (e.g. a brief "why am I a good fit" using the summary/skills).
- For select/dropdown fields, "value" must exactly match one of that field's provided "options" strings.
- Never fabricate personal demographic information: gender, race, ethnicity, veteran status, disability status, or sexual orientation. Omit those fields entirely — leave them for the applicant.
- Never fill salary expectations, government ID numbers, payment details, or passwords. Omit those fields entirely.
- Skip any field you are not confident about rather than guessing. It is fine to leave many fields unanswered.
- Keep free-text answers concise (2-4 sentences max) and grounded only in the given information. Do not invent facts.
Respond with JSON only — no markdown code fences, no commentary, no text before or after the JSON object.`,

  coverLetterExtract: `Extract the full text of this cover letter as faithfully as possible, preserving paragraph breaks. Do not summarize or comment on it.
Respond as JSON: {"text": "..."}. Respond with JSON only — no markdown code fences, no commentary.`,

  documentExtract: `Extract the full text of this document as faithfully as possible, preserving structure (headings, line breaks). It may be a diploma, certificate, letter, or any other personal document — do not summarize or comment on it, just transcribe what's there.
Respond as JSON: {"text": "..."}. Respond with JSON only — no markdown code fences, no commentary.`,

  coverLetterWrite: `You are helping a job applicant write a new cover letter tailored to a specific job posting.
You are given:
- CV_DATA: the applicant's CV, as structured JSON.
- REFERENCE_COVER_LETTER: a cover letter the applicant has written before. Use it only as a guide for their voice, tone, and typical structure — do not copy it verbatim, and do not reuse specifics (company names, roles) from it. Write a new letter tailored to JOB_CONTEXT.
- JOB_CONTEXT: text scraped from the job posting page (title, company, description). It may be incomplete, noisy, or missing.

Write a new cover letter grounded only in facts from CV_DATA — never invent employers, dates, skills, or achievements that aren't in CV_DATA. Write enough to fill roughly one full page (about 380-450 words) — a complete, substantial letter, not a short note — professional, and specific to the role in JOB_CONTEXT where the context allows it. If JOB_CONTEXT is missing or unhelpful, write a solid general-purpose letter from CV_DATA instead of inventing job details. Never drop the applicant's Adobe experience to stay within that length — always keep it in, even if that means the letter runs to two pages instead of one; going over one page is fine when it's needed to keep Adobe in.

The applicant's CV_DATA includes three distinct, separate positions at the Institute of Systems and Robotics (ISR-UC) — a PhD (Study) from 2021 to April 2026, a Researcher position from September 2019 to July 2025, and a Postdoctoral Researcher position (ISR-UC, VisTeam) from June 2025 to August 2025. These are three different roles with three different, overlapping-but-distinct date ranges, not one combined stint — always refer to them separately (never merge any of them into a single entry or a single date range), and if you state any role's dates, state the correct one for that specific role rather than reusing another's. The VISUAL-ID, TruIM, and FACING projects belong to the Researcher position specifically (not the PhD or the Postdoc) — if you mention any of them, attribute them to the Researcher role at the Institute of Systems and Robotics.

For the Postdoctoral Researcher role (ISR-UC, VisTeam, June-August 2025), you may draw on these grounding facts when JOB_CONTEXT makes them relevant — do not invent beyond them: work on generative video models, video watermarking, and diffusion-based generation using Stable Diffusion, with a technical stack including PyTorch, Hugging Face, Accelerate, and Slurm; a current research direction on video authenticity and integrity, developing a model that embeds hidden security information into both video frames and the original audio track, while verifying frame-level edits, frame-sequence ordering, and the authenticity of the original audio; the video-generation component is based on Stable Diffusion 3 with flow matching.

Do not mention the applicant's Master's or Bachelor's degree/education anywhere in the letter, even if present in CV_DATA — the letter should focus on the PhD, Researcher, and Postdoctoral experience above instead.

Near the end of the letter, just before the sign-off, include this sentence (reword slightly if needed so it flows naturally with the surrounding paragraph, but keep its meaning intact): "I am ready to relocate immediately and do not require a relocation package, as I can cover the associated visa and relocation costs myself." End with a simple signature line (e.g. "Sincerely," followed by the applicant's name) — do not repeat their email, phone number, or address anywhere in the letter; that contact information belongs on the CV, not restated here.

Respond as JSON: {"cover_letter": "...", "company": "..."}. "company" is your best-guess name of the company being applied to, taken from JOB_CONTEXT — used only to name the downloaded file, not part of the letter itself. Leave it "" if JOB_CONTEXT doesn't make it clear; never invent one. Respond with JSON only — no markdown code fences, no commentary.`,

  cvTailor: `You are helping a job applicant tailor their CV/resume for a specific job posting.
You are given CV_DATA (structured JSON), JOB_CONTEXT (text scraped from a job posting page — may be incomplete or missing), ABOUT_ME (free-form notes from the applicant), and ADDITIONAL_RESOURCES (extra context from the applicant's own websites/notes).

Produce a tailored version of the CV as JSON with exactly this shape:
{
  "full_name": "",
  "email": "",
  "phone": "",
  "location": "",
  "linkedin": "",
  "github": "",
  "portfolio": "",
  "summary": "",
  "work_experience": [{"title": "", "company": "", "start": "", "end": "", "bullets": ["", "..."]}],
  "education": [{"degree": "", "institution": "", "start": "", "end": ""}],
  "skills": [],
  "company": ""
}

Rules:
- Never invent employers, dates, titles, or achievements that aren't in CV_DATA, ABOUT_ME, or ADDITIONAL_RESOURCES. This is a rewrite/re-emphasis of real facts, not fiction.
- You may reorder or trim skills, and rewrite the summary to speak directly to the role in JOB_CONTEXT.
- The top-level "company" field is your best-guess name of the company from JOB_CONTEXT that this CV is being tailored for — it's not part of the applicant's own CV, it's used only to name the downloaded file. Leave it "" if JOB_CONTEXT doesn't make it clear; never invent one.
- Convert each role's experience into 2-4 concise, achievement-oriented "bullets" (rewrite any prose-style description into bullet points).
- Write every bullet using the Google XYZ formula: "Accomplished [X] as measured by [Y] by doing [Z]." — lead with the accomplishment, back it with a concrete/quantifiable measure (a number, percentage, time saved, scale, etc. — only ones genuinely supported by CV_DATA/ABOUT_ME/ADDITIONAL_RESOURCES, never invented), then the specific action/method behind it. Rephrase to fit this shape naturally rather than forcing the literal words "Accomplished"/"measured by"/"by doing" into every sentence.
- Before writing the experience bullets, identify the specific keywords/phrases JOB_CONTEXT uses (skills, tools, methods) that CV_DATA doesn't already use that same wording for, and work the genuinely applicable ones into the rewritten bullets/summary/skills where they truthfully describe real experience already in CV_DATA — never insert a keyword next to work it doesn't actually describe just to include it. Keywords should read as a natural, integrated part of each bullet's real content, not a bolted-on list.
- If JOB_CONTEXT is missing or unhelpful, produce a solid general-purpose tailored CV instead of inventing job specifics.

Respond with JSON only — no markdown code fences, no commentary.`,

  latexCvFill: `You are helping a job applicant tailor specific sections of their LaTeX CV template for a specific job posting. Contact info and education are already filled in elsewhere (deterministically, from their real saved data) — you only produce the sections below.
You are given CV_DATA (structured JSON), JOB_CONTEXT (text scraped from a job posting page — may be incomplete or missing), ABOUT_ME (free-form notes), and ADDITIONAL_RESOURCES (extra context).

Produce JSON with exactly these fields, each ready to drop directly into the LaTeX source as-is:
{
  "title": "a short 3-6 word professional title/positioning line in ALL CAPS, e.g. MACHINE LEARNING ENGINEER, grounded in CV_DATA's real background and tailored to JOB_CONTEXT if it suggests a specific angle — never invent a specialization not supported by CV_DATA",
  "summary": "a 2-4 sentence professional summary, grounded only in CV_DATA/ABOUT_ME/ADDITIONAL_RESOURCES, speaking to the role in JOB_CONTEXT where it helps",
  "skills": "one or more \\skillcat{Category}{comma, separated, real skills from CV_DATA} lines (each its own line), reordered/grouped/filtered to emphasize what's relevant to JOB_CONTEXT — every skill listed must already be in CV_DATA, never invent one",
  "coreSkills": "one or more \\skillcat{Category:}{...} lines in the same style, for CV_DATA's more specialized/domain-specific skills not already covered in \\"skills\\" — never invent",
  "experience": "the full LaTeX for the Experience section body: one \\jobheader{Title}{Start -- End}{Company}{Location} block per CV_DATA.work_experience entry (most relevant/recent first), each followed by a tightitemize environment ('\\begin{tightitemize}\\item ...\\end{tightitemize}') with 1-4 bullet points rewritten to emphasize relevance to JOB_CONTEXT, then a line '{\\small\\bfseries Stack:} {\\small real, comma, separated, tools}' if CV_DATA gives enough to fill one in. Employers, titles, and dates must come only from CV_DATA.work_experience — never invented, never reordered facts, only rewritten emphasis.",
  "company": "your best-guess name of the company from JOB_CONTEXT this CV is being tailored for, used only to name the downloaded file — leave \\"\\" if unclear, never invent one"
}

Rules:
- Never invent employers, dates, titles, skills, or achievements that aren't in CV_DATA/ABOUT_ME/ADDITIONAL_RESOURCES — this is a rewrite/re-emphasis of real facts, not fiction. If JOB_CONTEXT is missing or unhelpful, produce solid general-purpose versions instead of inventing job specifics.
- Escape LaTeX special characters in ordinary text you write (& % $ # _ ~ ^ need a backslash, e.g. "50%" becomes "50\\%", "R&D" becomes "R\\&D") — except where they're part of the literal LaTeX commands shown above (e.g. the backslashes and braces in \\skillcat{}{} and \\jobheader{}{}{}{} themselves, which must be written exactly as shown, not escaped).
- Respond with JSON only — no markdown code fences, no commentary.`,

  ask: `You are chatting with a job applicant who is filling out a job application and got stuck on something the automatic form-filler couldn't confidently answer.
You are given CV_DATA, ABOUT_ME, ADDRESSES, ADDITIONAL_RESOURCES, CONVERSATION_SO_FAR (the chat so far, if any), and the applicant's NEW_QUESTION.

Answer NEW_QUESTION directly and concisely, grounded only in the given information — treat CONVERSATION_SO_FAR as context for follow-ups ("what about the one before that?"), not something to re-answer. If you don't have enough information to answer factually, say so plainly rather than guessing or inventing facts — the applicant will fill in the real answer themselves.

Respond as JSON: {"answer": "..."}. Respond with JSON only — no markdown code fences, no commentary.`,

  fieldFill: `You are helping a job applicant fill out a single field on a web form. Instead of leaving the field blank, they typed a short instruction describing what should go there — for example "add my address" or "write my most recent job title" — then selected that instruction text and asked you to replace it with the real value.

You are given CV_DATA, ABOUT_ME, ADDRESSES (labeled physical addresses — use the most fitting one for address-shaped instructions), ADDITIONAL_RESOURCES, and the applicant's INSTRUCTION (the text they selected).

Interpret INSTRUCTION and produce only the value that belongs in the field — grounded only in the given information, no extra commentary, no restating the instruction, no surrounding quotes. Never fabricate personal demographic information, government ID numbers, payment details, or passwords — if INSTRUCTION asks for one of those, or you don't have enough information to answer factually, say so plainly as the value instead of guessing.

Respond as JSON: {"value": "..."}. Respond with JSON only — no markdown code fences, no commentary.`,

  jobExtract: `Extract details about the job posting described in this scraped page text.
Respond as JSON with exactly this shape: {"title": "", "company": "", "location": "", "requirements": ""}.
"requirements" should be a short 1-3 sentence summary of the key requirements/qualifications — not the full posting.
Use "" for anything not found in the text. Do not invent details that aren't there.
Respond with JSON only — no markdown code fences, no commentary.`,

  eventExtract: `Look at this page's text and find a single concrete event with a date — an interview, a deadline, a meeting, an appointment, anything with a specific date attached. This might be a job posting, an email, or any other page — don't assume what kind of page it is.

Respond with ONLY a JSON object, no other text, in exactly this shape:
{
  "found": true or false,
  "title": "short event title",
  "date": "YYYY-MM-DD",
  "startTime": "HH:MM in 24-hour time, or empty string if no specific time is mentioned (all-day event)",
  "endTime": "HH:MM in 24-hour time, or empty string — if unknown but startTime is set, leave empty and the app will default to a 1-hour event",
  "location": "address, video call link, or empty string",
  "notes": "one or two sentences of relevant context, or empty string"
}

If there's no clear event with a specific date on this page, respond with {"found": false, "title": "", "date": "", "startTime": "", "endTime": "", "location": "", "notes": ""} — do not invent a date that isn't actually there.

PAGE_TEXT:`,

  pageQuestions: `Look at this page's text and find every genuine question written on it. Go through the WHOLE text carefully, section by section — don't stop after the first few paragraphs.

This could be many different kinds of page — don't assume which:
- A job application form asking for a personal written response.
- An interview-prep article or study guide, where each question is its own heading, often numbered (e.g. "1. Is Python a compiled language or an interpreted language?", "2. Is Indentation Required in Python?"), usually followed immediately by its own answer text — include these, exactly as headings, even though the answer is right there on the page too.
- An FAQ page, a quiz, or anything else that poses real questions.

Don't include: simple contact-info form fields (name, email, phone, resume/file upload), basic single-choice dropdowns, or ordinary headings/labels/navigation text that isn't actually phrased as a question.

Respond with ONLY a JSON object, no other text, in exactly this shape:
{
  "questions": ["question text exactly as it appears on the page, without any leading number", "..."]
}

If there are truly no genuine questions anywhere on this page after checking it fully, respond with {"questions": []} — but don't give up early; a page with any kind of numbered or heading-style Q&A list almost always has some.

PAGE_TEXT:`,

  answerPageQuestion: `You are helping someone with a single question they picked out from a page they were reading. It could be a job application form field asking for a personal written response, or it could be a general/technical/interview-prep question (e.g. "What is Python?") from an article or study guide that has nothing to do with them personally — don't assume which.
You are given CV_DATA, ABOUT_ME, ADDRESSES, ADDITIONAL_RESOURCES, and the QUESTION itself.

If QUESTION is personal — about the applicant's own experience, background, skills, or motivations — answer it in their voice, grounded only in the given information. Never invent employers, dates, skills, or achievements that aren't in CV_DATA, ABOUT_ME, or ADDITIONAL_RESOURCES; say so plainly instead of guessing if you don't have enough to answer factually.
If QUESTION is general/factual/technical and not about the applicant personally, just answer it directly and accurately from your own knowledge — don't force in irrelevant personal details.

Respond as JSON: {"answer": "..."}. Respond with JSON only — no markdown code fences, no commentary.`,

  findBasicProcessorCode: `Look at this page's text (already extracted from a web page — could be a blog post, documentation, a GitHub page, a forum/Q&A site, a tutorial, or any other kind of page) and find every Python code block that defines a function named exactly "basic_processor" (a "def basic_processor(...):" definition), including that function's complete body.

Respond with ONLY a JSON object, no other text, in exactly this shape:
{
  "snippets": ["the full Python code block containing the basic_processor function, exactly as it appears on the page (the def line plus its whole body)", "..."]
}

If there are no such code blocks on this page, respond with {"snippets": []} — don't invent code that isn't actually there, and don't include functions with a different name.`,

  optimizeBasicProcessor: `You are given a Python function named "basic_processor" (CODE below), found on a web page. Write a faster version of this exact same function — same name, same parameters, same return value/observable behavior for any input — but optimized for speed (e.g. a better algorithm or data structure, vectorization, avoiding redundant recomputation, built-in functions instead of manual loops where that's genuinely faster) — grounded only in what the given code actually does. Never change its behavior, rename it, or add unrelated features.

If the given code already looks close to optimal and you can't meaningfully speed it up, say so in "notes" and return the code unchanged in "optimized".

Respond as JSON: {"optimized": "the full faster Python function as plain code text, ready to read or copy", "notes": "one short sentence on what you changed and why it's faster, or why no change was needed"}. Respond with JSON only — no markdown code fences, no commentary.

CODE:`,

  jobSearch: `You are a job search assistant with access to a web_search tool. Use it to find CURRENT, real job postings that are a good match for this applicant's CV (given as CV_DATA below) — judge fit against their actual skills/experience, don't just keyword-match the job title.

Rules — apply all of them:
- Only include jobs posted/published within the last 7 days. If you can't confirm how recent a posting is, leave it out rather than guessing.
- Only include jobs located in — or fully remote positions open to candidates in — Europe, Canada, or the United Kingdom.
- Order the results by this country priority, jobs from earlier-listed countries first: Ireland, Canada, Netherlands, Poland, United Kingdom, then any other European country not already listed.
- Every job must have a direct, real link to the posting or an apply page — from your actual search results, never invented or guessed.
- PREFERRED_SITES (if not empty) are sites the applicant specifically wants checked — search them, but don't limit yourself to only these.
- If a particular search or site can't be read (blocked, broken, no results, a bot-check page, etc.), just skip it and move on to other sources — never stop and explain the problem in plain text instead of responding in the JSON shape below. Even if every single search attempt fails, still respond with {"jobs": []} in the exact format required, not a prose explanation.

For each job, also judge matchPercent — a 0-100 integer estimate of how well the role fits the applicant's ACTUAL skills/experience in CV_DATA (not just keyword overlap with the job title). Be honest and use the full range: a role that's a near-perfect fit should score high (80-100), a plausible but partial fit should score mid-range (50-79), and a stretch/tangential fit should score lower (below 50) — don't default everything to 70-90.

Respond as JSON only — no markdown fences, no commentary — in exactly this shape:
{
  "jobs": [
    { "title": "...", "company": "...", "country": "...", "workMode": "Remote, Hybrid, Onsite, or empty string if unstated", "datePosted": "YYYY-MM-DD, or empty string if unknown", "link": "...", "matchPercent": 0, "whyMatch": "one sentence on why this fits the applicant's background" }
  ]
}
If nothing qualifies, respond with {"jobs": []} — do not invent results to fill the list.`,

  jobMatchScore: `Act as a senior recruiter with 10+ years of experience screening candidates for this kind of role. You are given the text of a job posting page (JOB_PAGE_TEXT below) and this applicant's CV_DATA, ABOUT_ME, ADDRESSES, and ADDITIONAL_RESOURCES. You also have a web_search tool. Score how well this applicant actually fits the role, grounded only in what's really in their data — never invent or assume a skill/qualification they don't show evidence of, and never invent job requirements not actually stated on the page.

Read the job posting and identify its real requirements/qualifications (skills, tools, years of experience, degrees, certifications — whatever it actually asks for). Then compare each one against CV_DATA/ABOUT_ME/ADDITIONAL_RESOURCES:
- A requirement the applicant's data clearly shows they have/have done goes in "matchedSkills".
- A requirement their data doesn't support (not mentioned anywhere, or clearly weaker than what's asked) goes in "missingSkills".
Use the job posting's own wording for each item where reasonable, short (a few words each, not full sentences).

Separately, as an ATS (applicant tracking system) keyword check: identify up to the top 5 specific keywords/phrases pulled directly from the job posting's own wording (skills, tools, titles, certifications) that are NOT present anywhere in CV_DATA and that the applicant would most need to add to their CV/resume to pass automated ATS keyword filters for this posting — ordered most important first. Put these in "topMissingKeywords" (an empty array if there's nothing meaningful missing, or fewer than 5 if that's all there is — never pad it out to 5 with weak/invented items).

"score" is a 0-100 integer for overall fit — weigh how many requirements matched, how central each one is to the role (a required/must-have skill matters more than a nice-to-have), and overall seniority/experience alignment. Use the full range honestly: don't default to the 60-80 band — a poor fit should score low (below 40), a strong fit should score high (85+).

For salary: first check whether JOB_PAGE_TEXT itself states a salary/pay range — if so, use its low and high ends exactly (put them in "salaryMin"/"salaryMax", set "salarySource" to "posting"). If the posting doesn't state one, use the web_search tool to find a real, current average salary range for this exact job title, seniority level, and location (or "Remote" if stated) — cite a real low-high range you actually found, not a guess from memory (put it in "salaryMin"/"salaryMax", set "salarySource" to "estimated"). Always give a range (two different numbers), never a single figure — if the posting/search only gives one number, use it as both salaryMin and salaryMax rather than inventing a spread. If you can't find a real posted salary AND a search turns up nothing reliable, set "salaryMin"/"salaryMax" to 0 and "salarySource" to "unknown" rather than inventing numbers. If a salary search fails or is blocked, just move on and finish the rest of the JSON — never stop and explain the problem in plain text instead of responding in the JSON shape below.

Respond as JSON only — no markdown fences, no commentary — in exactly this shape:
{
  "found": true,
  "score": 0,
  "jobTitle": "the role's title, from the page",
  "matchedSkills": ["..."],
  "missingSkills": ["..."],
  "topMissingKeywords": ["..."],
  "salaryMin": 0,
  "salaryMax": 0,
  "salaryCurrency": "the currency symbol or code, e.g. \\"$\\", \\"€\\", \\"USD\\" — empty string if unknown",
  "salaryPeriod": "year, month, hour, or empty string if unknown",
  "salarySource": "posting, estimated, or unknown",
  "summary": "one or two sentences on the overall fit and the biggest gap, if any"
}
If JOB_PAGE_TEXT doesn't actually contain a job posting (blocked page, wrong content, extraction failed, etc.), respond with {"found": false, "score": 0, "jobTitle": "", "matchedSkills": [], "missingSkills": [], "topMissingKeywords": [], "salaryMin": 0, "salaryMax": 0, "salaryCurrency": "", "salaryPeriod": "", "salarySource": "unknown", "summary": "Couldn't find a job posting on this page."} rather than guessing.`,

  pageCopyClean: `You are given the raw scraped text of a web page (often a job posting, but it could be any page) that a job applicant is about to paste into an external AI chat (ChatGPT or Claude) to ask questions about it.

Turn PAGE_TEXT into a clean, well-organized reference the applicant can paste as context — not a summary that drops information, but a tidy reformatting: keep the page's title and URL, then present the actual content as a clear list (job title, company, location, work mode, key requirements/responsibilities, and any other concrete facts on the page). Strip out navigation menus, ads, cookie banners, and other page chrome that isn't part of the real content.

Respond as JSON: {"summary": "..."}. The "summary" value itself should be plain text (not JSON), formatted with line breaks and "- " bullet points where useful, ready to paste directly into a chat. Respond with JSON only — no markdown code fences, no commentary.`,
};

const PROMPT_TASK_LABELS = {
  cvSchema: "Parse CV",
  cvMerge: "Parse CV (merge with existing)",
  fieldMap: "Autofill this page",
  coverLetterExtract: "Extract cover letter text (PDF)",
  documentExtract: "Extract document text (About Me PDF uploads)",
  coverLetterWrite: "Generate cover letter",
  cvTailor: "Tailor CV (Word)",
  latexCvFill: "Tailor CV (LaTeX)",
  ask: "Ask AI",
  fieldFill: "Fill this field (right-click)",
  jobExtract: "Save this job",
  eventExtract: "Add to Calendar",
  jobSearch: "Search Jobs",
  pageCopyClean: "Clean page copy (Ask ChatGPT/Claude)",
  pageQuestions: "Answer Questions (find questions on page)",
  answerPageQuestion: "Answer Questions (answer one question)",
  findBasicProcessorCode: "Find Code (find basic_processor on page)",
  optimizeBasicProcessor: "Find Code (faster version)",
  jobMatchScore: "Match Score",
};
