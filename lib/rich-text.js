// Shared "rich paragraph" model used by the Generate-result editor
// (windows/generate-result.js) and both from-scratch writers
// (lib/pdf-writer.js, lib/docx-writer.js), so a cover letter or tailored CV
// can carry font/size/highlight styling from the on-screen editor all the
// way into both exported files.
//
// A document is: Array<Paragraph>, Paragraph = Array<Run>,
// Run = { text, font, size, highlight, bold? }.
//   font:      one of RICH_FONTS' keys ("arial" | "times" | "courier")
//   size:      point size, one of RICH_SIZES
//   highlight: one of RICH_HIGHLIGHTS' keys ("none" | "yellow" | "green" | "cyan" | "magenta")
//   bold:      optional, not user-toggleable — only set internally (e.g. CV
//              headings) since only font/size/highlight are exposed as tools.
//
// Only 3 fonts are offered, not because more wouldn't be nice, but because
// the from-scratch PDF writer can only draw PDF's built-in base-14 fonts
// (no font embedding) — these 3 are exactly the ones with a PDF base font
// AND a matching real Word font name, so PDF and Word output actually look
// the same. Highlight colors are similarly limited to Word's fixed
// <w:highlight> keyword palette (it doesn't accept arbitrary hex), mapped to
// an approximate RGB for the PDF side.

const RICH_FONTS = {
  arial: { label: "Arial", docx: "Arial", pdfBase: "Helvetica" },
  times: { label: "Times New Roman", docx: "Times New Roman", pdfBase: "Times-Roman" },
  courier: { label: "Courier New", docx: "Courier New", pdfBase: "Courier" },
};

const RICH_SIZES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24];

const RICH_HIGHLIGHTS = {
  none: null,
  yellow: { label: "Yellow", docx: "yellow", rgb: [1, 0.92, 0.23] },
  green: { label: "Green", docx: "green", rgb: [0.6, 0.93, 0.6] },
  cyan: { label: "Cyan", docx: "cyan", rgb: [0.6, 0.93, 0.98] },
  magenta: { label: "Pink", docx: "magenta", rgb: [1, 0.75, 0.9] },
};

const RICH_DEFAULT_RUN = Object.freeze({ font: "arial", size: 11, highlight: "none" });

function richRun(text, overrides) {
  return { text, ...RICH_DEFAULT_RUN, ...(overrides || {}) };
}

// A valediction ("Sincerely,") that the model wrote as its own
// blank-line-separated paragraph, immediately followed by the signature
// name as another one, is really one visual block, not two independently
// spaced paragraphs — every paragraph boundary gets a gap (see the
// spacingAfter logic in pdf-writer.js/docx-writer.js), which would otherwise
// shove the name a visible blank line below "Sincerely,". Detected and
// merged into a single paragraph joined by a soft line break (embedded
// "\n" — see collectRuns/richParagraphsToHtml in generate-result.js and the
// "\n" handling in pdf-writer.js/docx-writer.js) so they render tight.
const VALEDICTION_RE = /^(sincerely|regards|best regards|kind regards|warm regards|best|respectfully|yours truly|yours sincerely|cheers)[,.]?$/i;

// Same paragraph splitting the old plain-text writers used: blank line(s)
// separate paragraphs, single newlines inside a paragraph become soft wraps.
function richParagraphsFromPlainText(text, defaultStyle) {
  const style = defaultStyle || RICH_DEFAULT_RUN;
  const chunks = (text || "")
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

  const paragraphs = [];
  for (let i = 0; i < chunks.length; i++) {
    if (VALEDICTION_RE.test(chunks[i]) && i + 1 < chunks.length) {
      paragraphs.push(`${chunks[i]}\n${chunks[i + 1]}`);
      i++;
    } else {
      paragraphs.push(chunks[i]);
    }
  }
  return paragraphs.map((p) => [{ text: p, ...style }]);
}

function richParagraphsToPlainText(paragraphs) {
  return (paragraphs || []).map((p) => p.map((r) => r.text).join("")).join("\n\n");
}

// One-time conversion of the structured tailored-CV JSON into rich
// paragraphs, so the CV preview starts out looking like a CV (bold name,
// bold section headers, bold job title/company) instead of a flat wall of
// text — the user's font/size/highlight edits then layer on top of this.
function cvJsonToRichParagraphs(cv) {
  cv = cv || {};
  const paragraphs = [];
  const push = (text, overrides) => {
    if (!text) return;
    paragraphs.push([richRun(text, overrides)]);
  };

  push(cv.full_name || "Your Name", { size: 18, bold: true });

  const contact = [cv.email, cv.phone, cv.location, cv.linkedin, cv.github, cv.portfolio].filter(Boolean).join("   |   ");
  push(contact, { size: 10 });

  if (cv.summary) {
    push("SUMMARY", { size: 12, bold: true });
    push(cv.summary, {});
  }

  if (Array.isArray(cv.work_experience) && cv.work_experience.length) {
    push("EXPERIENCE", { size: 12, bold: true });
    for (const job of cv.work_experience) {
      const heading = [job.title, job.company].filter(Boolean).join(", ");
      const dates = [job.start, job.end].filter(Boolean).join(" – ");
      push(dates ? `${heading}   (${dates})` : heading, { bold: true });
      const bullets = Array.isArray(job.bullets) && job.bullets.length ? job.bullets : job.description ? [job.description] : [];
      for (const bullet of bullets) push(`•  ${bullet}`, {});
    }
  }

  if (Array.isArray(cv.education) && cv.education.length) {
    push("EDUCATION", { size: 12, bold: true });
    for (const edu of cv.education) {
      const heading = [edu.degree, edu.institution].filter(Boolean).join(", ");
      const dates = [edu.start, edu.end].filter(Boolean).join(" – ");
      push(dates ? `${heading}   (${dates})` : heading, {});
    }
  }

  if (Array.isArray(cv.skills) && cv.skills.length) {
    push("SKILLS", { size: 12, bold: true });
    push(cv.skills.join(", "), {});
  }

  return paragraphs;
}

if (typeof self !== "undefined") {
  self.RICH_FONTS = RICH_FONTS;
  self.RICH_SIZES = RICH_SIZES;
  self.RICH_HIGHLIGHTS = RICH_HIGHLIGHTS;
  self.RICH_DEFAULT_RUN = RICH_DEFAULT_RUN;
  self.richRun = richRun;
  self.richParagraphsFromPlainText = richParagraphsFromPlainText;
  self.richParagraphsToPlainText = richParagraphsToPlainText;
  self.cvJsonToRichParagraphs = cvJsonToRichParagraphs;
}
