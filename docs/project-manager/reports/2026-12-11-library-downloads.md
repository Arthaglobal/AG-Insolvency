# Case-law downloads restarted, 11 December 2026 (2:33 am)

On the owner's instruction ("you may start downloading") the NCLT PDF downloads were restarted on this laptop. This affects AGI-017 and AGI-034.

- **Where:** `G:\AG Insolvency Library` (the "New Volume" disk, 342 GB free). Set in `apps/api/.env` as `CASELAW_LIBRARY_DIR="G:/AG Insolvency Library"`. Nothing goes on C:.
- **What:** 17,893 NCLT orders still to fetch (about 23 GB at 1.3 MB each), one at a time through the polite IBBI queue (5 seconds between requests). Expect about a day and a quarter. Supreme Court, NCLAT and High Court orders are all marked as kept already.
- **Running as:** the AG Insolvency API on port 4100, in a minimised window titled "AG Insolvency - API (library downloads)". Log: `G:\AG Insolvency Library\api-log.txt`. It keeps the laptop awake while downloading and resumes after a restart.
- **Code fix (uncommitted, for review):** `apps/api/src/caselaw/library.ts`, `readPendingTexts`. One order is marked as kept, but its PDF is on the VRC computer. Reading it threw an error before the order was marked, so the library retried that order forever and never reached the downloads. Orders that cannot be opened are now skipped for the rest of the run. The change needs a developer review, a rule test and the owner's commit.
- **Update, 11:35 am:** 4,712 NCLT PDFs (4.3 GB) were downloaded between 2:33 am and 10:06 am. Then the disk holding E:, F: and G: was disconnected. Only the Seagate One Touch (H:, 866 GB free) is attached now, and it has no library folder. Six orders failed with "mkdir" errors after the disk went; they will be retried. The old G: API window was stopped at 11:35 am. At that point 13,173 NCLT orders were still to download.
- **Moved to the Seagate, 11:34 am:** with the owner's approval, the parent AG Insolvency session set `CASELAW_LIBRARY_DIR="H:/AG Insolvency Library"` (Seagate One Touch) and restarted the API. The log is now `H:\AG Insolvency Library\api-log.txt`, and NCLT PDFs are arriving on H:. The 4,712 files on the disconnected Innostor disk (old G:) still need copying into `H:\AG Insolvency Library` once it is reconnected.
- **Earlier PDFs on the VRC computer:** `C:\Users\AdminVRC\Documents\AG Insolvency Library` (the default location; the VRC settings set no other folder). About 8 GB. Copy everything except `.keep-running.json`.
- **Still to do:** copy the 10,976 PDFs already kept on the VRC computer into `H:\AG Insolvency Library`. The database already points at them by the same file keys.
- **Innostor disk, 11:45 am:** reconnected. G: is marked dirty and its `vault\caselaw\nclt\2023` and `2024` folders are unreadable. E: shows no file system. Nothing was repaired or changed; the owner will see to the disk himself. If the 4,712 PDFs cannot be recovered, a developer must clear their `storage_key` in the database so they download again. Downloads continue on H:: 108 PDFs by 11:45 am.
- **Stopped and restarted, 4:53 pm:** the API on H: stopped at 11:59 am with no error logged (247 PDFs on H: by then), probably when the window or session that started it closed. It was restarted at 4:53 pm in its own minimised window, "AG Insolvency - API (library downloads)". The earlier log is kept as `api-log-1134.txt`. PDFs were arriving again at 4:54 pm. The Innostor disk (E:, F:, G:) was not attached at 4:53 pm.
- **Copy from G: to H:, 4:55–5:27 pm:** two attempts. The Innostor disk dropped off during the first. During the second, G: stayed connected, but Windows still marks it dirty, and its 2023 and 2024 folders became unreadable (listed as 0 files) partway through. The copy was stopped at 5:27 pm. Result: **1,549 of the 4,712 overnight PDFs are now on H:, and 3,163 are not.** Of the files the copy tried, 166 gave "corrupted and unreadable" or "file not found". Logs: `H:\AG Insolvency Library\copy-from-G-log.txt` and `copy-from-G-log-2.txt`. Next: either the owner runs Windows "Scan and repair" on G: and the copy is resumed (it skips files already done), or a developer clears `storage_key` for the 3,163 missing orders so they download again (about 5 hours).
- **Repair attempt and stop, 8:07–8:24 pm:** the owner ran `chkdsk G: /f`. It stopped in Stage 2 with internal errors (indxchk, ntfschk). Windows now reports E:, F: and G: as "Full Repair Needed", and logged torn writes and corruption on E: at 8:06 pm. Ejecting the disk didn't work (something still had it open). The API had stopped by 8:24 pm (last PDF at 8:20 pm), probably when the owner closed windows; the owner is restarting Windows. At the stop: 3,849 PDFs on H:, and 10,879 NCLT orders still to fetch. The resume file on H: is kept, so the downloads carry on when the app is started again (desktop shortcut "AG Insolvency"). The 3,163 overnight orders that are not on H: still need their `storage_key` cleared by a developer so they download again.
- **Restarted after the Windows restart, 8:48 pm:** the API is back in its own minimised window and the downloads resumed; PDFs were arriving at 8:49 pm (3,852 on H:). The Innostor disk is not attached; the owner is checking whether it can be repaired.
- **Lost PDFs queued again, 11 Dec evening:** the owner could not repair the Innostor disk. On his explicit approval, the 3,163 orders downloaded overnight whose PDFs are not on H: were marked "not downloaded" in the `agi` database (`storage_key`, `sha256`, `fetched_at` and `pdf_bytes` cleared, `pdf_attempts` reset to 0); their text and tags are untouched. A backup of those rows before the change is at `H:\AG Insolvency Library\requeue-backup-2026-12-11.csv`. 13,900 NCLT orders are now queued, about 22 hours. The owner asked about splitting the work with the AG Books computer; advised against it (two databases to merge afterwards, and the IBBI blocking risk if both share one internet connection).

