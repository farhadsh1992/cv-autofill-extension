// Minimal, dependency-free .xlsx (OOXML/ZIP) writer — companion to
// lib/docx-writer.js, and built on the same zip primitives (docxBuildZip,
// docxStringToBytes, docxXmlEscape must already be loaded). Uses inline
// strings (t="inlineStr") so no xl/sharedStrings.xml part is needed.

function xlsxCell(ref, text, styleIndex) {
  const s = styleIndex ? ` s="${styleIndex}"` : "";
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${docxXmlEscape(text)}</t></is></c>`;
}

function xlsxColLetter(index) {
  // 0-based column index -> "A", "B", ... "Z", "AA", ...
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

// headers: string[]; rows: string[][] (same length as headers); widths:
// number[] (Excel character-width units, same length as headers).
function xlsxSheetXml(headers, rows, widths) {
  const lastCol = xlsxColLetter(headers.length - 1);
  const lastRow = rows.length + 1;

  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const headerRow = `<row r="1">${headers
    .map((h, i) => xlsxCell(`${xlsxColLetter(i)}1`, h, 1))
    .join("")}</row>`;

  const dataRows = rows
    .map((row, r) => {
      const rowNum = r + 2;
      const cells = row.map((val, c) => xlsxCell(`${xlsxColLetter(c)}${rowNum}`, val, 0)).join("");
      return `<row r="${rowNum}">${cells}</row>`;
    })
    .join("");

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` +
    `</sheetView></sheetViews>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${headerRow}${dataRows}</sheetData>` +
    (rows.length ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : "") +
    `</worksheet>`
  );
}

// jobs: [{ title, company, addedAt, location, requirements, link, results }]
function generateJobsXlsx(jobs) {
  const headers = ["Job title", "Company", "Date", "Location", "Requirements", "Link", "Results"];
  const widths = [32, 24, 14, 18, 50, 30, 30];
  const rows = (jobs || []).map((j) => [
    j.title || "",
    j.company || "",
    docxFormatJobDate(j.addedAt),
    j.location || "",
    j.requirements || "",
    j.link || "",
    j.results || "",
  ]);

  return xlsxBuildWorkbook("Jobs", headers, rows, widths);
}

// Builds a single-sheet .xlsx package (bytes) from a header row + data rows.
function xlsxBuildWorkbook(sheetTitle, headers, rows, widths) {
  const sheetXml = xlsxSheetXml(headers, rows, widths);

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${docxXmlEscape(sheetTitle)}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  // Style 0 = default body text. Style 1 = bold white header on dark-navy fill,
  // matching the extension's own accent color (#2D2D44, used elsewhere in the UI).
  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF2D2D44"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "xl/workbook.xml", data: docxStringToBytes(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", data: docxStringToBytes(workbookRelsXml) },
    { name: "xl/styles.xml", data: docxStringToBytes(stylesXml) },
    { name: "xl/worksheets/sheet1.xml", data: docxStringToBytes(sheetXml) },
  ];

  return docxBuildZip(entries);
}

// ---------------------------------------------------------------------------
// Gmail tracker sheet — same header/body shape as generateJobsXlsx, but with
// a colored Status column (fixed style table below) and a dropdown so the
// sheet stays editable after download. GMAIL_JOB_STATUS (lib/gmail-jobs-sync.js)
// must already be loaded.
// ---------------------------------------------------------------------------

// index into the fixed cellXfs table built in xlsxGmailStylesXml() below.
const XLSX_GMAIL_STYLE = { DEFAULT: 0, HEADER: 1, CENTER: 9, NOTES: 8 };

function xlsxGmailStatusStyleMap() {
  if (typeof GMAIL_JOB_STATUS === "undefined") return {};
  return {
    [GMAIL_JOB_STATUS.PENDING]: 2,
    [GMAIL_JOB_STATUS.APPLIED]: 3,
    [GMAIL_JOB_STATUS.INTERVIEW]: 4,
    [GMAIL_JOB_STATUS.RECRUITER]: 5,
    [GMAIL_JOB_STATUS.IN_PROCESS]: 6,
    [GMAIL_JOB_STATUS.OFFER]: 4,
    [GMAIL_JOB_STATUS.REJECTED]: 7,
  };
}

