// Default (built-in) LaTeX templates for the "LaTeX CV" / "LaTeX cover
// letter" generation mode (Options -> AI/Appearance -- output format), and
// the tags each one exposes for substitution. A user can replace either
// template entirely from Options -> Templates (stored as latexCvTemplate /
// latexCoverLetterTemplate in chrome.storage.local, overriding these
// defaults the same way promptOverrides overrides shared/prompts.js).
//
// Tag convention: <<TAG_NAME>> (not {...}) -- curly braces are LaTeX's own
// grouping syntax, so {...} risks looking like nested LaTeX groups or
// colliding with real template content; << >> never appears in ordinary
// LaTeX source.
//
// Only the tags actually listed in LATEX_CV_TAGS / LATEX_COVER_LETTER_TAGS
// below are ever substituted -- everything else in a template (education,
// patents, publications, languages, styling) is left exactly as uploaded,
// since those are facts that shouldn't be silently rewritten by an AI call.

const DEFAULT_LATEX_CV_TEMPLATE = {
  tex: "\\documentclass[10pt,a4paper]{article}\n\n% ---------- Packages ----------\n\\usepackage[margin=0.39in]{geometry}\n\\usepackage[utf8]{inputenc}\n\\usepackage[T1]{fontenc}\n\\usepackage{mathptmx} % Times New Roman-equivalent text (and math) font\n\\usepackage{xcolor}\n\\usepackage{graphicx}\n\\usepackage{paracol}\n\\usepackage[skins,breakable]{tcolorbox}\n\\usepackage{enumitem}\n\\usepackage{hyperref}\n\\usepackage{fontawesome5}\n\\usepackage{ragged2e}\n\\usepackage{setspace}\n\\usepackage{tikz}\n\\usepackage{eso-pic}\n\\usepackage{changepage}\n\\usepackage{needspace}\n\n% ---------- Colors ----------\n\\definecolor{navy}{RGB}{44,58,74}\n\\definecolor{sidebargray}{RGB}{234,234,234}\n\\definecolor{bodytext}{RGB}{40,40,40}\n\n\\color{bodytext}\n\\pagestyle{empty}\n\n\\hypersetup{\n  colorlinks=true,\n  urlcolor=navy,\n  linkcolor=navy\n}\n\n% ---------- Spacing helpers ----------\n\\setlength{\\parindent}{0pt}\n\\setlength{\\parskip}{0pt}\n\n% ---------- Section heading helpers ----------\n\\newcommand{\\sidebarhead}[1]{%\n  \\vspace{4pt}\n  {\\fontsize{10.5}{12}\\selectfont\\bfseries\\color{navy}\\MakeUppercase{#1}}\\par\n  \\vspace{2pt}\n  {\\color{navy}\\hrule height 0.8pt}\n  \\vspace{5pt}\n}\n\n\\newcommand{\\mainhead}[1]{%\n  \\vspace{2pt}\n  {\\Large\\bfseries\\color{navy}\\MakeUppercase{#1}}\\par\n  \\vspace{2pt}\n  {\\color{navy}\\hrule height 1.1pt}\n  \\vspace{7pt}\n}\n\n\\newcommand{\\sidebaritem}[2]{%\n  {\\bfseries\\small #1}\\par\n  {\\small #2}\\par\n  \\vspace{6pt}\n}\n\n\\newcommand{\\eduentry}[4]{%\n  {\\bfseries\\small #1}\\par\n  {\\small #2}\\par\n  {\\small\\itshape #3}\\par\n  \\vspace{6pt}\n}\n\n\\newcommand{\\skillcat}[2]{%\n  {\\bfseries\\small #1}\\par\n  {\\small #2}\\par\n  \\vspace{5pt}\n}\n\n\\newcommand{\\jobheader}[4]{%\n  \\vspace{4pt}\n  {\\bfseries #1} \\hfill {\\itshape\\small #2}\\par\n  {\\bfseries #3} \\hfill {\\itshape\\small #4}\\par\n  \\vspace{2pt}\n}\n\n\\newlist{tightitemize}{itemize}{1}\n\\setlist[tightitemize]{leftmargin=12pt, topsep=2pt, itemsep=2pt, parsep=0pt, label=\\textbullet}\n\n\\begin{document}\n\n% ================= HEADER =================\n% Header sits inside the page's own 0.39in margin (not full-bleed) \u2014 matches\n% the reference Word/PDF design, whose header/sidebar are inset by a uniform\n% 0.39in on every side, not extended to the true page edge.\n\\noindent\n\\begin{tikzpicture}[x=1cm,y=1cm]\n\\useasboundingbox (0,0) rectangle (\\linewidth,4.65cm);\n\\fill[navy] (0,0) rectangle (\\linewidth,4.65cm);\n\\node[anchor=west, text=white, align=left] at (0.6,2.80) {\\fontsize{24}{27}\\selectfont\\bfseries <<FULL_NAME>>};\n\\node[anchor=west, text=white] at (0.6,2.19) {\\fontsize{11}{13}\\selectfont <<TITLE>>};\n\\end{tikzpicture}\n\n% Gap between the header and the sidebar box below \u2014 matches the reference\n% design, which does not let them touch directly.\n\\vspace{0.193in}\n\n% ================= TWO COLUMN BODY =================\n\\columnratio{0.266}\n\\setlength{\\columnsep}{14pt}\n\\begin{paracol}{2}\n\n\\begin{leftcolumn}\n\\begin{tcolorbox}[breakable,enhanced,colback=sidebargray,colframe=sidebargray,boxrule=0pt,arc=0pt,\n  left=10pt,right=8pt,top=10pt,bottom=10pt,before skip=0pt,after skip=0pt]\n\n\\sidebarhead{Contact}\n{\\footnotesize \\faPhone\\ \\ <<PHONE>>\\par}\n\\vspace{3pt}\n{\\footnotesize \\faEnvelope\\ \\ \\href{mailto:<<EMAIL>>}{<<EMAIL>>}\\par}\n\\vspace{3pt}\n{\\footnotesize \\faGlobe\\ \\ \\href{<<WEBSITE_URL>>}{<<WEBSITE_LABEL>>}\\par}\n\\vspace{3pt}\n{\\footnotesize \\faLinkedin\\ \\ \\href{<<LINKEDIN_URL>>}{<<LINKEDIN_LABEL>>}\\par}\n\\vspace{3pt}\n{\\footnotesize \\faGithub\\ \\ \\href{<<GITHUB_URL>>}{<<GITHUB_LABEL>>}\\par}\n\\vspace{8pt}\n\n\\sidebarhead{Education}\n<<EDUCATION>>\n\n\\sidebarhead{Skills}\n<<SKILLS>>\n\n\n\\sidebarhead{Core AI Skills}\n<<CORE_SKILLS>>\n\n\\end{tcolorbox}\n\\end{leftcolumn}\n\n\\switchcolumn\n\n\\begin{rightcolumn}\n\\begin{adjustwidth}{0pt}{8pt}\n\n\\vspace{8pt}\n{\\itshape\\justifying <<SUMMARY>>}\n\\vspace{4pt}\n{\\color{navy}\\hrule height 0.6pt}\n\n\\mainhead{Experience}\n\n<<EXPERIENCE>>\n\\end{adjustwidth}\n\\end{rightcolumn}\n\n\\end{paracol}\n\n\\end{document}",
  files: [],
};

