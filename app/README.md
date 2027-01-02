# Qualithread

A browser app to go from interviews to findings: **Question → Read → Findings → Write**. You can **start from a
question** or **bring a project** from ATLAS.ti, NVivo or MAXQDA in **REFI-QDA (.qdpx)**: it checks that nothing was
lost, **saves** it in the browser, and **exports it back** to the same standard. Everything runs on the computer:
nothing is uploaded to any server.

## Usage

```bash
nvm use          # Node 22 (.nvmrc)
npm install
npm run dev      # http://localhost:5173 → "Create project" or drag in a .qdpx
npm test         # importer and storage tests
npm run inspect -- path/to/project.qdpx   # import report in the console
```

In development there are buttons to open the test files in `test-fixtures/` and `../fixtures-externos/`.

Every push to `main` that changes `app/` is published at https://analisis-cualitativo-seven.vercel.app.

## Interface language

The interface is in English, with a switch to Spanish at the top (saved in this browser; it reloads the page).
Every text sits next to its translation: write `tr('Open', 'Abrir')` (from `src/i18n.ts`) wherever a person will see
it. For dates, numbers and sorting use `locale`; workers that show text are created with `{ name: lang }`.
What is already in a project (names, quotes, relations) is never translated. The name lives in `src/brand.ts`.

## What it does

- **The study** (`src/store/study.ts`, `src/ui/study/`): the question and its earlier versions, smaller questions, the
  findings with the phrases that support them or do not fit, and the chapter. Each one is a memo linked to its quotes,
  with the extra data as JSON at the end of its description (`qualithread:{…}`), so it survives a `.qdpx`. The text of a
  finding is the same in Findings and in Write, and it goes out as Word (`src/analysis/chapter.ts`).
- **Home**: "Projects", **"New project"** (named, empty) or **bring in a .qdpx**. Each project opens on its **cover
  page**: editable name and description, figures (a click leads to each section), next steps for a new project, the
  most used codes and, if it was imported, the import report (collapsible).
- **Interface**: own design with Geist typography (sans, and mono for figures), Lucide icons, white surfaces with thin
  borders and a single accent; **light mode, dark mode or the system's** (button in the bar; remembered in the
  browser). Networks are drawn with the theme's palette, but the exported image always comes out light.
- **Add PDFs, images, audio and video** (besides .docx/.odt/.txt/.md): they are stored on this computer and go out in
  the .qdpx. Text is extracted from the PDF (to read it, search it and code it in addition to the regions).
