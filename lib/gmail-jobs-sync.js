// Pulls job-application emails straight from Gmail (via chrome.identity +
// the Gmail REST API — no server, no library) and turns them into tracker
// rows. Companion to lib/xlsx-writer.js, which renders the result.
//
// This is a best-effort heuristic parser (same spirit as asking "extract
// title/company/status from this email" by hand): subject-line patterns and
// keyword matching, not a full NLP model. Expect the odd row to need a
// manual fix in Excel afterward — that's fine, the sheet is just a normal
// spreadsheet once downloaded.

const GMAIL_JOB_STATUS = {
  PENDING: "⬜ Pending",
  APPLIED: "✅ Applied",
  INTERVIEW: "✅ Interview Scheduled",
  RECRUITER: "🔔 Recruiter Contacted",
  IN_PROCESS: "🔄 In Process",
  OFFER: "✅ Offer Received",
  REJECTED: "❌ Rejected",
};

const GMAIL_SEARCH_QUERIES = [
  'subject:(application OR candidature OR interview OR entretien OR rejection OR offre OR recruiter OR opportunité OR poste OR candidacy) newer_than:90d',
  'from:(linkedin.com OR indeed.com OR welcometothejungle.com OR lever.co OR greenhouse.io OR workable.com OR smartrecruiters.com OR ashbyhq.com OR teamtailor.com OR icims.com OR myworkday.com OR recruitee.com) newer_than:90d',
];

const GMAIL_NOISE_SENDERS = ["jobalerts-noreply@linkedin.com", "newsletters-noreply@linkedin.com", "messages-noreply@linkedin.com"];

const GMAIL_NOISE_SUBJECT_PATTERNS = [
  /job alert/i,
  /profile has been (enhanced|viewed)/i,
  /people visited your profile/i,
  /others are hiring/i,
  /is hiring for/i,
  /weekly newsletter/i,
  /skills gap/i,
  /interview acceleration program/i,
  /build, deploy, and monitor/i,
  /your application was viewed by/i, // confirms interest, not a new signal — skip as its own row
];

function gmailGetAuthToken(interactive) {
  if (!chrome.identity || typeof chrome.identity.getAuthToken !== "function") {
    return Promise.reject(
      new Error(
        "this needs Chrome's built-in Google sign-in (Identity API), which only Chrome supports — Firefox, Safari, and Orion don't implement it, so this feature won't work there."
      )
    );
  }
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError || !token) {
        reject(new Error(chrome.runtime.lastError ? chrome.runtime.lastError.message : "Could not get a Gmail auth token."));
        return;
      }
      resolve(token);
    });
  });
}

function gmailRemoveCachedToken(token) {
  return new Promise((resolve) => {
    chrome.identity.removeCachedAuthToken({ token }, () => resolve());
  });
}

