# Anmol_Ji_Class · V8

A local classroom for TCS NQT, SSC CGL and programming practice. See CHECKLIST.md for the release checks. The logo is in frontend/public/logo.png. The supplied study PDFs in Study are independent revision notes.

## Before you start

Use Python 3.12 (64-bit), Node.js 22 LTS and a modern browser. If upgrading from V7, stop Django, back up your old database and copy backend/db.sqlite3 into the new backend folder before running migrations and seed. Keep your original project as a backup. Use the same localhost URL for custom packs stored in the browser.

The code runner and live compiler checks process local code. Use trusted code only, bind to localhost and never expose this development app on Render or a public network. Production deployment requires an isolated runner and hardened settings.

## Windows setup

Open the extracted project in a terminal where you see the frontend and backend folders. Run these in order.

```powershell
cd backend
py -3.12 -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py seed
.\venv\Scripts\python.exe manage.py runserver 8001
```

Open a second terminal in the extracted project.

```powershell
cd frontend
npm ci
npm run dev
```

Open the localhost address printed by Vite. Keep both windows running. Register or use your migrated account. On macOS or Linux use python3.12 and venv/bin/python instead of the Windows interpreter paths.

## Optional features

Install GCC and G++ for C and C++, a JDK for Java and Node for JavaScript. Restart Django after changing PATH. Ctrl+Enter runs code. Tab indents, Shift+Tab dedents, and Reindent adjusts the whole file. The live checker compiles or parses after a short pause without running the submitted program. Runtime errors appear after Run. Red marks reflect locations supplied by the compiler. Logical mistakes require test cases.

For AI install Ollama from https://ollama.com, run `ollama pull llama3.2` and keep Ollama running. Set OLLAMA_MODEL if you use another model. AI results require checking. YouTube and book queries open search results. The app does not scrape social feeds.

## PDF Quiz · importing an SSC book

1. Install Tesseract with English language data for image scans. See https://tesseract-ocr.github.io/tessdoc/Installation.html. Check `tesseract --version` and `tesseract --list-langs`. If needed set TESSERACT_CMD to the full executable path before starting Django.
2. Choose Maths, then select actual PDF pages containing questions. Start with 2 pages, skipping covers and indexes. Use Two columns only for independently flowing columns.
3. Try Auto OCR. For garbled text or image-based maths choose Force OCR and Preview extracted text. OCR is limited to 20 scanned pages per import. Use the password field only for your own locked document.
4. Check numbering, radicals, fractions and options. Correct the preview before saving. Preview text takes priority until cleared. You can also paste text directly without a file.
5. Supply the answer key if it lies outside the selected pages, for example `1-B 2-D 3-A`. Use a distinct quiz name for each set. Without keys, optional Ollama can attempt up to 15 answers. Unanswered items are skipped. Image diagrams and complex formulas may require manual correction.

## Practice
- The 574 sheet and syllabus rows are preserved. Problem Bank adds 4,143 external links from https://leetcode.com/api/problems/all/ (snapshot, 3,348 free and 795 Premium). Access and availability can change. Use the arrow next to a title for the original problem. The title opens the app's study tools. AI-generated exercises can differ from the linked questions.
- Coding Lab has 40 independent local tasks with sample input and hidden checks. Filter by topic, then choose a title. Use Run for custom input and Submit for the tests. Passing finite tests does not prove correctness.
- The 1,278 built-in MCQs include 1,025 new maths variations and 120 numerical and reasoning drills.
- AI coach sends the selected statement, sample and up to 12,000 characters of editor text to the configured Ollama service. Keep secrets out of code. Choose English or Hinglish. Check generated results independently.

## Large PDF imports
Use a PDF up to 2 GiB (2,147,483,648 bytes). Allow at least 3 GiB free on the temporary disk plus memory for extracted text. Upload is one multipart request with a progress bar. Django uses a temporary file and PyMuPDF reads pages from disk. Keep the page open while extracting. Interrupted transfers restart from zero. A proxy must allow the multipart overhead and sufficient processing time.

Use numbered questions with lettered choices and inline answers or a final answer key. Scans use local OCR as described above. Split books exceeding 8 million extracted characters or 10,000 parsed questions per import. Use different filenames for separate sets. A successful import replaces the same filename and its attempts. Questions without usable keys are skipped. Optional AI solving attempts the first 15 missing keys.

Run backend checks with `python manage.py test` and the frontend build with `npm run build`.

## Exam Desk

Reinstall requirements, migrate, and run seed even if you already have v7. The new dependency ReportLab creates downloadable revision notes. Open Exam Desk, choose an exam, then use Download notes PDF. Included packs work offline. Official pages and books require internet. GATE subject packs should be used alongside General Aptitude. The JEE archive is for 2025 only. These outlines are study aids, not official or exhaustive syllabi.

Choose Another exam for custom packs. Use a distinct name. Upload a text PDF or paste topics. The first 12,000 characters go to the configured Ollama server. Without a usable model the app keeps source excerpts. Use English or Roman-script text for PDF export. Custom packs are stored locally in this browser per username. Generating again under the same name replaces that pack.

Custom exam titles are sent to Google Books for free ebook discovery. Availability depends on region, relevance and quota. With no pasted material or upload, set BRAVE_SEARCH_API_KEY in the Django process environment before starting the server for optional Brave web search. Only the exam name and generic search terms go to search providers. Search results are unverified snippets. Check the linked institution before relying on any syllabus. If search is unavailable, the app labels model-only drafts. Without search results or a model, supply syllabus text. A manual free book search link is available too.

NQT Aptitude includes 25 parameter variations per topic for 32 numerical and 9 advanced topics. Use the topic filter and Review mistakes. In Coding Lab start a 90-minute two-task practice mock. The duration follows the TCS hiring page linked in Exam Desk. Task count and scoring are practice choices. Each task earns its best submitted test pass percentage, up to 100. The timer locks further submissions. AI coaching is hidden during mocks. Refreshing or navigating away ends the in-memory attempt. The compiler is the local runner, independent of the official TCS platform.