- **Synchronized transcripts**: an audio or video file can be given its transcript from subtitles (.srt, .vtt from Zoom
  or Teams, joining consecutive segments by the same person), text with the time at the start of each turn ("[00:01:23]
  R: …") or a Word file without times. The player stays fixed at the top, the segment being played is highlighted and
  kept in view, a click on the text jumps to that moment and whatever is selected is coded as a transcript quote with
  its minute (interpolated between the sync points). It can be renamed and removed.
- **Transcribe on this computer** (audio or video without a transcript): Whisper runs inside the browser with
  `@huggingface/transformers` (Apache-2.0) in a worker (`src/ai/`), on the graphics card (WebGPU) if there is one or on
  the processor. **The audio does not leave the computer**; the first time, the public model is downloaded from Hugging
  Face and stays in the browser cache. Three quality levels (base, small, large-v3-turbo; the last one only with WebGPU
  and fp16), language (that of the interface by default), download and transcription progress with time remaining, preview and
  cancel. The audio is cut at silences (parts of up to 28 s, `analysis/speech.ts`) and sentences are joined into
  paragraphs where a change of turn is likely (pauses, questions); typical hallucinations are discarded. It is kept as
  a synchronized transcript and in the history ("Transcribe with AI on this computer (model)…"). Measured: a 26 s audio
  file with the base model on WebGPU takes ~6 s after downloading the model (209 MB, ~1 min).
- **Correct the text of a document or a transcript** ("Correct"): each paragraph in an editable box (in transcripts,
  with its minute; click the minute to listen to it), showing how many quotes it has. On saving, the quotes keep
  marking the same words and the times do not move: the text is compared word by word (`qdpx/textEdit.ts`,
  `store/correct.ts`) and each position is moved to its new place; a quote whose text was deleted entirely is removed
  (with a warning first). If the document came from a Word file, that original is no longer exported (it no longer
  matches; undo brings it back). A single undo step; ⌘Enter saves, Esc cancels.
- **Suggest codes with AI on this computer** (off until it is turned on, in the selection bar): it compares the
  fragment by meaning with the quotes already coded (model `Xenova/multilingual-e5-small`, MIT, 118 MB downloaded once;
  it runs in a worker with WASM, **the text does not leave the computer**) and the 12 most similar ones vote for their
  codes (`analysis/suggest.ts`). Each suggestion shows the quote that justifies it; choosing one is recorded in the
  history as "… (suggested by the AI on this computer)". The vectors are stored in the browser (IndexedDB) so they are
  not recalculated. **Measured** with `node scripts/eval-suggest.ts <project.qdpx>` (leaving out each coded quote and
  checking whether any of its codes is suggested): on a real ATLAS.ti project (161 quotes, 32 codes) the first
  suggestion is right 35% of the time and one of the first three 60%, against 12% and 27% for always suggesting the
  most used codes. On a project with random codes it does not beat that baseline (it does not invent signal). It needs
  at least 8 coded quotes.
- **Search by meaning** ("Analysis" → "By meaning", or ⌘K): it ranks the paragraphs or sentences of the interviews by
  how similar they are to a phrase ("I can't get everything done during working hours") or to the quotes of a code,
  even if they use other words; you tick the useful ones and code them all at once (one undo step, noted in the history
  as "by meaning, AI on this computer"). Same local model as the suggestions; it can skip the interviewer's questions
  ("P:", "E:"…). **Measured** with `node scripts/eval-meaning.ts`: on the real ATLAS.ti project, when one quote of a
  code is hidden and the search uses the others, its paragraph lands in the top 20 14% of the time (at random: 3%); by
  sentence, 7% (at random: 1%). It is an aid for reviewing, not for coding blindly.
- **Quote a segment of audio or video** (no transcript needed): below the player there is a timeline with the segment
  quotes as bars in the color of their code (in lanes if they cross), the transcript quotes faint underneath and the
  playhead. A segment is marked by **dragging on the timeline** or with **"Mark start" / "Mark end"** (keys **I** and
  **O**) at the time being played; the pending segment is shown with its times and is coded with the same code bar as
  text (recent code, create, in vivo or free quote). The quote is named after what is said in that segment if there is
  a transcript, or "Segment 1:05 – 1:12". Clicking a bar selects the quote and plays it from its start; the selected
  bar is adjusted by pulling its edges, dragging it whole or with "Start here" / "End here" (current time), with undo
  and history ("Adjust segment…", "Move segment…"). If the quote had the automatic name, it is renamed with the new
  segment. Esc discards the pending segment. **With the keyboard**: the selected bar takes the focus; **← →** move it
  by 100 ms (**Shift**: by 1 s), **[** and **]** choose the start or the end for the arrows (repeating or **Esc** goes
  back to the whole segment; a click on a handle also chooses it), **Option/Alt + ← →** move the end and **Enter**
  plays it. A burst of key presses is a single undo step (saved after a 0.4 s pause, on leaving the bar or with another
  key), with the same history labels as with the mouse; Esc in the middle of a burst discards it. The **new segment**
  (I/O) also takes the focus and is adjusted the same way before coding it; **Enter** opens the code bar. **Play only
  the quote**: when selected (click on its bar, in the list or in the transcript) it plays from its start and stops by
  itself at its end, with the notice "Stops at the end of the quote" and **"Keep playing"**. Pausing or jumping to
  another time cancels it, so pressing play again keeps going; if it is adjusted while playing, it stops at the new
  end. The timeline calculations (pixels ↔ ms, minimum length of 0.5 s, lanes, axis ticks, keyboard steps) are pure and
  tested (`ui/document/avTimeline.ts`, `keyboard.test.ts`). They travel in the .qdpx as AudioSelection /
  VideoSelection.
- **Pseudonymize** ("Export" → "Pseudonymized copy"): it replaces names of people, schools or places with pseudonyms in
  the text of interviews and transcripts (quotes and times are repositioned), in the names of documents and quotes, and
  in comments, memos and definitions. It proposes likely names (capitalized words in the middle of a sentence or in
  headings, skipping the article or preposition in "la Paula", "con Pedro"; not those also used in lowercase) and you
  add the missing ones; ignoring accents and case, whole words only, the longest name first. **"Download pseudonymized
  copy"** does not touch the project: it builds the .qdpx separately, verifies it and leaves out the originals that
  cannot be cleaned (Word, and the audio or PDF of the documents that changed). **"Apply to this project"** does it
  here, in one undo step (the original Word file is no longer exported). `analysis/pseudo.ts`, `store/pseudo.ts`.
- **Links between quotes** ("link" on the active quote): this quote *contradicts / supports / explains / expands…*
  another quote from any document (search by text, document or code; the relation is chosen or typed). They are visible
  from both quotes, lead to the other one with a click, can be changed, reversed and removed with undo, and travel in
  the .qdpx as REFI-QDA Links (the ones ATLAS.ti brings as hyperlinks look the same). When a quote or a document is
  deleted, its links go with it (before, they were left pointing at nothing).
- **Code margin** (text documents, "Margin" button; on by default and remembered): each quote is a bar next to its
  text, in lanes if they overlap, with its codes beside it (one per line; the labels shift so they do not cover each
  other). Hovering highlights the text; a click opens the quote in a floating card to edit it. With the margin off, the
  list of quotes comes back. The layout is a pure function with tests (`margin.ts`).
- **"Who is coding?"** (button with your initials in the top bar, next to undo): you choose a person from the project
  (the ones the .qdpx brings) or type a new name, which is added to the project with undo and recorded in the history
  ("Add coder …"). From then on, new quotes, codings, memos and documents are in their name and go out that way in the
  .qdpx (`creatingUser` and `<Users>`). Who I am is a choice made **in this browser**, per project (`localStorage`),
  not part of the project: each coder chooses their name in their own copy. When the project has more than one person,
  the quote says "by Ana" (or "by Ana and Beto"); quote search can filter by author; in intercoder agreement you come
  first by default, and when bringing in someone else's work, your own work without an author is put in your name (this
  can be changed).
  - **Rename** a person (pencil on hover): their work follows their name, because it is linked by id and not by name;
    it does not allow using someone else's name. With undo and history ("Rename coder Ana to Ana María"). If you later
    bring in a copy with the old name, the same person is recognized (by GUID) and not duplicated.
  - **Remove** a person (bin icon): if they did nothing, they are removed right away (with undo). If they did
    something, it says what ("They made 3 quotes and 5 codings") and you choose **"Pass their work to…"** another
    person or **"Leave without an author"**, and confirm. It changes the author of their quotes, codings, memos and
    documents; if passing it on leaves a quote with the same code twice in the name of the same person, only one is
    kept. A single undo leaves each author as they were. "Leave without an author" is not offered if they coded someone
    else's quotes (a coding without an author belongs to whoever created the quote: it would pass to their name). If
    they were the one coding in this browser, coding continues without a name (and undo makes them the coder again). If
    a .qdpx where they still appear is brought in later, they come back with whatever that file attributes to them.