## 12 December 2026, 12:20–1:30 am: restart and pen-drive copy from the VRC computer

- The API window was closed at 10:17 pm on 11 Dec (Ctrl+C shutdown in the log). Restarted at about 12:20 am on the owner's instruction; downloads resumed.
- The owner copied `C:\Users\AdminVRC\Documents\AG Insolvency Library\vault` to a pen drive (D:, FAT32). Robocopy to `H:\AG Insolvency Library\vault`, skipping existing files, 1:03–1:19 am: 12,563 files, 10,866 copied, 1,697 already there, 0 failed (log `copy-from-pendrive-log.txt`).
- Tally at about 1:30 am: the database has 16,315 orders marked kept (16,197 distinct files, because 118 records share a PDF with another record). All 16,197 files are on H:. Every pen-drive file matches a database record. 12 files on H: were just being written by the running download. Nothing needed requeuing.
- Still to download: 12,544 NCLT orders. Given up after 3 attempts: NCLAT 6, High Courts 1, NCLT 20.

## 12 December 2026, 3:07 am stop and 11:50 am restart

- The API window closed at 3:07 am (Ctrl+C-style shutdown, no restart or sleep in the Windows log). No downloads from 3:07 to 11:47 am. NCLT then stood at 11,308 kept and 11,498 to go.
- Restarted at about 11:50 am as a hidden background process (no window to close by accident). Log `H:\AG Insolvency Library\api-log.txt`. PDFs arriving again. Expected finish about 8 am on 13 Dec at about 580 an hour.

## 13 December 2026, 4:00–4:40 am: OCR for scanned orders (AGI-043), owner's instruction

- Counted: 6,985 kept orders need OCR, about 66,000 pages (NCLT 6,904, mostly 2019–2022; NCLAT 39, High Courts 18, Supreme Court 23).
- Engine: the owner first chose the Tesseract program for Windows. The installer he downloaded (5.5.3.20260724) is signed by Universität Mannheim, but its certificate expired on 10 Dec 2023 and the file was signed in 2026, so Windows does not accept the signature. Not run. The owner then chose the tesseract.js package (npm, same Tesseract engine as WebAssembly, English data from @tesseract.js-data/eng; no installer, no admin rights, nothing fetched at run time).
- Code (uncommitted): `src/caselaw/ocr.ts` takes the page pictures out of the PDF with pdf.js, turns them upright (page /Rotate and drawing matrix), doubles low-resolution scans, prefers text masks over faint backgrounds, and reads them with Tesseract. `src/caselaw/ocr-run.ts` stores the text page by page and tags it. `scripts/caselaw-ocr.ts` (`pnpm caselaw:ocr`) does the run, 2 at a time, newest first, resumable. Tests `src/caselaw/ocr.test.ts`; 35 case-law tests pass; typecheck clean.
- Database (owner approved "Yes, add them"): migration `20261213040000_caselaw_ocr` adds `case_laws.ocr_at`, `case_laws.ocr_error` and `case_law_texts.page_starts`. `prisma migrate diff` against the schema: no difference. The API was stopped for about a minute at 4:28 am to regenerate the Prisma client, then restarted hidden; downloads resumed.
- Sample of 20 orders (newest NCLT): 309 pages in 7 minutes (44 pages a minute), sections and points of law found for all. One order had its text as masks over a faint background and read as nonsense. Fixed, and that order requeued.
- Full run started at 4:38 am, hidden, log `H:\AG Insolvency Library\ocr-log.txt`. Expected about 25 hours.
- Limits: orders whose text is drawn as shapes (no pictures) cannot be read yet. They keep needs_ocr with ocr_error "no page pictures". OCR text is machine-read: party names and figures must be checked against the PDF.

