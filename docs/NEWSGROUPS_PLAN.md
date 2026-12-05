# Newsgroups page: fix and speed-up plan

## Context

The review (`docs/NEWSGROUPS_REVIEW.md`) found that the Newsgroups page works well for short visits, but slows, stalls or fills memory over long, busy ones.

**Goal:** stay stable all day at high speed, as soon as possible. Then make it faster and add the missing features.

Codes such as T1 or S3 point to sections of the review.

## Decisions

| Topic | Decision |
| --- | --- |
| Saving work | Local git commits, one per step. Nothing is pushed unless you ask. |
| Releases | Three. Stability first, then speed, then archives and extras (changed from two on 2026-12-04, so the speed work ships sooner). You approve each before it is published. |
| Real provider | The AI may test with it, under the limits below. |
| Desktop app or own browser | Not now. The slow parts are NewzDeck's own code, in both the server and the page. An app window would use the same kind of engine and keep the same drawing and memory costs. Only the 6-connection limit comes from the browser, and step 5.2 works around it. Measured again at Checkpoint C. |
| 50,000-post limit | Pause, with a Continue button. Continue starts the next batch and frees the old one. |
| New outside libraries | None. Every fix reuses code NewzDeck has, or a standard method. |

## Order and timing

Times are rough estimates of AI working days.

| Phase | What | Days | Release |
| --- | --- | --- | --- |
| 0 | Safe start and measuring tools | 0.5 | |
| 1 | Quick stability fixes | 1–1.5 | 1 |
| 2 | Remove freezes | 1–1.5 | 1 |
| 3 | Add limits | 2 | 1 |
| 4 | 8-hour test and release 1 | 1 + overnight | **1** |
| 5 | Faster thumbnails | 3 | 2 |
| 6 | Faster message loading, 8-hour test, release 2 | 2 + overnight | **2** |
| 7 | Better archive contents | 2–3 | 3 |
| 8 | Extras, 8-hour test, release 3 | 2–3 | **3** |

- About **6 days** to release 1, **5 more** to release 2, and **5 more** to release 3.
- **What saves time:** small fixes first, reused code, and overnight tests while the next phase starts.
- **One AI lane by default.** A second lane (server and page at the same time, in separate git worktrees) may save about 2–3 days, but roughly doubles AI use while it runs. It is used only if you ask.

## The loop for every step

1. **Test first.** Write a test that shows the problem.
2. **Check who else uses the code.** Search every caller, test and saved-data format.
3. **Make the smallest fix.** Reuse existing code.
4. **Run the checks:** new test, the area's tests, then the full release list (from `publish-release-trigger.yml`).
5. **Measure** against the last commit on the same PC, 5 runs, using the middle result.
6. **Commit**, then write one line in `docs/NEWSGROUPS_PROGRESS.md`: result, surprise, next step.
7. **Decide what's next:**

| Result | Action |
| --- | --- |
| Target met, nothing else slower | **Continue** |
| Some gain, below target | **Adjust** once, then measure again |
| Two tries failed, or the cause was wrong | **Replace** with the listed backup, or write a new short plan |
| Any test fails, data is lost, or something else gets over 10% slower | **Undo** the commit first, then look into it |
| A later step no longer matters | **Skip** it and record why |

The AI may reorder, split or replace steps on its own. **It asks you first** if a change alters what you see, drops a finding, risks saved data, adds an outside library, or adds more than a day.

**Safety switches:** each big change (fast decoder, thumbnail channel, read-ahead, connection budget) has an off switch for one release.

---

## Phase 0 — Safe start

- Check the uncommitted files for passwords and stray output. Commit them as they are on a new branch, `feature/newsgroups-stability`.
- Run the full release checks. Record anything already failing so it isn't blamed on new work.
- Move the review's test scripts from the scratchpad into `release/windows/`: the fake news server (from `bench4.py`), speed tests and list-redraw test.
- Extend the fake server: 20/60/150 ms delays, dropped connections, missing articles, a connection limit, encryption, compression.
- Add gauges to the existing diagnostics: time waiting on the lock, thumbnails in flight, connections by feature, headers per second, posts loaded, temporary disk use. Save hourly totals.
- Every test uses its own temporary profile, never `%LOCALAPPDATA%\NewzDeck`.

