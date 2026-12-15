// Minimal, dependency-free .docx (OOXML/ZIP) writer — companion to lib/docx.js
// (which reads .docx). Builds a valid, minimal Word package by hand: no
// external library, no build step, no compression needed (ZIP entries are
// written STORED, uncompressed — CVs are tiny text documents).

const DOCX_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function docxCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = DOCX_CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// UTF-8, not Latin-1 truncation — the XML we write declares encoding="UTF-8",
// and content can contain non-Latin-1 characters (en dashes, bullets, accents).
function docxStringToBytes(str) {
  return new TextEncoder().encode(str);
}

function docxBase64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// entries: [{ name: string, data: Uint8Array }] — all written uncompressed (method 0).
function docxBuildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = docxStringToBytes(entry.name);
    const data = entry.data;
    const crc = docxCrc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // stored, no compression
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true); // trivial valid DOS date (1980-01-01)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + data.length;
  }

  const centralStart = offset;
  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function docxXmlEscape(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// runs: a string, or an array of {text, bold?, italic?, size?, color?}
// (size in half-points, default 22 = 11pt; color is a 6-digit hex string, no "#")
function docxParagraph(runs, opts = {}) {
  const pPrParts = [];
  if (opts.spacingAfter != null) pPrParts.push(`<w:spacing w:after="${opts.spacingAfter}"/>`);
  if (opts.spacingBefore != null) pPrParts.push(`<w:spacing w:before="${opts.spacingBefore}"/>`);
  const pPr = pPrParts.length ? `<w:pPr>${pPrParts.join("")}</w:pPr>` : "";

  const runList = Array.isArray(runs) ? runs : [{ text: runs }];
  const runsXml = runList
    .filter((r) => r.text !== "")
    .map((r) => {
      const color = r.color ? `<w:color w:val="${r.color}"/>` : "";
      // r.font: a real Word font name (e.g. "Arial") — the extension's own
      // font picker only offers 3 (see lib/rich-text.js), but this accepts
      // any string, Word substitutes if it isn't installed.
      const rFonts = r.font ? `<w:rFonts w:ascii="${docxXmlEscape(r.font)}" w:hAnsi="${docxXmlEscape(r.font)}" w:cs="${docxXmlEscape(r.font)}"/>` : "";
      // r.highlight: one of Word's fixed <w:highlight> keywords (not
      // arbitrary hex) — "none"/falsy omits the tag entirely.
      const highlight = r.highlight && r.highlight !== "none" ? `<w:highlight w:val="${r.highlight}"/>` : "";
      const rPr = `<w:rPr>${rFonts}${r.bold ? "<w:b/>" : ""}${r.italic ? "<w:i/>" : ""}${color}${highlight}<w:sz w:val="${r.size || 22}"/></w:rPr>`;
      // r.text may contain embedded "\n"s — a soft line break *within* this
      // paragraph (see the "\n" handling in windows/generate-result.js and
      // lib/rich-text.js), rendered as Word's own <w:br/> so it doesn't
      // start a new (spacingAfter-gapped) paragraph.
      const segments = r.text.split("\n");
      return segments
        .map((seg, i) => {
          const isLast = i === segments.length - 1;
          if (!seg && isLast) return ""; // no trailing empty run after a break-ending segment
          const textEl = seg ? `<w:t xml:space="preserve">${docxXmlEscape(seg)}</w:t>` : "";
          const brEl = isLast ? "" : "<w:br/>";
          return `<w:r>${rPr}${textEl}${brEl}</w:r>`;
        })
        .join("");
    })
    .join("");

  return `<w:p>${pPr}${runsXml}</w:p>`;
}

// A single inline photo paragraph, referencing a relationship id already
// declared in word/_rels/document.xml.rels. sizeEmu ~ 914400 EMU = 1 inch.
function docxPhotoParagraph(relId, sizeEmu, spacingAfter) {
  const pPr = spacingAfter != null ? `<w:pPr><w:spacing w:after="${spacingAfter}"/></w:pPr>` : "";
  const drawing = `<w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
      <wp:extent cx="${sizeEmu}" cy="${sizeEmu}"/>
      <wp:docPr id="1" name="Photo"/>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:nvPicPr><pic:cNvPr id="1" name="Photo"/><pic:cNvPicPr/></pic:nvPicPr>
            <pic:blipFill>
              <a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
              <a:stretch><a:fillRect/></a:stretch>
            </pic:blipFill>
            <pic:spPr>
              <a:xfrm><a:off x="0" y="0"/><a:ext cx="${sizeEmu}" cy="${sizeEmu}"/></a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
            </pic:spPr>
          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline>
  </w:drawing>`;
  return `<w:p>${pPr}<w:r>${drawing}</w:r></w:p>`;
}

const DOCX_IMAGE_EXT_BY_MIME = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp" };
const DOCX_IMAGE_CONTENT_TYPE = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };

// ---- Styled two-column CV doc ----
//
// A navy-header/photo/gray-sidebar layout as a real editable Word table —
// used both by windows/latex-result.js's "Download Word" (where it
// reproduces the LaTeX CV template's look — not a LaTeX->Word conversion,
// tried via pandoc first, which can't interpret the tikz/eso-pic/paracol/
// tcolorbox tricks that template uses for its layout and drops it entirely)
// and by the plain (non-LaTeX) "Generate CV" flow via cvJsonToStyledCvView
// below, so a tailored CV looks like an actual CV rather than a bare list of
// headings. Takes plain "blocks": { type:'heading'|'para'|'bullets', level?,
// text?, runs?, items? } with runs as { text, bold?, italic?, href? } — the
// caller builds these (this file has no DOM access in the background
// service-worker context), either by walking rendered HTML (latex-result.js)
// or directly from structured CV JSON (cvJsonToStyledCvView).

function docxShd(hex) {
  return `<w:shd w:val="clear" w:color="auto" w:fill="${hex}"/>`;
}

function docxCellMargins(top, bottom, left, right) {
  const side = (name, val) => `<w:${name} w:w="${val}" w:type="dxa"/>`;
  return `<w:tcMar>${side("top", top)}${side("bottom", bottom)}${side("left", left)}${side("right", right)}</w:tcMar>`;
}

// runs: array of {text, bold?, italic?, href?} — hrefs become real Word
// hyperlinks via relIds already registered in the caller's relationship map.
function docxRunsWithLinks(runs, relIdFor, opts = {}) {
  const size = opts.size || 20;
  const color = opts.color;
  const parts = [];
  let plain = [];
  const flushPlain = () => {
    if (plain.length) {
      parts.push(docxParagraph(plain, {}).replace(/^<w:p>/, "").replace(/<\/w:p>$/, ""));
      plain = [];
    }
  };
  for (const r of runs) {
    if (!r || r.text === "") continue;
    const runOpts = { text: r.text, bold: r.bold, italic: r.italic, size, color: r.href ? "2C3A4A" : color };
    if (r.href) {
      flushPlain();
      const relId = relIdFor(r.href);
      const inner = docxParagraph([{ ...runOpts, text: r.text }], {})
        .replace(/^<w:p>/, "")
        .replace(/<\/w:p>$/, "");
      const withUnderline = inner.replace("<w:rPr>", "<w:rPr><w:u w:val=\"single\"/>");
      parts.push(`<w:hyperlink r:id="${relId}">${withUnderline}</w:hyperlink>`);
    } else {
      plain.push(runOpts);
    }
  }
  flushPlain();
  return parts.join("");
}

function docxBlockToParagraphsXml(block, relIdFor, opts = {}) {
  const bodyColor = opts.headingColor || "2C3A4A";
  if (block.type === "heading") {
    const size = block.level === 3 ? 26 : 21;
    return `<w:p><w:pPr><w:spacing w:before="160" w:after="60"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${bodyColor}"/></w:pBdr></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${bodyColor}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${docxXmlEscape(
      block.text || ""
    )}</w:t></w:r></w:p>`;
  }
  if (block.type === "bullets") {
    return (block.items || [])
      .map((runs) => {
        const withBullet = [{ text: "•  " }, ...runs];
        const runsXml = docxRunsWithLinks(withBullet, relIdFor, opts);
        return `<w:p><w:pPr><w:spacing w:after="40"/><w:ind w:left="220" w:hanging="220"/></w:pPr>${runsXml}</w:p>`;
      })
      .join("");
  }
  // 'para'
  const runsXml = docxRunsWithLinks(block.runs || [], relIdFor, opts);
  if (!runsXml) return "";
  return `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr>${runsXml}</w:p>`;
}