## 13 December 2026, 7:43 am: downloads finished

| Forum | Listed | With PDF link | Kept | Not kept after 3 tries | Needs OCR |
| --- | --- | --- | --- | --- | --- |
| Supreme Court | 869 | 869 | 869 | 0 | 23 |
| NCLAT | 5,619 | 4,599 | 4,593 | 6 | 35 |
| High Courts | 632 | 593 | 592 | 1 | 16 |
| NCLT | 27,589 | 22,826 | 22,789 | 37 | 7,979 |

- Every kept PDF has had its text read. 8,053 orders are scanned and need OCR. The OCR run started at 4:38 am with 7,189 of them; the rest, downloaded after it started, are picked up by running `pnpm caselaw:ocr` again when it finishes.
- 44 not kept: 19 IBBI answers "404 not found"; 19 are larger than the 25 MB limit (up to 63 MB; owner's decision whether the library may keep larger files); 6 failed with a path error (`mkdir '\\?'`), probably during the G: drive problems on 11 Dec, and can be retried.
- The library job has ended (removed from `.keep-running.json`). The API is still running hidden on port 4100.

## 13 December 2026: OCR restart and the 88 orders hit by the bug

- 11:59 am: OCR restarted with commit 4db4d7c, which skips null pictures (the parent session's fix). 7,015 orders were queued. No "Cannot destructure" errors since the restart.
- 3:50 pm, with the owner's OK ("Yes"): the OCR mark was cleared on the 88 orders the old code had failed on. They were backed up first to `H:\AG Insolvency Library\ocr-bug-orders-2026-12-13.csv`. The running job's list was fixed when it started, so these 88 are read by one more `pnpm caselaw:ocr` after the current run finishes (about 11 am on 14 Dec).

## 13 December 2026: library backup to Google Drive (owner's decision)

- The owner decided the Seagate library is backed up to Google Drive (plan 2 TB or more), and left the backup decisions to Claude from now on.
- Destination: `G:\My Drive\AG Insolvency backups\Case-law library\vault\caselaw\<forum>` (Google Drive for desktop uploads it).
- Supreme Court, High Courts and NCLAT (about 2 GB) were copied first. NCLT (about 26 GB, 10 year folders) is copied by `H:\AG Insolvency Library\backup-nclt-to-google-drive.ps1`, newest year first. Before each year it waits until C: has 8 GB free, because Drive keeps each file on C: until it has uploaded it. Log: `H:\AG Insolvency Library\backup-to-google-drive-log.txt`.
- To check when done: the file counts on Drive should match the Seagate (28,843 PDFs).
- 13 Dec, about 5:30 pm: the copy into the Google Drive folder is complete, with 0 failed files. The file counts match the Seagate: Supreme Court 859, NCLAT 4,557, High Courts 592, NCLT 22,639 (28,647 PDFs; some orders share one PDF). Google Drive for desktop is still uploading them to the cloud: the newest and oldest test files were not yet found by a Drive search at 5:30 pm. To be checked again.

## 14 Dec 2026, 10:40 am: orders over 25 MB

- **Owner's decision:** download them; large orders may cover many legal issues and be important.
- **What there was:** 19 orders over 25 MB, which are all such orders in the index (756 MB; the largest is 61 MB; 16 NCLT, 1 NCLAT, 1 High Court plus one more NCLT).
- **Code change (uncommitted):**
  - `apps/api/src/ibbi/ibbi.ts`: `download(url, max)` now takes a limit, and large files get a 5-minute timeout. User attachments keep the 25 MB limit.
  - `apps/api/src/caselaw/library.ts`: library downloads use `LIBRARY_PDF_MAX`, which is 150 MB.
- **Data change:** the 19 rows were backed up to `H:\AG Insolvency Library\large-orders-before-retry-2026-12-14.csv`, then `pdf_attempts` and `pdf_error` were reset.
- **Run:** the library job resumed at 10:41 am.

## 14 Dec 2026, 12:45 pm: OCR finished (AGI-043)

**Library:** 28,862 PDFs. 28,665 of them (99.3%) now have readable text: 20,371 from the PDF's own text and 8,294 by OCR (74,927 pages).

**OCR by court:**

| Court | Read by OCR | Not read |
| --- | --- | --- |
| NCLT | 8,229 | 180 |
| NCLAT | 30 | 10 |
| Supreme Court | 18 | 5 |
| High Courts | 17 | 2 |

**Runs:**
- Main run: 7,015 orders, 54,794 pages, 22.9 hours.
- Follow-up runs: the 88 orders hit by the bug and the large orders.
  - Two follow-up runs ran out of memory on one 10-page NCLT order (1 Apr 2024, id 8af34d2a). It is set aside.
  - Follow-up run 3 had one worker and 3 GB of memory: 89 orders, 12 read.

**197 still without text:**

| Reason | Orders |
| --- | --- |
| Text drawn as shapes (needs page rendering) | 143 |
| Very little text found | 47 |
| Damaged PDF | 6 |
| Out of memory | 1 |

**Quality check:**
- 7,639 OCR'd orders read well: "the" occurs at least 6 times per 1,000 characters.
- 64 are borderline.
- **286 are garbled.** Over 2,000 characters, but almost no English words. Sample `nclt/2020/2020-07-15-64e6ca81647783b5.pdf` came out mirror-image, with words reversed ("ni 0SOS" for "In 2020"). The page's picture is flipped in the PDF, and ocr.ts handles only rotations. Fix to propose: detect a flip (negative determinant of the CTM) and mirror before OCR; re-run the 350 garbled and borderline orders.
- A good sample for comparison is `nclat/2026/2026-08-03-867bedf20369700d.pdf`, page 2, paragraph 4.

## 14 Dec 2026, 3:30 pm: mirror-image fix re-run; OCR closed

**Re-run:** 349 garbled or borderline orders (backed up first to `ocr-garbled-before-rerun-2026-12-14.csv`), re-read with the mirror-image fix (commit 4465141). It read all 349 orders, 3,600 pages, in 117 minutes.

**Quality now** (measured by "the" per 1,000 characters):

| Result | Orders |
| --- | --- |
| Read well | 7,899 of the 8,294 OCR'd orders (95%) |
| Borderline | 63 |
| Garbled | 26 |
| Short orders, not measured | the rest |

**Owner, 14 Dec 2026:** leave the garbled ones; move on to legal intelligence. OCR (AGI-043) is closed here.

**Left for later, not scheduled:**
- 143 orders with text drawn as shapes, which need page rendering;
- 47 orders with very little text;
- 6 damaged PDFs;
- 1 order that runs out of memory (8af34d2a).

**Next:** two developer sessions started at 3:20 pm, each on its own branch:
- `law-texts` (`pm-law-texts`, AGI-045);
- `s9-pilot` (`li-pilot-s9`, steps 1–3).

## 15 Dec 2026: cloud copy brought up to date and hash-checked (merge decision 5)

- **Top-up copy:** the whole vault (case law and law) was copied again from H: to `G:\My Drive\AG Insolvency backups\Case-law library\vault`. 443 new files were copied: the 19 orders over 25 MB, the 424 law files and others. 28,647 files were already there. Nothing failed. G: now holds 29,090 files.
- **Hash check:** SHA-256 compared on 643 files (all 424 law files, all 19 large orders and a random 200 older orders). All 643 match H:.
  - The rest were checked by count when copied on 13 Dec, not by hash. Reading every file back from Drive would download about 35 GB.
- **The Innostor disk is no longer needed.** Every PDF the database refers to (28,654 distinct files) is on H:.

## 16 Dec 2026: correction: 1,549 NCLT PDFs on H: are damaged

- **What was found:** the AGCSCM merge session's read-only stage 3 check compared every file on H: with the SHA-256 recorded in agi. 27,313 orders and all 424 law files match. **1,549 NCLT orders do not.** Details: AGCSCM `docs/insolvency-stage-3/library-pdf-check.md` (commit 1cb1d9a).
  - All 1,549 were downloaded on 10–11 Dec. Each has the right size and opens as a PDF, but part of its content is unreadable: usually 70–88% of the order survives, and a few keep almost nothing.
  - The likely cause is the 11 Dec copy from the failing Innostor disk (`copy-from-G-log-2.txt` shows "corrupted and unreadable" errors on NCLT files).
- **Why the 15 Dec check above missed it:** it compared each Drive file with the file on H:, not with the hash in agi. Both copies carry the same damage, so they matched. The line "every PDF the database refers to is on H:" is true only of the file count. 1,549 of those files are damaged.
- **The Google Drive copy is damaged in the same way.** It is an exact copy of H:.
- **Text is safe:** case_law_texts was read before the damage, so search and the Section 9 pilot are unaffected.
- **Fix:** download the 1,549 orders again from IBBI. This waits for the owner's decision (stage 3 point S3-5). Nothing has been started.
- **For future checks:** compare against the hash recorded in agi, not just between two copies.
