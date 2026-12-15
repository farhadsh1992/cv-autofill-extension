// A small, targeted LaTeX -> HTML converter — NOT a general LaTeX engine.
// It only understands the specific macro vocabulary the CV/cover-letter
// LaTeX templates (shared/latex-templates.js) and the latexCvFill prompt
// actually produce (\sidebarhead, \mainhead, \eduentry, \skillcat,
// \jobheader, tightitemize/itemize, \href, \textbf/\textit, common escaped
// characters, a few accent macros). It's used to render the filled LaTeX
// CV as an editable HTML preview (windows/latex-result.js) without trying
// to reproduce the real layout tricks (tikz, eso-pic, paracol, tcolorbox)
// that made a general tool like pandoc fail on this template. Anything
// outside that known vocabulary degrades gracefully (best-effort text
// passthrough) rather than throwing — a heavily hand-edited template just
// won't render perfectly here, but won't break the window either.

const LATEX_ACCENT_MAP = {
  "c{c}": "ç",
  "'e": "é",
  "'a": "á",
  "'o": "ó",
  "'u": "ú",
  "`e": "è",
  "`a": "à",
  '"o': "ö",
  '"u': "ü",
  "~n": "ñ",
  "~a": "ã",
  "~o": "õ",
};

const LATEX_SKIP_MACROS = new Set([
  "noindent",
  "justifying",
  "raggedright",
  "raggedleft",
  "centering",
  "newline",
  "linebreak",
  "small",
  "footnotesize",
  "scriptsize",
  "normalsize",
  "large",
  "Large",
  "LARGE",
  "huge",
  "Huge",
]);

// Macros whose whole rest-of-line invocation (no braces) should be dropped —
// e.g. "\hrule height 0.6pt" or "\vspace*{4pt}foo" handled via brace-skip below.
const LATEX_SKIP_LINE_MACROS = new Set(["hrule"]);