function docxBlocksToXml(blocks, relIdFor, opts) {
  return (blocks || []).map((b) => docxBlockToParagraphsXml(b, relIdFor, opts)).join("");
}

// cvView: { fullName, title, photoBase64, photoMime, sidebarBlocks, mainBlocks }
function generateStyledCvDocx(cvView) {
  const NAVY = "2C3A4A";
  const GRAY = "EAEAEA";
  const PAGE_W = 11906,
    PAGE_H = 16838,
    MARGIN = 562; // A4, 0.39in margins, in twips
  const usable = PAGE_W - MARGIN * 2;
  const leftColW = Math.round(usable * 0.266);
  const rightColW = usable - leftColW;
  const photoColW = 1828; // 1.27in in twips

  const mediaEntries = [];
  let relCounter = 100;
  const relEntries = [];
  const hrefRelId = new Map();
  function relIdFor(href) {
    if (hrefRelId.has(href)) return hrefRelId.get(href);
    const id = `rId${relCounter++}`;
    hrefRelId.set(href, id);
    relEntries.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${docxXmlEscape(href)}" TargetMode="External"/>`);
    return id;
  }

  let photoCellXml = "";
  if (cvView.photoBase64 && cvView.photoMime && DOCX_IMAGE_EXT_BY_MIME[cvView.photoMime]) {
    const ext = DOCX_IMAGE_EXT_BY_MIME[cvView.photoMime];
    mediaEntries.push({ name: `word/media/image1.${ext}`, data: docxBase64ToBytes(cvView.photoBase64), contentType: DOCX_IMAGE_CONTENT_TYPE[ext] });
    relEntries.push(`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.${ext}"/>`);
    photoCellXml = docxPhotoParagraph("rId1", 1160000, 0);
  }

  const nameParaXml = `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="44"/></w:rPr><w:t xml:space="preserve">${docxXmlEscape(
    cvView.fullName || "Your Name"
  )}</w:t></w:r></w:p>`;
  const titleParaXml = `<w:p><w:r><w:rPr><w:color w:val="FFFFFF"/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">${docxXmlEscape(cvView.title || "")}</w:t></w:r></w:p>`;

  const headerInnerTable =
    `<w:tbl><w:tblPr><w:tblW w:w="${usable}" w:type="dxa"/><w:tblBorders>` +
    ["top", "left", "bottom", "right", "insideH", "insideV"].map((e) => `<w:${e} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`).join("") +
    `</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${photoColW}"/><w:gridCol w:w="${usable - photoColW}"/></w:tblGrid>` +
    `<w:tr><w:tc><w:tcPr><w:tcW w:w="${photoColW}" w:type="dxa"/>${docxShd(NAVY)}${docxCellMargins(0, 0, 0, 100)}<w:vAlign w:val="center"/></w:tcPr>${
      photoCellXml || "<w:p/>"
    }</w:tc><w:tc><w:tcPr><w:tcW w:w="${usable - photoColW}" w:type="dxa"/>${docxShd(NAVY)}${docxCellMargins(
      0,
      0,
      200,
      0
    )}<w:vAlign w:val="center"/></w:tcPr>${nameParaXml}${titleParaXml}</w:tc></w:tr></w:tbl>`;

  const headerRowXml =
    `<w:tr><w:trPr><w:trHeight w:val="2400" w:hRule="atLeast"/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:w="${usable}" w:type="dxa"/><w:gridSpan w:val="2"/>${docxShd(NAVY)}${docxCellMargins(140, 140, 140, 140)}<w:vAlign w:val="center"/></w:tcPr>${headerInnerTable}<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p></w:tc>` +
    `</w:tr>`;

  const sidebarXml = docxBlocksToXml(cvView.sidebarBlocks, relIdFor, { size: 19, headingColor: NAVY });
  const mainXml = docxBlocksToXml(cvView.mainBlocks, relIdFor, { size: 20, headingColor: NAVY });

  const bodyRowXml =
    `<w:tr>` +
    `<w:tc><w:tcPr><w:tcW w:w="${leftColW}" w:type="dxa"/>${docxShd(GRAY)}${docxCellMargins(200, 200, 200, 160)}</w:tcPr>${
      sidebarXml || "<w:p/>"
    }</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="${rightColW}" w:type="dxa"/>${docxCellMargins(200, 0, 280, 160)}</w:tcPr>${mainXml || "<w:p/>"}</w:tc>` +
    `</w:tr>`;

  const outerTable =
    `<w:tbl><w:tblPr><w:tblW w:w="${usable}" w:type="dxa"/><w:tblBorders>` +
    ["top", "left", "bottom", "right", "insideH", "insideV"].map((e) => `<w:${e} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`).join("") +
    `</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${leftColW}"/><w:gridCol w:w="${rightColW}"/></w:tblGrid>` +
    headerRowXml +
    bodyRowXml +
    `</w:tbl>`;

  const sectPr = `<w:sectPr><w:pgSz w:w="${PAGE_W}" w:h="${PAGE_H}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>${outerTable}<w:p/>${sectPr}</w:body></w:document>`;

  const imageDefaults = mediaEntries.map((m) => `<Default Extension="${m.name.split(".").pop()}" ContentType="${m.contentType}"/>`).join("");
  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    imageDefaults +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1000" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relEntries.join("")}</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
    { name: "word/_rels/document.xml.rels", data: docxStringToBytes(docRelsXml) },
  ];
  for (const m of mediaEntries) entries.push({ name: m.name, data: m.data });

  return docxBuildZip(entries);
}