- **Analysis** (its own tab, everything comes from pure functions with tests in `src/analysis/`):
  - **"Auto-code"**: search for one or several terms (separated by commas, ignoring accents and case, whole word or
    part of one) in the full text of the documents, choose whether to code **the word, its sentence or its paragraph**,
    review each fragment with the match marked, untick the ones that are no use and code them all with an existing code
    or a new one. A single undo step; it does not duplicate quotes that already exist (it adds the code to them) and
    marks the ones that already have it. With 70 interviews: 4,400 sentences in under half a second.
  - **"Words"**: word frequency across all documents, a group, one document or only the quotes of a code, without stop
    words or filler words (English and Spanish). Cloud (size by frequency) and table with how many documents each word
    appears in; hide words, download to Excel and **click a word to auto-code it**.
  - **"Find quotes"**: combinable filters by code (any or all, with or without subcodes), quotes without a code,
    document, document group, value of a variable, author (who created or coded the quote) and text (ignoring accents).
    **"Without"**: exclude quotes that have certain codes. **Relation to another code**: quotes that overlap with, are
    inside, contain, are near (N characters; seconds in audio and video), or appear before or after a quote with
    another code in the same document (in PDF: same or adjacent page; see `relates` in `query.ts`). Each quote is shown
    with its context and opens the document. The filtered results can be downloaded to Word or Excel.
  - **"Codes × documents"**: table of quotes by code and document, by document group or by value of a variable (e.g.
    Area: Rural / Urban); count or % of the column; categories can add up their subcodes without counting a quote
    twice. **Clicking a cell shows exactly the quotes it counts.**
  - **"Co-occurrence"**: which codes appear together, in the same quote or in overlapping quotes (text, PDF page, image
    region, audio segment). Count or c coefficient; limit to a document group; clicking a cell shows the quotes.
  - **"Intercoder agreement"** (e.g. PhD student and supervisor code the same interviews, each on their own computer):
    - **"Bring in another coder's work"** from their `.qdpx` (from this app, ATLAS.ti or NVivo): before touching
      anything it shows a summary (documents and codes that were already there or are new, new quotes and codings per
      person, memos, differences) and asks for confirmation. It matches documents by GUID and, failing that, by
      identical text; codes by GUID and, failing that, by full path ("Category › Code"); whatever does not match is
      added. The other person's quotes and codings arrive with their author and are not duplicated (same GUID, or same
      code and author on the same quote). If their file or yours has no author, it asks for a name for each one. In
      conflicts (same GUID with another name, definition or text) this project wins and it is reported. A single undo
      step; it is recorded in the history (`store/merge.ts`).
    - **Measure**: choose the two coders, the documents (by default only the ones both coded) and the codes. Per code
      and overall: % agreement, overlap, **Cohen's κ** and **binary Krippendorff's α** with the **character as the
      unit** (unified segmentation: each character is either coded or not by each person), with Krippendorff's
      interpretation (≥ 0.800 reliable; 0.667–0.800 tentative). Exact formulas in `src/analysis/agreement.ts` and under
      "How is it calculated?" on screen. **Clicking a code** shows the fragments that one coded and the other did not
      (and which other code the other person used), to discuss them; each one opens its quote. Download to Excel
      (table, disagreements and method).
  - **"Reports"**: codebook (Word and Excel), quotes by code (Word), all quotes with the document variables (Excel),
    full analysis in several sheets (Excel) and memos (Word). The .docx and .xlsx files are written by hand in OOXML
    (`src/analysis/office.ts`), with no new dependencies; they were checked with `textutil` and `openpyxl`.
    **Authors**: if more than one person codes in the project, in Word each quote says who made it and who else coded
    it ("by Ana, also coded by Beto"; in quotes by code, who coded it with that code) and each memo says who wrote it;
    with a single person the Word file stays clean. In Excel, the quote sheets have the columns "Quote author" and
    "Coded by" whenever there is someone named in the project.