- **Short real-provider check** (one connection, under a minute, rules below): which commands and compression it offers, delay per reply, encryption time, and when it closes idle connections. Use the results to set the targets for 1.3, 6.1 and 6.2.

**Done when:** each measured problem in the review repeats from one command. If the provider check must wait for you to add the password, Phases 1 and 2 still start, and 1.3 uses safe defaults.

## Phase 1 — Quick stability fixes

| Step | Fix | Watch out for |
| --- | --- | --- |
| 1.1 (T1) | `BrowseCancellation.__call__` (server.py:900): check without the lock first. Use the lock only when cancelling | Safe because session records are replaced, never edited. Save steps that hold the lock still do so. Repeat Stop and group-switch tests |
| 1.2 (S4) | Provider failures return 502/503 with a code, at server.py:15558 | This handler serves **every** page. Bad input and disk errors stay 400. Wrong password never auto-retries. Some pages already use 503 for "not ready yet". Check the page's shared request code and the launcher and tray first, so a provider problem never looks like NewzDeck restarting. Test Automation and Grab too |
| 1.3 (D2) | Reconnect once, silently, if a reused connection fails before any reply. Keep it 60 s while a group is open. Share one encryption settings object | Only repeat commands that just read. Never retry a full account in a loop |
| 1.4 (F1, F2) | Allow `archives` in `normalize_search_filters`. Check size after grouping parts | The early filter in `parse_overview` must also skip size for multi-part posts. More matches use more memory, so ship with 1.5 |
| 1.5 (F3) | Cap matches at 200,000 and say so. Stop after two full blocks past the date limit. Expire finished searches | Post dates can be wrong, so never stop on one post |
| 1.6 (S5) | Cap temporary previews at 4 GB. Delete video samples once the thumbnail is saved | Skip files being viewed or built |
| 1.7 (S6–S8) | Remove finished build locks, limit memory lists, close idle name-lookup connections, time out idle web threads | Remove a lock only when nobody waits on it. Time out only *between* requests, so paused videos keep working |
| 1.8 (T8) | Hide photos only when the article is truly missing. Show Retry for network trouble | Limit retries so an outage doesn't cause a flood |

**Done when:** 6 images decode at 40 MB/s or more, a dropped connection goes unnoticed, and both filters work.

**Checkpoint A:** Did decoding improve as expected? If not, find what else is waiting before Phase 5.

## Phase 2 — Remove freezes

| Step | Fix | Watch out for |
| --- | --- | --- |
| 2.1 (S3) | Trim the index to 90% in one pass, after the page is sent. Count used space, not file size. Keep one open connection | Existing indexes need one full rewrite to switch modes. Do it once, when idle, with a disk-space check. `validate-header-index.py` expects a small file right after a direct save, so keep that |
| 2.2 (D4) | Send the page, then save to the index. Free the connection before grouping. Poll a small status instead of the full page | Failed saves must not be lost quietly. Use a limited queue that drops background work first |
| 2.3 (D5) | Update names in place. Save the name file at most every 10 s, outside the lock | Cached pages must show new names. Save on exit. A crash may lose 10 s of names, which are found again |
| 2.4 (H2) | Rename files outside the main lock. Cache settings. Use the last download status for 30 s | Check for cancel before and after the rename. Cached settings must update when saved |
| 2.5 (D7) | Remember if `OVER` is missing. Don't send `XOVER` on a dead connection. Combine group counter checks. Read non-UTF-8 names | Clear the memory when the provider changes |

**Done when:** no page waits over 250 ms for background work with a full 256 MB index.

## Phase 3 — Add limits