// Builds the block-based cvView generateStyledCvDocx above expects, directly
// from a flat tailored-CV JSON object (the same shape GENERATE_CV_DOCX/
// PARSE_CV produce — full_name, email, work_experience[], etc.) — an
// alternative to windows/latex-result.js's path, which builds the same kind
// of blocks by walking the compiled LaTeX template's rendered HTML. This
// lets the plain (non-LaTeX) "Generate CV" flow use the same navy-header/
// photo/sidebar look instead of a bare single-column layout.
function cvJsonToStyledCvView(cv, style) {
  cv = cv || {};
  style = style || {};

  const asHref = (value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`);

  const sidebarBlocks = [];
  for (const line of [cv.email, cv.phone, cv.location].filter(Boolean)) {
    sidebarBlocks.push({ type: "para", runs: [{ text: line }] });
  }
  for (const link of [cv.linkedin, cv.github, cv.portfolio].filter(Boolean)) {
    sidebarBlocks.push({ type: "para", runs: [{ text: link, href: asHref(link) }] });
  }
  if (Array.isArray(cv.skills) && cv.skills.length) {
    sidebarBlocks.push({ type: "heading", level: 3, text: "Skills" });
    sidebarBlocks.push({ type: "bullets", items: cv.skills.map((s) => [{ text: s }]) });
  }

  const mainBlocks = [];
  if (cv.summary) {
    mainBlocks.push({ type: "heading", level: 3, text: "Summary" });
    mainBlocks.push({ type: "para", runs: [{ text: cv.summary }] });
  }
  if (Array.isArray(cv.work_experience) && cv.work_experience.length) {
    mainBlocks.push({ type: "heading", level: 3, text: "Experience" });
    for (const job of cv.work_experience) {
      const jobHeading = [job.title, job.company].filter(Boolean).join(", ");
      const dates = [job.start, job.end].filter(Boolean).join(" – ");
      const runs = [{ text: jobHeading, bold: true }];
      if (dates) runs.push({ text: `   (${dates})` });
      mainBlocks.push({ type: "para", runs });

      const bullets = Array.isArray(job.bullets) && job.bullets.length ? job.bullets : job.description ? [job.description] : [];
      if (bullets.length) mainBlocks.push({ type: "bullets", items: bullets.map((b) => [{ text: b }]) });
    }
  }
  if (Array.isArray(cv.education) && cv.education.length) {
    mainBlocks.push({ type: "heading", level: 3, text: "Education" });
    for (const edu of cv.education) {
      const line = [edu.degree, edu.institution].filter(Boolean).join(", ");
      const dates = [edu.start, edu.end].filter(Boolean).join(" – ");
      const runs = [{ text: line, bold: true }];
      if (dates) runs.push({ text: `   (${dates})` });
      mainBlocks.push({ type: "para", runs });
    }
  }

  // The navy header's subtitle line, under the name — the applicant's most
  // recent role, same positioning line a typical two-column CV template has.
  const title = (Array.isArray(cv.work_experience) && cv.work_experience[0] && cv.work_experience[0].title) || "";

  return {
    fullName: cv.full_name || "",
    title,
    photoBase64: style.photoBase64,
    photoMime: style.photoMime,
    sidebarBlocks,
    mainBlocks,
  };
}

// ---- Plain paragraph doc (used for the cover letter export) ----

// text: the cover letter body, blank-line-separated paragraphs (AI output
// already comes this way). A single newline within a paragraph is treated
// as a soft wrap and joined with a space, not a new paragraph.
function generateCoverLetterDocx(text) {
  const blocks = (text || "").trim().split(/\n{2,}/);
  const paragraphs = blocks.map((block, i) =>
    docxParagraph(block.split("\n").join(" "), { spacingAfter: i === blocks.length - 1 ? 0 : 200 })
  );
  if (!paragraphs.length) paragraphs.push(docxParagraph(""));

  const sectPr = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs.join("")}${sectPr}</w:body></w:document>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
  ];

  return docxBuildZip(entries);
}

// ---- Rich paragraph doc (Generate-result window: styled cover letter / CV) ----
//
// paragraphs: the lib/rich-text.js model — Array<Array<{text, font, size,
// highlight, bold?}>>, font/highlight as key strings ("arial"/"none"/etc).
// Kept as small local lookup tables (not a shared import) so this file has
// no load-order dependency on lib/rich-text.js — must stay in sync with it.
const DOCX_RICH_FONT_NAMES = { arial: "Arial", times: "Times New Roman", courier: "Courier New" };
const DOCX_RICH_HIGHLIGHT_KEYWORDS = { none: null, yellow: "yellow", green: "green", cyan: "cyan", magenta: "magenta" };

// A4 in dxa (twentieths of a point) — Word's own standard A4 page size.
const DOCX_A4_WIDTH = 11906;
const DOCX_A4_HEIGHT = 16838;
const DOCX_A4_MARGIN = 1440; // 1 inch

function generateRichDocx(paragraphs, opts = {}) {
  const marginTop = opts.marginTop != null ? opts.marginTop : DOCX_A4_MARGIN;
  const paraList = (paragraphs || []).map((runs, i) => {
    const mappedRuns = (runs || []).map((r) => ({
      text: r.text,
      bold: !!r.bold,
      font: DOCX_RICH_FONT_NAMES[r.font] || DOCX_RICH_FONT_NAMES.arial,
      size: Math.round((r.size || 11) * 2), // pt -> half-points
      highlight: DOCX_RICH_HIGHLIGHT_KEYWORDS[r.highlight] || null,
    }));
    return docxParagraph(mappedRuns, { spacingAfter: i === paragraphs.length - 1 ? 0 : 200 });
  });
  if (!paraList.length) paraList.push(docxParagraph(""));

  const sectPr =
    `<w:sectPr><w:pgSz w:w="${DOCX_A4_WIDTH}" w:h="${DOCX_A4_HEIGHT}"/>` +
    `<w:pgMar w:top="${marginTop}" w:right="${DOCX_A4_MARGIN}" w:bottom="${DOCX_A4_MARGIN}" w:left="${DOCX_A4_MARGIN}"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paraList.join("")}${sectPr}</w:body></w:document>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
  ];

  return docxBuildZip(entries);
}