- **Document groups and variables**: on each document's card you add it to groups (or create one) and fill in its
  variables (text, number, yes/no, date). **"Groups"** tab to create, rename, describe and change members (documents
  and codes). All with undo, and exported in the .qdpx.
- **Merge codes** ("Merge into…" on a code): its quotes move to the other one without duplicates, along with subcodes,
  memos, groups, links and definition. A single undo step.
- **Networks** (their own tab): a canvas to arrange codes, memos, documents and quotes and draw how they relate.
  Dragging from a node's ● point to another one opens the list of relations ("causes", "is part of"…, or any other; the
  ones already in a project show as they were saved). **An arrow between two codes is the relation between them**: it
  appears on the card of both codes, is drawn by itself in the other networks where both are present and travels in the
  .qdpx (Links and Graphs from the standard, validated against the XSD). "See in a network" from a code builds a
  network with its relations, its category and its subcodes. Automatic layout, zoom, fit to view, and **export as an
  image** (PNG for Word, SVG for printing). Deleting or merging a code updates all the networks in the same undo step.
- **History (analysis log)**, under "Analysis": every change with date and time, including undone ones, with labels
  that say what happened ("Rename code A to B", "Edit the definition of A", "Merge A into B (3 quotes moved)", "Code
  “…” with X", "Relate A causes B"). It is filtered by type (codebook, coding, networks…) or text and downloads to Word
  or Excel as a methodology appendix.
- **Search everything with ⌘K** (or `/`): documents, codes, memos, groups, quote text and actions (new code, new memo,
  table, reports…), with the keyboard.
- **"Coming from ATLAS.ti"**: in ⌘K you can type the ATLAS.ti name, in English or Spanish ("Query Tool", "Code-Document
  Table", "Co-Occurrence", "Smart Codes"…), ignoring accents and case, and it leads to the equivalent here with the
  ATLAS.ti name beside it ("Find quotes · in ATLAS.ti: Query Tool"); it also opens the "Export" and "Who is coding?"
  menus. If something does not exist it says so ("not available here yet") and leads to its row on the **"Coming from
  ATLAS.ti"** page (link on the cover page, or "help" in ⌘K): a table of ATLAS.ti → where it is here and what changes,
  with "Go". A single table (`ui/equivalences.ts`) feeds both; the tests check that each destination exists in the
  navigation and that each button named is in the interface.
- **Automatic backups**: when a project is opened (if the last backup is more than 30 minutes old), every 10 minutes
  while there are changes and when it is closed. They are stored in the site's private storage (the last 12) and
  restored from the cover page; before restoring, a copy of the current state is saved.
- **Reminder to keep a copy on the computer**: the automatic backups live in the browser, together with the project. If
  there is work that is not in any downloaded .qdpx (the first time, after one hour; later, when that work is 3 days
  old), a strip below the top bar says so ("Your work since December 14 is saved only in this browser") with **"Save
  copy"** (the same verified .qdpx as in "Export") and **"Tomorrow"** (postpones it one day). "Export" → "Whole
  project" also counts. It is tracked per project in this browser; rules with tests in `store/diskCopy.ts`.
- **Installable in Chrome** (own manifest and icons): it becomes an app with its own window and in the Dock, and that
  way Chrome commits to not deleting its data. The cover page explains how to install it if it is not installed yet.
- **First steps** on the home page (if there are no projects): 1) install the app ("Install" button when Chrome offers
  it; in Safari/Firefox it asks you to open the link in Chrome), 2) export from ATLAS.ti with the exact menu path from
  the ATLAS.ti 26 manual (Mac: Project › Export › REFI-QDA Project (QDPX); Windows: File › Export › QDPX Project
  Bundle; it chooses according to the computer) and 3) import. When there are projects, a short install notice and the
  same steps, collapsed, remain.