function xlsxGmailStylesXml() {
  // Fonts: 0 default, 1 bold white (header), 2-7 bold status colors, 8 italic grey (notes)
  const fonts =
    `<fonts count="9">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF495057"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF155724"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF0B5E20"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF856404"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF0C5460"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF721C24"/><name val="Calibri"/></font>` +
    `<font><i/><sz val="11"/><color rgb="FF555555"/><name val="Calibri"/></font>` +
    `</fonts>`;

  // Fills: 0 none, 1 gray125 (both required placeholders), 2 header navy, 3-7 status backgrounds
  const fills =
    `<fills count="8">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF2D2D44"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF8F9FA"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFD4EDDA"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFC3E6CB"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFFF3CD"/><bgColor indexed="64"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFD1ECF1"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>`;
  // note: F8D7DA (rejected) reuses the "rejected" text color's fill slot below via a 9th fill
  const fillsWithRejected = fills.replace(
    "</fills>",
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF8D7DA"/><bgColor indexed="64"/></patternFill></fill></fills>`
  ).replace('count="8"', 'count="9"');

  const centerAlign = `<alignment horizontal="center" vertical="center"/>`;
  const wrapAlign = `<alignment horizontal="left" vertical="center" wrapText="1"/>`;

  // cellXfs indices MUST match XLSX_GMAIL_STYLE / xlsxGmailStatusStyleMap() above:
  // 0 default, 1 header, 2 pending, 3 applied, 4 interview/offer, 5 recruiter,
  // 6 in-process, 7 rejected, 8 notes, 9 center-plain
  const cellXfs =
    `<cellXfs count="10">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` + // 0 default
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 1 header
    `<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 2 pending
    `<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 3 applied
    `<xf numFmtId="0" fontId="4" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 4 interview/offer
    `<xf numFmtId="0" fontId="5" fillId="6" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 5 recruiter
    `<xf numFmtId="0" fontId="6" fillId="7" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 6 in-process
    `<xf numFmtId="0" fontId="7" fillId="8" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${centerAlign}</xf>` + // 7 rejected
    `<xf numFmtId="0" fontId="8" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">${wrapAlign}</xf>` + // 8 notes
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${centerAlign}</xf>` + // 9 center-plain
    `</cellXfs>`;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    fonts +
    fillsWithRejected +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    cellXfs +
    `</styleSheet>`
  );
}

// rows: [{ source, title, company, location, dateApplied, status, notes }]
function generateGmailTrackerXlsx(rows) {
  const headers = ["Source", "Job Title", "Company", "Location", "Date Applied", "Status", "Notes"];
  const widths = [12, 36, 24, 22, 14, 22, 45];
  const statusStyleMap = xlsxGmailStatusStyleMap();
  const statusCol = 5; // 0-indexed "Status" column

  const lastCol = xlsxColLetter(headers.length - 1);
  const lastRow = rows.length + 1;

  const colsXml = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const headerRow = `<row r="1">${headers.map((h, i) => xlsxCell(`${xlsxColLetter(i)}1`, h, XLSX_GMAIL_STYLE.HEADER)).join("")}</row>`;

  const dataRows = (rows || [])
    .map((r, i) => {
      const rowNum = i + 2;
      const values = [r.source || "", r.title || "", r.company || "", r.location || "", r.dateApplied || "", r.status || "", r.notes || ""];
      const cells = values
        .map((val, c) => {
          let style = XLSX_GMAIL_STYLE.DEFAULT;
          if (c === 0 || c === 4) style = XLSX_GMAIL_STYLE.CENTER;
          if (c === statusCol) style = statusStyleMap[val] != null ? statusStyleMap[val] : XLSX_GMAIL_STYLE.CENTER;
          if (c === 6) style = XLSX_GMAIL_STYLE.NOTES;
          return xlsxCell(`${xlsxColLetter(c)}${rowNum}`, val, style);
        })
        .join("");
      return `<row r="${rowNum}">${cells}</row>`;
    })
    .join("");

  const statusOptions = Object.values(typeof GMAIL_JOB_STATUS !== "undefined" ? GMAIL_JOB_STATUS : {});
  const dataValidationXml = statusOptions.length
    ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showDropDown="0" sqref="${xlsxColLetter(statusCol)}2:${xlsxColLetter(
        statusCol
      )}${Math.max(lastRow, 2)}"><formula1>"${statusOptions.join(",")}"</formula1></dataValidation></dataValidations>`
    : "";

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${headerRow}${dataRows}</sheetData>` +
    (rows.length ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : "") +
    dataValidationXml +
    `</worksheet>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const packageRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="Job Applications" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const entries = [
    { name: "[Content_Types].xml", data: docxStringToBytes(contentTypesXml) },
    { name: "_rels/.rels", data: docxStringToBytes(packageRelsXml) },
    { name: "xl/workbook.xml", data: docxStringToBytes(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", data: docxStringToBytes(workbookRelsXml) },
    { name: "xl/styles.xml", data: docxStringToBytes(xlsxGmailStylesXml()) },
    { name: "xl/worksheets/sheet1.xml", data: docxStringToBytes(sheetXml) },
  ];

  return docxBuildZip(entries);
}

if (typeof self !== "undefined") {
  self.generateJobsXlsx = generateJobsXlsx;
  self.generateGmailTrackerXlsx = generateGmailTrackerXlsx;
}