async function gmailApiGet(token, path, params) {
  const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`);
  for (const [key, value] of Object.entries(params || {})) {
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, item);
    } else if (value != null) {
      url.searchParams.set(key, value);
    }
  }
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    const err = new Error("Gmail authorization expired or was revoked. Try again to re-authorize.");
    err.code = 401;
    throw err;
  }
  if (!res.ok) throw new Error(`Gmail API error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function gmailListMessageIds(token, query, maxPages) {
  const ids = new Set();
  let pageToken;
  for (let page = 0; page < maxPages; page++) {
    const data = await gmailApiGet(token, "messages", { q: query, maxResults: 100, pageToken });
    for (const m of data.messages || []) ids.add(m.id);
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return ids;
}

async function gmailFetchMetadataBatch(token, ids, onProgress) {
  const CONCURRENCY = 8;
  const idList = [...ids];
  const results = [];
  for (let i = 0; i < idList.length; i += CONCURRENCY) {
    const chunk = idList.slice(i, i + CONCURRENCY);
    const chunkResults = await Promise.all(
      chunk.map((id) =>
        gmailApiGet(token, `messages/${id}`, { format: "metadata", metadataHeaders: ["Subject", "From", "Date"] }).catch(() => null)
      )
    );
    results.push(...chunkResults.filter(Boolean));
    if (onProgress) onProgress(`Fetched ${Math.min(i + CONCURRENCY, idList.length)}/${idList.length} emails...`);
  }
  return results;
}

function gmailHeader(message, name) {
  const h = (message.payload && message.payload.headers) || [];
  const found = h.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return found ? found.value : "";
}

function gmailClassifySource(fromHeader) {
  const f = (fromHeader || "").toLowerCase();
  if (f.includes("linkedin.com")) return "LinkedIn";
  if (f.includes("indeed.com")) return "Indeed";
  if (f.includes("welcometothejungle.com")) return "WTTJ";
  return "Direct";
}

function gmailClassifyStatus(text) {
  const t = (text || "").toLowerCase();
  const has = (words) => words.some((w) => t.includes(w));

  if (
    has([
      "not selected",
      "unable to move forward",
      "won't be moving forward",
      "will not be moving forward",
      "decided to move forward with other candidates",
      "decided not to",
      "not progressing",
      "isn't progressing",
      "not the right fit",
      "not an ideal fit",
      "no longer being considered",
      "regret to inform",
      "has not been registered",
      "not been successful",
      "unsuccessful",
    ])
  )
    return GMAIL_JOB_STATUS.REJECTED;

  if (has(["congratulations", "pleased to offer", "offer of employment", "job offer", "we would like to offer"]))
    return GMAIL_JOB_STATUS.OFFER;

  if (
    has([
      "interview",
      "coding challenge",
      "technical assessment",
      "codesignal",
      "hackerrank",
      "schedule a call",
      "book a time",
      "book your interview",
      "invite you to interview",
    ])
  )
    return GMAIL_JOB_STATUS.INTERVIEW;

  if (has(["reached out", "recruiter", "would love to chat", "interested in your profile", "noticed your profile"]))
    return GMAIL_JOB_STATUS.RECRUITER;

  if (has(["next steps", "following up", "in the process of reviewing", "under review", "still reviewing", "currently reviewing"]))
    return GMAIL_JOB_STATUS.IN_PROCESS;

  if (
    has([
      "thank you for applying",
      "thank you for your application",
      "application received",
      "we received your application",
      "your application has been received",
      "successfully submitted",
      "we have received your application",
      "application submitted",
      "your application to",
      "your application was sent",
      "confirm that we have received",
    ])
  )
    return GMAIL_JOB_STATUS.APPLIED;

  return GMAIL_JOB_STATUS.PENDING;
}

const GMAIL_TITLE_COMPANY_PATTERNS = [
  /application to (.+?) at (.+)$/i,
  /application for (?:the )?(.+?) (?:position|role) at (.+)$/i,
  /application for (.+?) at (.+)$/i,
  /applying for the (.+?) (?:position|role) at (.+)$/i,
  /applying to (?:the )?(.+?) (?:position|role) at (.+)$/i,
];

const GMAIL_COMPANY_ONLY_PATTERNS = [
  /application was sent to (.+)$/i,
  /thank you for applying to (.+?)!?$/i,
  /thanks for applying to (.+?)!?$/i,
  /application to (.+?)$/i,
  /application at (.+?)$/i,
];

function gmailExtractTitleCompany(subject) {
  const s = (subject || "").trim();
  for (const re of GMAIL_TITLE_COMPANY_PATTERNS) {
    const m = s.match(re);
    if (m) return { title: m[1].trim(), company: m[2].trim() };
  }
  for (const re of GMAIL_COMPANY_ONLY_PATTERNS) {
    const m = s.match(re);
    if (m) return { title: "", company: m[1].trim() };
  }
  return { title: "", company: "" };
}

function gmailNormalizeKey(str) {
  return (str || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function gmailIsNoise(subject, sender) {
  if (GMAIL_NOISE_SENDERS.some((s) => (sender || "").toLowerCase().includes(s))) return true;
  return GMAIL_NOISE_SUBJECT_PATTERNS.some((re) => re.test(subject || ""));
}

function gmailDedupeRows(rawRows) {
  const map = new Map();
  for (const r of rawRows) {
    const key = `${gmailNormalizeKey(r.company)}||${gmailNormalizeKey(r.title)}`;
    let existing = map.get(key);
    if (!existing) {
      existing = { ...r, appliedDate: r.status === GMAIL_JOB_STATUS.APPLIED ? r.date : null, latestDate: r.date };
      map.set(key, existing);
      continue;
    }
    if (r.status === GMAIL_JOB_STATUS.APPLIED && (!existing.appliedDate || r.date < existing.appliedDate)) {
      existing.appliedDate = r.date;
    }
    if (r.date >= existing.latestDate) {
      existing.latestDate = r.date;
      existing.status = r.status;
      existing.notes = r.notes;
      existing.source = r.source;
      if (r.location) existing.location = r.location;
    }
    if (!existing.company && r.company) existing.company = r.company;
    if (!existing.title && r.title) existing.title = r.title;
  }
  return [...map.values()]
    .map((r) => ({
      source: r.source,
      title: r.title,
      company: r.company,
      location: r.location || "",
      dateApplied: r.appliedDate || r.latestDate,
      status: r.status,
      notes: r.notes,
    }))
    .filter((r) => r.company) // drop rows we couldn't attach to any company at all
    .sort((a, b) => (a.dateApplied < b.dateApplied ? 1 : -1));
}

// onProgress(text) is called periodically with a short human-readable status update.
async function syncJobsFromGmail(onProgress) {
  const report = (t) => onProgress && onProgress(t);

  report("Requesting Gmail access...");
  let token;
  try {
    token = await gmailGetAuthToken(true);
  } catch (err) {
    throw new Error(`Gmail sign-in failed: ${err.message}`);
  }

  report("Searching Gmail...");
  const idSet = new Set();
  try {
    for (const query of GMAIL_SEARCH_QUERIES) {
      const ids = await gmailListMessageIds(token, query, 6);
      for (const id of ids) idSet.add(id);
    }
  } catch (err) {
    if (err.code === 401) {
      await gmailRemoveCachedToken(token);
      throw new Error("Gmail authorization expired. Click the button again to re-authorize.");
    }
    throw err;
  }

  if (!idSet.size) return [];

  const messages = await gmailFetchMetadataBatch(token, idSet, report);

  report("Classifying emails...");
  const rawRows = [];
  for (const msg of messages) {
    const subject = gmailHeader(msg, "Subject");
    const from = gmailHeader(msg, "From");
    const dateHeader = gmailHeader(msg, "Date");
    if (gmailIsNoise(subject, from)) continue;

    const { title, company } = gmailExtractTitleCompany(subject);
    if (!company) continue;

    const parsedDate = dateHeader ? new Date(dateHeader) : msg.internalDate ? new Date(Number(msg.internalDate)) : new Date();
    const dateStr = isNaN(parsedDate) ? "" : parsedDate.toISOString().slice(0, 10);
    const combinedText = `${subject} ${msg.snippet || ""}`;

    rawRows.push({
      source: gmailClassifySource(from),
      title,
      company,
      location: "",
      date: dateStr,
      status: gmailClassifyStatus(combinedText),
      notes: subject,
    });
  }

  return gmailDedupeRows(rawRows);
}

if (typeof self !== "undefined") {
  self.GMAIL_JOB_STATUS = GMAIL_JOB_STATUS;
  self.syncJobsFromGmail = syncJobsFromGmail;
}