- **"Report a problem"** (life-ring button in the project bar, home page footer, ⌘K and the error screen): it builds a
  text to copy (or download as .txt) and send by WhatsApp or email to whoever helps with the app. **Nothing is sent by
  itself.** It includes version (commit and build date), browser and system, screen, language, whether it is installed,
  storage (persistent, usage/quota, OPFS), WebGPU, the current tab, project figures (only numbers), the person's note
  and the last 30 errors (uncaught, promises, `console.error`, rendering failures and error notices that were already
  shown), stored in localStorage. **No project content**: messages are cleaned when they are logged and again when the
  report is built (quoted text, files, paths, proper nouns, sentences, every name in the open project and 3-word pieces
  of its text) and from the stack only lines from our own code remain (`assets/index-…js:line:column`). If rendering
  fails, a friendly screen with "Reload" (it waits for whatever was being saved) that deletes nothing. Pure logic with
  tests in `src/diagnostics/` (one test requires every error message written in the code to survive the cleaning).
- **Reads** `.qdpx` (ZIP), loose `.qde` / `.xml` files and `.qdc` codebooks.
- **Imports** users, codes (with hierarchy and colors), text documents, PDF, image, audio and video, quotes of all
  those types, codings (also on the whole document), transcripts with sync points, memos and what they are linked to,
  groups, links, variables, cases and networks.
- **Verifies each quote**: it compares the anchored text with the quote's name (ATLAS.ti stores the text there). In the
  real ATLAS.ti 26 export tested, **161 of 161** match exactly.
- **Adapts to each program** without fixed rules per vendor: for each document it tries the possible interpretations of
  the positions (`\r\n` as 1 or 2 characters, code points or UTF-16, exclusive or inclusive end) and chooses the one
  that makes the most quotes match. If the quotes have no text (NVivo), it uses the fact that they start and end at
  word boundaries.
- **Tolerates the documented quirks**: `.qde` with
  another name, `Sources/` capitalized, GUIDs with braces or in uppercase, BOM, media outside the ZIP, empty audio
  name, hierarchies flattened with `::`, `attribute::value` groups.
- **Import report**: counts to check against ATLAS.ti, quote verification, warnings and what the standard does not
  carry over from the source program.
- **PDF with its regions drawn** (pdf.js): pages are drawn as they come close to view, and on top go the region quotes
  in the color of their code. Clicking a region opens its quote; choosing a quote in the list leads to its region.
  Zoom, page indicator and rotated pages. The coordinates follow REFI-QDA (PDF points from the bottom left of the
  MediaBox).
- **Explorer**: documents with highlighted quotes, quotes panel with their codes and memos, codes with all their quotes
  in context, memos and groups.
- **Saves each project** on import: one SQLite database per project (SQLite in WebAssembly, in a worker, on the site's
  private storage, or OPFS) plus a copy of the original `.qdpx`, from which PDF, audio, video and images are read. The
  home screen lists **"Projects"** (open, and delete with confirmation).
