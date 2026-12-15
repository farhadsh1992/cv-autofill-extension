// Applies a manual light/dark override and/or a custom accent color as
// inline CSS custom properties, so every page (popup, options, the small
// windows) stays consistent. With no override saved, this is a no-op and
// pages fall back to their normal `prefers-color-scheme` CSS.

const THEME_PALETTES = {
  light: {
    bg: "#ffffff",
    fg: "#1c1c1e",
    muted: "#666666",
    border: "#cccccc",
    panel: "#f5f5f7",
    "panel-hover": "#ececef",
    accent: "#0a84ff",
    "accent-hover": "#0071e3",
    danger: "#d70015",
    success: "#2a8f3f",
    "textarea-bg": "#ffffff",
    "code-bg": "#f5f5f7",
    "disabled-bg": "#c7c7cc",
  },
  dark: {
    bg: "#1c1c1e",
    fg: "#f2f2f7",
    muted: "#9a9a9e",
    border: "#48484a",
    panel: "#2c2c2e",
    "panel-hover": "#3a3a3c",
    accent: "#0a84ff",
    "accent-hover": "#409cff",
    danger: "#ff453a",
    success: "#32d74b",
    "textarea-bg": "#2c2c2e",
    "code-bg": "#2c2c2e",
    "disabled-bg": "#48484a",
  },
};

// Text color for 8 popup buttons (Generate cover letter/CV, Add info,
// Add to Calendar, Ask AI, Search Jobs, Save this job, Match Score) — a
// second, independent picker per button on top of the background colors
// above. Table-driven (unlike those, which each get their own named block)
// since there are 8 of them and they're otherwise identical: no hover-shade
// derivation needed, just a plain CSS var set-or-removed per button.
const TEXT_COLOR_VARS = {
  generateCoverLetterTextColor: "--generate-cover-letter-text",
  generateCvTextColor: "--generate-cv-text",
  addInfoTextColor: "--add-info-text",
  calendarButtonTextColor: "--calendar-btn-text",
  askButtonTextColor: "--ask-btn-text",
  searchJobsTextColor: "--search-jobs-text",
  saveJobTextColor: "--save-job-text",
  matchScoreTextColor: "--match-score-text",
};

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("");
}

// Shifts a hex color toward black (amount < 0) or white (amount > 0), for a hover shade.
function shadeColor(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + amount, g + amount, b + amount);
}

async function applyTheme() {
  const {
    theme = "system",
    accentColor = "",
    saveJobColor = "",
    calendarButtonColor = "",
    reviewQuestionsButtonColor = "",
    findCodeButtonColor = "",
    matchScoreButtonColor = "",
    askButtonColor = "",
    ...textColors
  } = await chrome.storage.local.get([
    "theme",
    "accentColor",
    "saveJobColor",
    "calendarButtonColor",
    "reviewQuestionsButtonColor",
    "findCodeButtonColor",
    "matchScoreButtonColor",
    "askButtonColor",
    ...Object.keys(TEXT_COLOR_VARS),
  ]);
  const root = document.documentElement.style;
  const varNames = Object.keys(THEME_PALETTES.light);

  if (theme === "light" || theme === "dark") {
    const palette = THEME_PALETTES[theme];
    for (const name of varNames) root.setProperty(`--${name}`, palette[name]);
  } else {
    for (const name of varNames) root.removeProperty(`--${name}`);
  }

  if (accentColor) {
    root.setProperty("--accent", accentColor);
    root.setProperty("--accent-hover", shadeColor(accentColor, -28));
  } else if (theme !== "light" && theme !== "dark") {
    root.removeProperty("--accent");
    root.removeProperty("--accent-hover");
  }

  // Independent of --accent — the "Save this job" button has its own color,
  // defaulting to green (set in popup.css) rather than following the theme.
  if (saveJobColor) {
    root.setProperty("--save-job-bg", saveJobColor);
    root.setProperty("--save-job-bg-hover", shadeColor(saveJobColor, -28));
  } else {
    root.removeProperty("--save-job-bg");
    root.removeProperty("--save-job-bg-hover");
  }

  // Same idea for "Add to Calendar" — its own color, defaulting to purple
  // (set in popup.css), independent of --accent and --save-job-bg.
  if (calendarButtonColor) {
    root.setProperty("--calendar-btn-bg", calendarButtonColor);
    root.setProperty("--calendar-btn-bg-hover", shadeColor(calendarButtonColor, -28));
  } else {
    root.removeProperty("--calendar-btn-bg");
    root.removeProperty("--calendar-btn-bg-hover");
  }

  // Same idea for "Answer Questions" — its own color, defaulting to blue
  // (set in popup.css), independent of the others above.
  if (reviewQuestionsButtonColor) {
    root.setProperty("--review-questions-btn-bg", reviewQuestionsButtonColor);
    root.setProperty("--review-questions-btn-bg-hover", shadeColor(reviewQuestionsButtonColor, -28));
  } else {
    root.removeProperty("--review-questions-btn-bg");
    root.removeProperty("--review-questions-btn-bg-hover");
  }

  // Same idea for "Find Code" — its own color, defaulting to the same
  // red-orange as #jobSearchBtn (set in popup.css), independent of the others.
  if (findCodeButtonColor) {
    root.setProperty("--find-code-btn-bg", findCodeButtonColor);
    root.setProperty("--find-code-btn-bg-hover", shadeColor(findCodeButtonColor, -28));
  } else {
    root.removeProperty("--find-code-btn-bg");
    root.removeProperty("--find-code-btn-bg-hover");
  }

  // Same idea for "Match Score" — its own color, defaulting to teal
  // (set in popup.css), independent of the others above.
  if (matchScoreButtonColor) {
    root.setProperty("--match-score-btn-bg", matchScoreButtonColor);
    root.setProperty("--match-score-btn-bg-hover", shadeColor(matchScoreButtonColor, -28));
  } else {
    root.removeProperty("--match-score-btn-bg");
    root.removeProperty("--match-score-btn-bg-hover");
  }

  // Same idea for "Ask AI" (also shown as "Ask ChatGPT"/"Ask Claude" — see
  // popup.js's ASK_EXTERNAL_LABELS) — its own color, defaulting to indigo
  // (set in popup.css), independent of the others above.
  if (askButtonColor) {
    root.setProperty("--ask-btn-bg", askButtonColor);
    root.setProperty("--ask-btn-bg-hover", shadeColor(askButtonColor, -28));
  } else {
    root.removeProperty("--ask-btn-bg");
    root.removeProperty("--ask-btn-bg-hover");
  }

  // Text colors for the 8 buttons above — independent of their background
  // colors, no hover-shade needed, so a plain per-key loop instead of a
  // named block per button.
  for (const [key, cssVar] of Object.entries(TEXT_COLOR_VARS)) {
    if (textColors[key]) root.setProperty(cssVar, textColors[key]);
    else root.removeProperty(cssVar);
  }
}

applyTheme();

chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    (changes.theme ||
      changes.accentColor ||
      changes.saveJobColor ||
      changes.calendarButtonColor ||
      changes.reviewQuestionsButtonColor ||
      changes.findCodeButtonColor ||
      changes.matchScoreButtonColor ||
      changes.askButtonColor ||
      Object.keys(TEXT_COLOR_VARS).some((key) => changes[key]))
  )
    applyTheme();
});