const DEFAULT_LATEX_COVER_LETTER_TEMPLATE = {
  tex: "\\documentclass[11pt,a4paper]{article}\n\n\\usepackage[margin=2.4cm]{geometry}\n\\usepackage[utf8]{inputenc}\n\\usepackage[T1]{fontenc}\n\\usepackage{mathptmx} % Times New Roman-equivalent text (and math) font\n\\usepackage{xcolor}\n\\usepackage{hyperref}\n\\usepackage{ragged2e}\n\\usepackage{parskip}\n\n\\definecolor{navy}{RGB}{44,58,74}\n\n\\pagestyle{empty}\n\n\\hypersetup{colorlinks=true, urlcolor=navy, linkcolor=navy}\n\n\\begin{document}\n\n\\begin{flushleft}\n{\\Large\\bfseries\\color{navy} <<FULL_NAME>>}\\\\[3pt]\n{\\small <<PHONE>> \\textperiodcentered\\ \\href{mailto:<<EMAIL>>}{<<EMAIL>>} \\textperiodcentered\\ \\href{<<WEBSITE_URL>>}{<<WEBSITE_LABEL>>}}\n\\end{flushleft}\n\n\\vspace{6pt}\n{\\color{navy}\\hrule height 1pt}\n\\vspace{20pt}\n\n\\begin{flushleft}\n<<DATE>>\n\\end{flushleft}\n\n\\vspace{16pt}\n\n\\justifying\n<<BODY>>\n\n\\end{document}\n",
  files: [],
};

// Tags filled in directly from cvData (deterministic string substitution,
// no AI involved) -- see fillLatexContactTags in background.js.
const LATEX_CONTACT_TAGS = ["FULL_NAME", "PHONE", "EMAIL", "WEBSITE_URL", "WEBSITE_LABEL", "LINKEDIN_URL", "LINKEDIN_LABEL", "GITHUB_URL", "GITHUB_LABEL", "EDUCATION"];

// Tags filled in by the AI (latexCvFill prompt), tailored per job.
const LATEX_CV_AI_TAGS = ["TITLE", "SUMMARY", "SKILLS", "CORE_SKILLS", "EXPERIENCE"];

if (typeof self !== "undefined") {
  self.DEFAULT_LATEX_CV_TEMPLATE = DEFAULT_LATEX_CV_TEMPLATE;
  self.DEFAULT_LATEX_COVER_LETTER_TEMPLATE = DEFAULT_LATEX_COVER_LETTER_TEMPLATE;
  self.LATEX_CONTACT_TAGS = LATEX_CONTACT_TAGS;
  self.LATEX_CV_AI_TAGS = LATEX_CV_AI_TAGS;
}