- **Coding on top**:
  - Selecting text opens a bar with **"Code…"** (a keyboard-driven search box that also creates codes), the last codes
    used, **"In vivo"** (creates a code with the text) and **"Free quote"**. The edges are adjusted so as not to
    include spaces.
  - **New regions in PDFs and images**: dragging a rectangle over the page or image opens the same bar. In a PDF with
    text, the quote is named after the text it covers and **"In vivo"** uses that text; without text, it is called
    "Region N". It is stored as in REFI-QDA (PDF: whole points from the bottom left; image: pixels of the original
    image), also on rotated pages. A short click on a region opens it, it does not draw.
  - **Move and adjust regions**: the active region shows handles on corners and edges; dragging the body moves it
    (without changing its size) and dragging a handle makes it larger or smaller. In a PDF, if the quote was named
    after the text it covered, it takes the name of the new text; if it was renamed by hand, it keeps its name. **With
    the keyboard**: the selected region takes the focus (visible ring, name for the screen reader); the **arrow keys**
    move it by one PDF point or one image pixel (or whatever one screen pixel measures, if that is more), **Shift** by
    10, and **Option/Alt + arrow keys** change its size from the bottom right corner. It never leaves the page or the
    image. A burst of key presses is a single undo step ("Move region…" / "Adjust region…": saved after a 0.4 s pause,
    on leaving the region or with another key, such as ⌘Z) and Esc in the middle of a burst discards it
    (`ui/document/keyBurst.ts`). **N** creates a new region in the center of what is visible; it is adjusted the same
    way, **Enter** opens the same code bar (with the focus) and **Esc** discards it.
  - On the active quote: remove codes (×), **"+ code"**, comment, **"+ memo"** and delete the quote (with
    confirmation). Identical NVivo quotes are edited as one.
  - Codes: create, create subcodes, rename, color, definition, move inside another one, delete (the quotes stay; the
    subcodes move up one level).
  - Memos: create, write (saved automatically one second after you stop typing) and delete.
- **Add new interviews** (**"+ Document"** button, or directly if the project has no documents):
  - Drag or choose several `.docx`, `.odt`, `.txt` or `.md` files at once: the text is extracted (paragraphs, tabs,
    line breaks and tables; without deletions from tracked changes). `.txt` files are read in UTF-8, UTF-16 or
    Windows-1252 (the ones from old Word versions), detected automatically.
  - Or **paste the text** of the transcript with a name.
  - The original `.docx` / `.odt` is stored with the project and goes out in the export as rich text (`richTextPath`),
    in addition to the plain text.
  - Formats that cannot be read yet (`.doc`, `.rtf`, `.pdf`, audio, video) are rejected with a message that says what
    to do (for example, save it as `.docx`).
  - Rename and **delete documents** (with confirmation; their quotes go, the codes and memos stay). Adding several
    files is a single undo step, and undoing a deletion returns the document to its place with its quotes.
- **Undo and redo** everything (⌘Z / ⇧⌘Z, or the buttons at the top), with the name of the action. Each change is saved
  instantly and recorded in an event log (`event_log`).
- **"Export"** (button at the top right; it also leads to the Word or Excel reports):
  - **"Whole project (.qdpx)"**: valid against the official REFI-QDA XSD. Texts in `sources/<guid>.txt` (UTF-8, line
    breaks `\n`), positions in code points with exclusive end, original PDF/audio/video/images and `.docx` copied from
    the imported file, memos with their text and links, groups, links, variables, cases and networks. Quotes without a
    name (NVivo) go out with their text as the name, so any program can verify them. Verification also compares the
    coordinates of each PDF or image region and of each audio or video segment.
  - **It is verified before downloading**: the app reads the generated file again and compares the counts and the text
    of each quote. If something does not match, it does not download it and says what.
  - **Codebook (.qdc)**: codes with hierarchy, colors, definitions and code groups.

## Structure