// ---- Simple bordered table doc (used for the "applied jobs" export) ----

function docxTableCell(text, widthDxa, opts = {}) {
  const tcPr = `<w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/></w:tcPr>`;
  const runs = opts.bold ? [{ text, bold: true }] : text;
  return `<w:tc>${tcPr}${docxParagraph(runs)}</w:tc>`;
}

function docxTableRow(cells) {
  return `<w:tr>${cells.join("")}</w:tr>`;
}

function docxTable(headers, rows, widths) {
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  const borderEdge = (tag) => `<w:${tag} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`;
  const borders =
    `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(borderEdge).join("")}</w:tblBorders>`;
  const tblPr = `<w:tblPr><w:tblW w:w="0" w:type="auto"/>${borders}</w:tblPr>`;
  const headerRow = docxTableRow(headers.map((h, i) => docxTableCell(h, widths[i], { bold: true })));
  const dataRows = rows.map((row) => docxTableRow(row.map((cell, i) => docxTableCell(cell, widths[i])))).join("");
  return `<w:tbl>${tblPr}<w:tblGrid>${grid}</w:tblGrid>${headerRow}${dataRows}</w:tbl>`;
}

// jobs: [{ title, company, location, requirements, link, results }]
// "2026-08-15" from a Date.now()-style epoch-ms timestamp — same format
// used by the Mac app's export, so files from either side stay consistent.
function docxFormatJobDate(addedAt) {
  if (!addedAt) return "";
  const d = new Date(addedAt);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function generateJobsDocx(jobs) {
  const headers = ["Job title", "Company", "Date", "Location", "Requirements", "Link", "Results"];
  // dxa (twentieths of a point); landscape letter minus 1" margins each side = 13680 dxa available.
  const widths = [1700, 1500, 1300, 1300, 4000, 2180, 1700];
  const rows = (jobs || []).map((j) => [
    j.title || "",
    j.company || "",
    docxFormatJobDate(j.addedAt),
    j.location || "",
    j.requirements || "",
    j.link || "",
    j.results || "",
  ]);

  const paragraphs = [
    docxParagraph([{ text: "Applied Jobs", bold: true, size: 32 }], { spacingAfter: 200 }),
    docxTable(headers, rows, widths),
    // OOXML requires a paragraph after a table that's the last block in the body.
    docxParagraph(""),
  ];

  const sectPr =
    `<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>` +
    `<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs.join("")}${sectPr}</w:body></w:document>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
  ];

  return docxBuildZip(entries);
}

// ---- Conferences / Journals trackers (same table-doc shape as Jobs) ----

// conferences: [{ name, deadline, location, status, link, notes }]
function generateConferencesDocx(conferences) {
  const headers = ["Name", "Deadline", "Location", "Status", "Link", "Notes"];
  // dxa (twentieths of a point); landscape letter minus 1" margins each side = 13680 dxa available.
  const widths = [2400, 1500, 2200, 1800, 2180, 3600];
  const rows = (conferences || []).map((c) => [
    c.name || "",
    c.deadline || "",
    c.location || "",
    c.status || "",
    c.link || "",
    c.notes || "",
  ]);

  const paragraphs = [
    docxParagraph([{ text: "Conferences", bold: true, size: 32 }], { spacingAfter: 200 }),
    docxTable(headers, rows, widths),
    // OOXML requires a paragraph after a table that's the last block in the body.
    docxParagraph(""),
  ];

  const sectPr =
    `<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>` +
    `<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs.join("")}${sectPr}</w:body></w:document>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
  ];

  return docxBuildZip(entries);
}