| Step | Fix | Watch out for |
| --- | --- | --- |
| 3.1 (S2) | List view draws only visible rows, reusing `createMediaWindow` | Keyboard, selection, screen readers, saved scroll place, package rows. **Backup:** 500 rows per page, as Archives does |
| 3.2 (S1) | Pause at 50,000 posts. Continue starts a new batch with the existing page jump (`browseWindowStart`) | Keep selected items, tabs, Back and Image Sets correct across batches. Say which posts are loaded |
| 3.3 (H1) | One connection budget: route the browse `NntpClient(` calls through the existing `_AccountCapacityLimiter` | **Deadlock risk:** a task that holds a slot may only *try* for another, never wait. Keep one slot for clicks. Settings connection tests stay outside. Downloads keep priority |
| 3.4 | Cap the page cache by size, not just 300 pages | Needed before Phase 6, where pages get up to 7× larger |

**Done when:** redraw of 30,000 posts is under 50 ms, and an account with 3 connections never goes over its limit.

**Checkpoint B:** Is memory flat in a 2-hour run? Fix leaks before adding speed.

## Phase 4 — Release 1: stability

- Run the 8-hour test (below) overnight, with sleep and wake.
- Run a real-provider trial with a test copy.
- Upgrade a copy of an existing profile. Check that settings, index and names survive, and that the old version still opens it.
- Build the Installer and Portable versions. **Portable uses its own download engine, so test both.**
- Prepare the release. The version is written in about ten places, so this needs a new release-check script, workflow updates, release notes, and a new `?v=` tag in `index.html` (otherwise browsers keep the old page code). **You approve publishing.**

Phase 5 starts on a branch while the overnight test runs.

## Phase 5 — Faster thumbnails

| Step | Fix | Watch out for |
| --- | --- | --- |
| 5.1 (T2) | Preview readers use `body_raw` + `decode_raw_binary_article` (server.py:6468, 6559) | (1) `body_raw` counts toward your **download speed limit**, so add an option to skip it for previews. (2) It rejects slightly damaged images shown today, so retry the *same bytes* with the old decoder. (3) The built-in downloader and fragment export keep the old path |
| 5.2 (T3) | One channel: the page sends a list of wanted thumbnails, and one waiting request returns finished ones | Two tabs, Stop, server restart, set covers. The old one-request path stays as the **backup**. Old tests that fix the limit at 5 aren't in the release list |
| 5.3 (T4) | Separate download and shrink queues. 10 s limit per image | Limit the waiting queue so it can't fill memory |
| 5.4 (T5, T7) | Fetch parts together with `body_raw_pipelined`. Cancel images scrolled past | A cancelled group of requests must close its connection |
| 5.5 (T9) | Read the end of a video when needed. Skip black frames. Limit FFmpeg to 2, with cancel | Keep the 24 MB limit |
| 5.6 (T6, T10, T11) | Quick preview from the first article. Prepare the next screen when idle. Save the thumbnail list | Rotated photos and wrong embedded previews. Background work stops for downloads |

**Done when:** 30 or more in flight on a 50-connection plan, 150 MB/s decode, and clicks answer within 100 ms under load.

**Checkpoint C: is the browser now the slowest part?** Reconsider a desktop app only if, at 50,000 posts, over 30% of waiting time is the browser's own work *and* the fixes above can't lower it.

## Phase 6 — Faster message loading

| Step | Fix | Watch out for |
| --- | --- | --- |
| 6.1 (D1) | Server reads ahead into the existing page cache. Page size adapts up to 2,000. The wait drops from 700 ms to about 50 ms when pages are ready | Stop on group change, Stop, hidden tab or the 50,000 limit. Keep the slower pace during downloads. Page numbers must stay valid when size changes |
| 6.2 (D3) | Use compression when the provider lists it and it tests faster. **Moved to release 3** (your provider does not list it) | Turn off for a provider after one bad reply |
| 6.3 (D6) | Reuse connections for name lookup. Return names as found | Read the rest of an article only when cheaper than reconnecting |
| 6.4 | Move reading headers to a helper process, **only if** it is the next limit | Skip if 6.1 already meets the target |