```
src/i18n.ts      ← interface language: tr('English', 'Español'), lang, locale; src/brand.ts ← the product's name
src/qdpx/        ← REFI-QDA format, no interface (will be reused in the desktop app)
  model.ts       ← internal model (ids = normalized GUIDs from the file) and newProject()
  text.ts        ← interpretation of positions and quote verification
  import.ts      ← reading the ZIP/XML and building the model + report
  documents.ts   ← text from .docx / .odt / .txt for new documents
  export.ts      ← writing .qdpx / .qdc in the XSD's order, and verification by rereading
src/store/       ← storage and editing
  schema.ts      ← SQLite tables (one database per project)
  rows.ts        ← model ↔ rows (upsert with ON CONFLICT, never INSERT OR REPLACE: it would delete in cascade)
  persist.ts     ← save a whole project and load it again
  ops.ts         ← "put/remove" operations: apply them in memory and translate them to SQL
  commands.ts    ← what the user does (code, merge, group, variables…) as operations + their inverse
  network.ts     ← network commands (nodes, arrows = relations between codes, automatic layout)
  merge.ts       ← bring in another coder's work (.qdpx): matching, prior summary and one command with its inverse
  history.ts     ← read the log (event_log table, written with each change)
  session.ts     ← React hook: applies commands, undo stack, saving in order
  sqlite.worker.ts + browser.ts ← SQLite (opfs-sahpool) in a worker; projects, files and backups
  testkit.ts     ← Node's SQLite and helpers for the tests (store.test.ts, project-ops.test.ts, coder.test.ts)
src/diagnostics/ ← "Report a problem": clean messages and stacks (scrub.ts), error log (errorLog.ts),
                   report text (report.ts), with tests; capture in the browser and computer details (capture.ts)
src/analysis/    ← analysis without an interface, with tests
  query.ts       ← quote filter, code × document/group/variable table, co-occurrence, codebook
  autocode.ts    ← search for terms in the documents and build the fragments (word, sentence, paragraph)
  words.ts       ← word frequency; English and Spanish stop words
  history.ts     ← classify and filter the log, and its report
  reports.ts     ← content of each report (same numbers as the screen)
  agreement.ts   ← intercoder agreement: 2×2 table per character, %, κ, binary α, disagreements, Excel
  office.ts      ← minimal writer for .docx, .xlsx and CSV
src/ui/          ← React interface
  Home.tsx, Explorer.tsx (bar, tabs, side list), Overview.tsx (cover page), Backups.tsx,
  CommandPalette.tsx (⌘K), ExportMenu.tsx, Report.tsx (import report), nav.ts, edit.tsx, helpers.ts,
  chrome.tsx (logo, theme button), theme.ts (light / dark / system), CoderMenu.tsx + coder.ts ("Who is
coding?": the current user, remembered in the browser per project)
  document/      ← document: highlighted text, selection bar, quote cards, details card (groups and
                   variables), add interviews, PDF and image viewer with regions (pdf.js loads when a PDF is opened)
  codes/ memos/ groups/ ← views for each type
  networks/      ← network canvas (NetworkView), panel for the selected item, geometry (with tests) and image export
  analysis/      ← search quotes, auto-code, words, codes × documents, co-occurrence, intercoder
                   agreement (with "Bring in another coder's work"), reports, history
src/index.css    ← all the styling; at the top, the color tokens for the light and dark themes
scripts/inspect.ts
scripts/benchmark.ts ← measures the heavy operations with a synthetic project of 70 interviews (synthetic.ts)
scripts/make-regions-fixture.ts ← generates test-fixtures/regiones.qdpx
test-fixtures/   ← our own examples, validated against the official XSD (regiones.qdpx: a 3-page PDF, one page
                   rotated and one with a shifted MediaBox, with 8 regions over known words and figures, and a
                   PNG image with one region)
```

## Performance with a large project

`node scripts/benchmark.ts` builds a synthetic project the size of a large thesis (70 one-hour interviews, 633 thousand
words, 275 codes, 7,000 quotes, 9,600 codings) and measures (MacBook, Node 22, 20 Dec 2026):

| Operation | Time |
|---|---|
| Save everything on import / open the project | 93 ms / 43 ms |
| Code a quote (screen + saving) | 4 ms |
| Merge two codes | 4 ms |
| Search the 7,000 quotes by text | 12 ms |
| Table of 275 codes × 70 documents | 48 ms |
| Co-occurrence 30 × 30 | 71 ms |
| Codebook | 3 ms |
| Export / import the .qdpx (1.9 MB) | 445 ms / 317 ms |

In Chrome, with that same project: importing it and seeing it open, 0.5 s; switching documents (100 highlighted quotes)
42 ms; opening a code with 251 quotes in context 32 ms; the 275 × 70 table, 170 ms. With `--qdpx` the script leaves the
file in `fixtures-externos/` to open it with the test buttons.