function htmlEscape(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function latexUnescapeText(str) {
  return String(str || "")
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\\$/g, "$")
    .replace(/\\#/g, "#")
    .replace(/\\_/g, "_")
    .replace(/\\textbackslash\{\}/g, "\\")
    .replace(/\\textasciitilde\{\}/g, "~")
    .replace(/\\textasciicircum\{\}/g, "^")
    .replace(/\\textperiodcentered/g, "·")
    .replace(/~/g, " ") // LaTeX non-breaking space
    .replace(/---/g, "—")
    .replace(/--/g, "–");
}

// Parses a LaTeX fragment into HTML. Returns { html, paragraphs } where html
// is a single string with <p>/<ul> block output (paragraph breaks from
// blank lines / \par are respected).
function latexFragmentToHtml(input) {
  input = String(input || "");
  let i = 0;
  const n = input.length;

  function findMatchingBrace(openPos) {
    let depth = 0;
    for (let j = openPos; j < n; j++) {
      const ch = input[j];
      if (ch === "\\" && j + 1 < n) {
        j++;
        continue;
      }
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) return j;
      }
    }
    return n;
  }

  function readGroupContent() {
    // caller has verified input[i] === '{'
    const end = findMatchingBrace(i);
    const content = input.slice(i + 1, end);
    i = end + 1;
    return content;
  }

  function findEnvEnd(envName, fromPos) {
    const endTag = `\\end{${envName}}`;
    const idx = input.indexOf(endTag, fromPos);
    return idx === -1 ? n : idx;
  }

  // Consumes N consecutive {..} groups starting at current position
  // (skipping whitespace between them), returns array of raw group strings.
  function readGroups(count) {
    const groups = [];
    for (let k = 0; k < count; k++) {
      while (i < n && /\s/.test(input[i])) i++;
      if (input[i] !== "{") {
        groups.push("");
        continue;
      }
      groups.push(readGroupContent());
    }
    return groups;
  }

  const BLOCK_MACROS = {
    sidebarhead: 1,
    mainhead: 1,
    eduentry: 4,
    skillcat: 2,
    jobheader: 4,
    href: 2,
  };

  const blocks = []; // array of html strings; blank entries become paragraph breaks
  let buf = ""; // current inline text buffer, latex source (not yet escaped)

  function flushBufAsParagraph() {
    const html = inlineToHtml(buf);
    buf = "";
    if (html.trim()) blocks.push(`<p>${html}</p>`);
  }

  function inlineToHtml(text) {
    // Recursively converts inline LaTeX (no block macros expected) to HTML,
    // handling groups-with-leading-switches ({\bfseries ...}), \textbf{},
    // \textit{}, \faXxx icons (dropped), accents, and escaped chars.
    let out = "";
    let p = 0;
    const len = text.length;
    while (p < len) {
      const ch = text[p];
      if (ch === "\\") {
        // Line break (\\) and "control space" (\ ) both just become a
        // normal space/break — neither is a real escaped character.
        if (text[p + 1] === "\\") {
          out += "<br>";
          p += 2;
          // \\[3pt] — an optional extra-spacing argument, not real content.
          if (text[p] === "[") {
            const close = text.indexOf("]", p);
            p = close === -1 ? p : close + 1;
          }
          continue;
        }
        if (text[p + 1] === " " || text[p + 1] === "\n" || text[p + 1] === ",") {
          out += " ";
          p += 2;
          continue;
        }
        // symbol command (\&, \%, \_, \{, \}, \$, \~, \^)
        const next = text[p + 1];
        if (next && !/[a-zA-Z]/.test(next)) {
          out += htmlEscape(latexUnescapeText("\\" + next));
          p += 2;
          continue;
        }
        // accent macros like \c{c}, \'e, \`e, \"o
        let matchedAccent = false;
        for (const [key, val] of Object.entries(LATEX_ACCENT_MAP)) {
          if (text.startsWith(key, p + 1)) {
            out += htmlEscape(val);
            p += 1 + key.length;
            matchedAccent = true;
            break;
          }
        }
        if (matchedAccent) continue;

        // named command
        let j = p + 1;
        let name = "";
        while (j < len && /[a-zA-Z]/.test(text[j])) {
          name += text[j];
          j++;
        }
        p = j;
        if (text[p] === "*") p++;

        if (!name) {
          p++; // stray backslash, skip
          continue;
        }

        if (name === "faIcon" || /^fa[A-Z]/.test(name)) {
          // FontAwesome icon macro — dropped (plain-text contact style).
          continue;
        }
        if (name === "par") {
          out += "<br>";
          continue;
        }
        if (name === "times") {
          out += "×";
          continue;
        }
        if (name === "textperiodcentered") {
          out += "·";
          continue;
        }
        if (name === "href") {
          const savedI = { p };
          // parse two groups starting from current text position using a
          // mini local brace-matcher on `text` (not the outer `input`).
          const parsed = readTwoGroupsFrom(text, p);
          if (parsed) {
            out += `<a href="${htmlEscape(parsed.g1)}" target="_blank" rel="noopener">${inlineToHtml(parsed.g2)}</a>`;
            p = parsed.nextPos;
            continue;
          }
        }
        if (name === "textbf" || name === "textit" || name === "emph" || name === "underline") {
          const parsed = readOneGroupFrom(text, p);
          if (parsed) {
            const tag = name === "textbf" ? "b" : name === "underline" ? "u" : "i";
            out += `<${tag}>${inlineToHtml(parsed.g)}</${tag}>`;
            p = parsed.nextPos;
            continue;
          }
        }
        if (LATEX_SKIP_MACROS.has(name)) continue;
        if (name === "vspace" || name === "needspace" || name === "hspace") {
          const parsed = readOneGroupFrom(text, p);
          if (parsed) p = parsed.nextPos;
          continue;
        }
        if (LATEX_SKIP_LINE_MACROS.has(name)) {
          const eol = text.indexOf("\n", p);
          p = eol === -1 ? len : eol;
          continue;
        }
        if (name === "color") {
          const parsed = readOneGroupFrom(text, p);
          if (parsed) p = parsed.nextPos;
          continue; // color switch itself produces no visible output here
        }
        // Unknown macro: if followed by a group, best-effort keep its
        // processed contents; otherwise drop the bare command.
        const parsed = readOneGroupFrom(text, p);
        if (parsed) {
          out += inlineToHtml(parsed.g);
          p = parsed.nextPos;
        }
        continue;
      }
      if (ch === "{") {
        // A group — may start with formatting switches (\bfseries,
        // \itshape, \small, \color{navy}, ...) applying to the rest.
        const closeIdx = findMatchingBraceIn(text, p);
        const inner = text.slice(p + 1, closeIdx);
        out += renderSwitchGroup(inner);
        p = closeIdx + 1;
        continue;
      }
      if (ch === "$") {
        // Inline math — just render the (usually tiny) content as text.
        const close = text.indexOf("$", p + 1);
        const mathInner = close === -1 ? text.slice(p + 1) : text.slice(p + 1, close);
        out += inlineToHtml(mathInner);
        p = close === -1 ? len : close + 1;
        continue;
      }
      // plain char run — batch until next special char
      let j = p;
      while (j < len && text[j] !== "\\" && text[j] !== "{" && text[j] !== "}" && text[j] !== "$") j++;
      out += htmlEscape(latexUnescapeText(text.slice(p, j)));
      p = j === p ? p + 1 : j; // guard against zero progress (stray '}')
    }
    return out;
  }

  function findMatchingBraceIn(text, openPos) {
    let depth = 0;
    for (let j = openPos; j < text.length; j++) {
      const ch = text[j];
      if (ch === "\\" && j + 1 < text.length) {
        j++;
        continue;
      }
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) return j;
      }
    }
    return text.length;
  }

  function readOneGroupFrom(text, pos) {
    let p = pos;
    while (p < text.length && /\s/.test(text[p])) p++;
    if (text[p] !== "{") return null;
    const close = findMatchingBraceIn(text, p);
    return { g: text.slice(p + 1, close), nextPos: close + 1 };
  }

  function readTwoGroupsFrom(text, pos) {
    const first = readOneGroupFrom(text, pos);
    if (!first) return null;
    const second = readOneGroupFrom(text, first.nextPos);
    if (!second) return null;
    return { g1: first.g, g2: second.g, nextPos: second.nextPos };
  }

  // Handles a `{...}` group whose leading tokens may be formatting switches
  // (\bfseries, \itshape, \small, \color{navy}, ...) applying to everything
  // that follows within the same group.
  function renderSwitchGroup(inner) {
    let p = 0;
    const tags = [];
    let sizeSpan = false;
    while (p < inner.length) {
      while (p < inner.length && /\s/.test(inner[p])) p++;
      if (inner[p] !== "\\") break;
      let j = p + 1;
      let name = "";
      while (j < inner.length && /[a-zA-Z]/.test(inner[j])) {
        name += inner[j];
        j++;
      }
      if (!name) break;
      if (name === "bfseries") {
        tags.push("b");
        p = j;
      } else if (name === "itshape") {
        tags.push("i");
        p = j;
      } else if (name === "small" || name === "footnotesize" || name === "scriptsize") {
        sizeSpan = true;
        p = j;
      } else if (name === "color") {
        const parsed = readOneGroupFrom(inner, j);
        p = parsed ? parsed.nextPos : j;
      } else if (LATEX_SKIP_MACROS.has(name)) {
        p = j;
      } else {
        break; // not a recognized leading switch — treat rest as normal inline content
      }
    }
    let html = inlineToHtml(inner.slice(p));
    for (const tag of tags) html = `<${tag}>${html}</${tag}>`;
    if (sizeSpan) html = `<span class="lx-small">${html}</span>`;
    return html;
  }

  while (i < n) {
    const ch = input[i];

    if (ch === "\\") {
      // Check for \begin{tightitemize|itemize}
      if (input.startsWith("\\begin{", i)) {
        const nameEnd = input.indexOf("}", i);
        const envName = input.slice(i + 7, nameEnd);
        if (envName === "tightitemize" || envName === "itemize") {
          flushBufAsParagraph();
          const bodyStart = nameEnd + 1;
          const bodyEnd = findEnvEnd(envName, bodyStart);
          const body = input.slice(bodyStart, bodyEnd);
          const items = body
            .split(/\\item/)
            .map((s) => s.trim())
            .filter(Boolean);
          const lis = items.map((it) => `<li>${inlineToHtml(it)}</li>`).join("");
          blocks.push(`<ul>${lis}</ul>`);
          i = bodyEnd + `\\end{${envName}}`.length;
          continue;
        }
        // Unknown environment — skip its \begin{..} marker, keep contents
        // flowing. Some environments (e.g. adjustwidth{left}{right}) take
        // positional {..}{..} args right after \begin{name} — swallow those
        // too, or their raw text ("0pt", "8pt", ...) would leak into output.
        i = nameEnd + 1;
        while (input[i] === "{") i = findMatchingBrace(i) + 1;
        continue;
      }
      if (input.startsWith("\\end{", i)) {
        const nameEnd = input.indexOf("}", i);
        i = nameEnd + 1;
        continue;
      }

      let j = i + 1;
      const next = input[j];
      if (next && !/[a-zA-Z]/.test(next)) {
        buf += "\\" + next;
        i = j + 1;
        continue;
      }
      let name = "";
      while (j < n && /[a-zA-Z]/.test(input[j])) {
        name += input[j];
        j++;
      }
      const afterName = j;

      if (name === "par") {
        flushBufAsParagraph();
        i = afterName;
        continue;
      }
      if (name in BLOCK_MACROS) {
        flushBufAsParagraph();
        const savedI = i;
        i = afterName;
        const groups = readGroups(BLOCK_MACROS[name]);
        if (name === "sidebarhead") {
          blocks.push(`<h4 class="lx-sidehead">${inlineToHtml(groups[0])}</h4>`);
        } else if (name === "mainhead") {
          blocks.push(`<h3 class="lx-mainhead">${inlineToHtml(groups[0])}</h3>`);
        } else if (name === "eduentry") {
          const [degree, inst, dates] = groups;
          blocks.push(
            `<div class="lx-entry"><p><b>${inlineToHtml(degree)}</b></p><p>${inlineToHtml(inst)}</p>` +
              (dates.trim() ? `<p class="lx-small lx-muted"><i>${inlineToHtml(dates)}</i></p>` : "") +
              `</div>`
          );
        } else if (name === "skillcat") {
          const [cat, items] = groups;
          blocks.push(`<div class="lx-entry"><p><b>${inlineToHtml(cat)}</b></p><p>${inlineToHtml(items)}</p></div>`);
        } else if (name === "jobheader") {
          // A space between the two spans: the flex layout in the preview
          // already right-aligns the date/location (so this is invisible
          // there), but the Word export renders these as plain sequential
          // runs with no layout-driven gap — without it, "Researcher" and
          // "2022" render jammed together as "Researcher2022".
          const [title, dates, company, location] = groups;
          blocks.push(
            `<div class="lx-jobheader">` +
              `<p class="lx-line"><b>${inlineToHtml(title)}</b> <span class="lx-right lx-small lx-italic">${inlineToHtml(dates)}</span></p>` +
              `<p class="lx-line"><b>${inlineToHtml(company)}</b> <span class="lx-right lx-small lx-italic">${inlineToHtml(location)}</span></p>` +
              `</div>`
          );
        } else if (name === "href") {
          const [url, label] = groups;
          blocks.push(`<p><a href="${htmlEscape(url)}" target="_blank" rel="noopener">${inlineToHtml(label)}</a></p>`);
        }
        continue;
      }

      // Any other macro at block level (\vspace, \needspace, \hrule, \color,
      // \noindent, \justifying, size switches, unknown ones) — reuse the
      // inline handling by feeding just this one token back through
      // inlineToHtml via the buffer, simplest is to fall through to buf.
      buf += input.slice(i, afterName) + (input[afterName] === "*" ? "*" : "");
      i = input[afterName] === "*" ? afterName + 1 : afterName;
      continue;
    }

    if (ch === "{") {
      const close = findMatchingBrace(i);
      buf += input.slice(i, close + 1);
      i = close + 1;
      continue;
    }

    if (ch === "\n" && input[i + 1] === "\n") {
      flushBufAsParagraph();
      i += 2;
      while (i < n && input[i] === "\n") i++;
      continue;
    }

    buf += ch;
    i++;
  }
  flushBufAsParagraph();

  return blocks.filter(Boolean).join("\n");
}

if (typeof self !== "undefined") {
  self.latexFragmentToHtml = latexFragmentToHtml;
}