**Done when:** 5,000 headers per second at 40 ms delay, with flat memory.

**Release 2: speed.** Repeat the Phase 4 checks: 8-hour test, profile upgrade, Installer and Portable (Portable about 10 runs), real-provider trial, version and release notes. **You approve publishing.** Phase 7 starts on a branch while the overnight test runs.

## Phase 7 — Better archive contents

| Step | Fix | Watch out for |
| --- | --- | --- |
| 7.1 (A4) | Save results on disk by Message-ID. Queue 2–4 at once, visible first | Old results expire. Limit the file size. Uses the 3.3 budget |
| 7.2 (A1) | Read the end of 7z and ZIP. Use installed 7-Zip for packed lists | Treat archive data as unsafe: limit size, time and output. No extracting. Show "unavailable" if 7-Zip is missing |
| 7.3 (A2, A3) | Hop between RAR headers (10 at most). Allow single articles, later volumes, `XOVER` | Check every size before jumping |
| 7.4 (A5, A6) | Send part checks together. Use PAR2 names for whole sets | Label sampled results as estimates |

**Done when:** 7z, ZIP and RAR test sets list fully when the needed parts are available, and nothing is fetched twice in a day.

## Phase 8 — Extras and release 3

- Index: learn from searches, no duplicates, offline only for network errors (F4).
- Search: resume, and group only new matches (F3).
- New features (F5): jump to date, new-since-last-visit, favorites watch, live status, backup provider, resume after restart.
- Repeat all Phase 4 checks. **You approve publishing.**
- Remove old backups only after release 3 has been stable.

---

## Real-provider test rules

- Use a **separate test copy**. You add the provider and type the password once. The AI never reads or types it.
- At most **10 connections and 5 GB per phase**, only while you aren't downloading.
- Read only: no posting, no settings changes, no Grab.
- Use one or two groups you choose. Logs keep counts and timings, not group names, posts or account details.
- Stop at once on "too many connections" or a login error.

## How we prove it

**8-hour test:** mix browsing, thumbnails, name lookup, archive checks and search. Drop connections every 10 minutes. Sleep and wake once. Log each minute.

| Check | Today | Target |
| --- | --- | --- |
| Memory growth, last 6 hours | Not limited | Under 5% |
| Browser memory | Not limited | Under 800 MB |
| Temporary preview disk | Not limited | 4 GB |
| Threads, handles, connections | Not tested | Flat, within plan limit |
| Decode, 6 images | 10 MB/s | 40 after Phase 1, 150 after Phase 5 |
| Thumbnails in flight | 5 | 30+ |
| Header loading, 40 ms delay | 376/s | 5,000/s |
| List redraw, 30,000 posts | 3.4 s | Under 50 ms |
| Full-index save | 3–21 s in the request | Under 100 ms, outside it |
| Errors needing a click after a drop | Yes | None |

**Also every phase:** full release checks, Installer and Portable, one click-through in Chrome, and proof that downloads are no slower than before.

## Coverage

| Review items | Phase |
| --- | --- |
| T1, T8, S4–S8, D2, F1, F2, F3 (cap, date) | 1 |
| S3, D4, D5, D7, H2 | 2 |
| S1, S2, H1 | 3 |
| T2–T7, T9–T11 | 5 |
| D1, D3, D6 | 6 |
| A1–A6 | 7 |
| F3 (rest), F4, F5 | 8 |
| Missing tests and gauges | 0, then every step |

## Main files

- `src/app/server.py`, `src/app/header_index.py`, `src/app/sab_engine.py` (read only unless 2.4 needs it)
- `src/app/static/app.js`, `index.html`, `styles.css`
- `release/windows/` (new tests), `.github/workflows/publish-release-trigger.yml` (add tests to the release list)
- `docs/NEWSGROUPS_PROGRESS.md` (new log)