## Real test files

`../fixtures-externos/` (at the root of this repo, git-ignored) has real exports downloaded from public GitHub
repositories, used only as test data:

| File | Source | What it tests |
|---|---|---|
| `atlas26-mac-imbustai.qdpx` | ATLAS.ti 26.0.1, macOS ([Imbustai/imbustai-app](https://github.com/Imbustai/imbustai-app), `atlasti-generator-samples/imbustai-sample2.qdpx`) | 13 documents, 161 quotes, 33 codes with hierarchy; `.qde` with another name; an emoji in the text |
| `nvivo12-win-oltas.qdpx` | NVivo 12.6, Windows ([DEpt-metagenom/kvalitativSzovegelemzes](https://github.com/DEpt-metagenom/kvalitativSzovegelemzes), `social/oltas_teszt.qdpx`) | 2 documents, 2,759 quotes, 152 codes; `Sources/` capitalized, BOM, `\r\n` counted as 2, UTF-16 positions, quotes without a name, one quote per code |

The tests that use them are skipped if the folder does not exist. The ones that validate against the official XSD need
`xmllint` or Python with `lxml`.

## Known limits

- **One tab at a time**: the chosen storage (opfs-sahpool) is not shared between tabs. The second tab shows a warning
  and does not allow importing.
- The data (and the automatic backups) live in the browser profile. The browser may delete them if space runs out: it
  is asked not to (`navigator.storage.persist()`), but on `localhost` Chrome does not grant it (it does when installed
  as an app). **Export to .qdpx from time to time** to have a copy outside the browser; the app reminds you.
- The tested export is the one we read back ourselves (and it validates against the XSD). It still has to be opened in
  the real ATLAS.ti.
- Coding works on text, transcripts, PDF and image regions, and audio or video segments. Moving and adjusting regions
  and segments is done with the mouse or the keyboard (with the selected region or bar in focus); with the keyboard,
  new regions are created with N in the center of what is visible and segments with I and O. The name of a segment
  taken from the transcript is approximate within each paragraph (it is interpolated between its timestamps). Playing
  only the quote stops at the end with a precision of one screen frame (about 20 ms).
- The text under a PDF region is estimated: pdf.js gives the text in runs, and the position of each letter comes from
  its typical width. A word cut at the edge is included if at least half of it is inside.
- PDF regions: there are no real ATLAS.ti exports with PDFs to test; the specification and its example are followed
  (ATLAS.ti 8.4). If a PDF has a CropBox different from the MediaBox, the region could be shifted.
- Only the text is taken from the `.docx`: bold, headings and images are not shown in the app (the original file is
  kept and exported).
- The undo stack lasts as long as the session (it is lost when the project is closed); the backups cover the rest.
- Co-occurrence: a quote with two codes counts once; two different overlapping quotes count as one pair. It may differ
  in details from how ATLAS.ti counts (still to be checked against a real project).
- The existing AI runs on the computer itself (transcribing, suggesting codes); there are no summaries or chat with a
  large model, and no real-time teamwork. Teamwork is done by exchanging `.qdpx` files ("Intercoder agreement" → "Bring
  in another coder's work").
- Intercoder agreement: only text and transcripts (quotes in PDFs, images, audio and video are not included, and it
  says how many were left out); two coders at a time; no cu-α / Cu-α per domain (they require mutually exclusive code
  groups). The α is the binary one per character (each character is a unit), not Krippendorff's uα for unitizing.
  Whatever was coded before choosing "Who is coding?" has no author (it gets a name when bringing in someone else's
  work). A coding cannot be left without an author inside another person's quote (the standard attributes it to whoever
  created the quote). When merging, the other person's networks and cases are not brought in.
- In networks, an arrow between a memo (or document or quote) and another object belongs only to the drawing: the
  standard has no links of that kind outside networks.

## To do

- More optional and traceable AI (summarizing quotes), off by default. Suggesting codes and searching by meaning are
  already there.
- Package it as a desktop app (Tauri) so it does not depend on browser storage.
- Test with more **real QDPX files**, especially with PDFs, audio and networks.
- **Open a .qdpx exported by us in ATLAS.ti** (and in QualCoder / MAXQDA if there is access).
- Read `.doc`, `.rtf` and PDF as new documents; add audio and video with their transcript.
- Select text inside the PDF (as in a reader) instead of drawing a rectangle.
- Test the regions with a PDF coded in the real ATLAS.ti.