// journals: [{ name, fullName, link, status, notes, addedAt }]
function generateJournalsDocx(journals) {
  const headers = ["Name", "Full name", "Status", "Link", "Notes", "Date"];
  // dxa (twentieths of a point); landscape letter minus 1" margins each side = 13680 dxa available.
  const widths = [1800, 3200, 1600, 2180, 3400, 1500];
  const rows = (journals || []).map((j) => [
    j.name || "",
    j.fullName || "",
    j.status || "",
    j.link || "",
    j.notes || "",
    docxFormatJobDate(j.addedAt),
  ]);

  const paragraphs = [
    docxParagraph([{ text: "Journals", bold: true, size: 32 }], { spacingAfter: 200 }),
    docxTable(headers, rows, widths),
    // OOXML requires a paragraph after a table that's the last block in the body.
    docxParagraph(""),
  ];

  const sectPr =
    `<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>` +
    `<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs.join("")}${sectPr}</w:body></w:document>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "word/document.xml", data: docxStringToBytes(documentXml) },
  ];

  return docxBuildZip(entries);
}

if (typeof self !== "undefined") {
  self.generateStyledCvDocx = generateStyledCvDocx;
  self.cvJsonToStyledCvView = cvJsonToStyledCvView;
  self.generateJobsDocx = generateJobsDocx;
  self.generateCoverLetterDocx = generateCoverLetterDocx;
  self.docxFormatJobDate = docxFormatJobDate;
  self.generateConferencesDocx = generateConferencesDocx;
  self.generateJournalsDocx = generateJournalsDocx;
  self.generateRichDocx = generateRichDocx;
}
