# Newsgroups work log

One entry per step. Codes such as T1 point to [the review](NEWSGROUPS_REVIEW.md).

## Starting numbers

Measured December 2, 2026 with `release/windows/benchmark-newsgroups.py`. All 48 release checks passed.

| Check | Start |
| --- | --- |
| Decode, 1 image at a time | 42 MB/s |
| Decode, 6 at once | 10 MB/s |
| Decode, 16 at once | 9 MB/s |
| First page, 40 ms delay | 268 ms |
| 300-header page | 98 ms |
| 2,000-header page | 299 ms |
| Page after a dropped connection | Error 400 |
| Index save, room left | 90 ms |
| Index save, 64 MB limit reached | 0.7 to 5.4 s |
| Save one found name | 138 ms |

## Steps

| Step | Result | Surprise | Next |
| --- | --- | --- | --- |
| 0 Safe start | Saved the working copy. Added the test provider, benchmark and one-command release checks | Encryption and compression are not in the test provider yet. Gauges move into the steps that use them | 1.1 |
| 1.1 Decode lock (T1) | 6 at once: 10 → 45 MB/s. 16 at once: 9 → 48 | Stop closed connections before marking the session stopped, so work could report a network error instead of "stopped". Order reversed | 1.2 |
| 1.2, 1.3 Dropped connections (S4, D2, part of D7) | A dropped connection is replaced silently. Passing provider problems return 503 and are retried. A wrong password is never retried. `OVER` is not re-tried when missing | One old test expected error 400 for an unreachable provider. It now expects 503 | 1.4 |
| 1.4, 1.5 Search (F1, F2, F3) | Archives filter works. Size filter uses the whole post. Searches stop after the date limit and at 200,000 matches. Unused searches are dropped after an hour | Counting one short last part as a post would have inflated match counts, so those are ignored when a size filter is on | 1.6 |
| 1.6, 1.7 Disk and memory (S5 to S8) | Temporary previews stay under 4 GB, or 512 MB when the disk is nearly full. Video samples are deleted once the thumbnail exists. Build locks, old markers, idle connections and idle web threads are released | Chrome keeps unused connections up to 300 s, so the server waits 360 s. Otherwise a click could hit a closing connection | 1.8 |
| 1.8 Hidden photos (T8) | A photo hidden by a passing problem returns and retries after 2 minutes, then once more after 10. Missing and broken posts stay hidden | Plan adjusted. An earlier rule (v3.7.13) forbids permanent Retry cards, so photos retry on their own instead | Checkpoint A |
| **Checkpoint A** | Decoding reached its target (40 MB/s or more at 6 and 16 at once). No change to the plan | | 2.1 |
| 2.1, part of 2.2 Full index (S3, D4) | At the 64 MB limit: up to 5.4 s in the request → about 0.8 s in the background. The page waits 0 ms | Rewriting old index files is not needed, because SQLite reuses freed space. That step was dropped. The index file is still opened for each save, because a file kept open would block Portable clean-up | 2.2 |
| 2.2 rest (D4) | The provider connection is free before posts are grouped. Waiting for a page uses a tiny reply instead of the whole page | One browser check failed once because Windows locked its test file. It passed on two repeats | 2.3 |
| 2.3 Found names (D5) | Loaded pages stay when a name is found. The name file is saved at most every 10 s, outside the locks, and on exit | Names are added when a page is served, so cached posts never change while another request reads them | 2.4 |
| 2.4 Shared waits (H2) | Renames no longer hold the shared lock. Preview settings are read only when they change. A status gap under 30 s keeps full preview speed | Background previews keep the stricter 3 s rule, to protect downloads. The browser check no longer fails when Windows locks its file | 2.5 |
| 2.5 Smaller items (D7) | 20 group counters take one trip on a reused connection, and stop after one fresh try if the connection fails. Accented names are readable. A provider change clears the "no `OVER`" note | Group names with spaces or line breaks are skipped, because they would mix up the batched replies | Phase 3 |
| 3.4 Page memory | Saved pages are limited by estimated size, 400 MB at most and less on small PCs | A limit by post count already existed, but a 100-part post uses 26 KB and a photo 1.8 KB, so it did not limit memory well. Done early because it is small | 3.1 |
| 3.1 List view (S2) | Redrawing 30,000 posts: 3.4 s → 64 ms. At most 200 rows exist at once. Tested in Chrome: selection, reading place, jump, last post, packages | The goal was 50 ms. The rest is spread over small pieces, so it stays. Rows have different heights, so they are drawn in blocks instead of with the gallery code. The hidden-name scan ran twice per redraw. It now runs once, after the list appears | 3.2 |
| 3.2 Post limit (S1) | Loading pauses at 50,000 posts and says which pages are loaded. Continue loads the next batch and frees the old one. Selected items stay selected. Tested in Chrome | The existing page jump already did most of the work | 3.3 |
| 3.3 Connection limit (H1) | All browsing features together stay within the account's limit. Tested with 1, 2, 3, 8 and 20 connections, and while reconnecting. Clicks go first. Thumbnails reuse each other's idle connections. Search gives way on small accounts. Page loading and decoding are no slower | A test account with 3 connections opened 13 before. The test server counts as downloading, so the first tests ran with a limit of 1 and had to be corrected. Off switch: set `NEWZDECK_CONNECTION_BUDGET=0`. Not changed: while downloading, browsing may use a third of the limit on top of the download share, as before | Checkpoint B |
| Real-provider trial, first part | 10-connection limit, about 80 MB. Pages, counters, names and 120 photos all worked, with no refusals. At most 10 connections were open. First page 2.5 s, next pages 0.5 to 0.7 s, 2,000 headers 0.75 to 1.5 s, a new connection about 1.2 s, middle thumbnail 0.25 to 0.30 s, 12 names 6.4 to 6.9 s. A page after 75 s idle took 2.4 s | Found a bug added in this work: the provider answers `OVER` with 400, which was read as a goodbye, so no page loaded. Fixed and tested, along with three archive checks that only sent `OVER`. The provider does not list compression, so 6.2 may be skipped. Not tested yet: archives with real posts, and an hour of use | Checkpoint B result |
| **Checkpoint B**, first tries | 2-hour runs failed: memory grew 14 to 27%. Threads, handles, connections and page speed were steady. Fixed: (1) each page load rebuilt a Windows data layout to read the PC's memory size, (2) closed thumbnail connections pointed at their own timers, (3) the Diagnostics memory reading kept a little memory forever, (4) preview files had no count limit, so there were 75,000 | Cause 1 came from step 3.4 and cause 2 from step 3.3. Short runs looked flat, so only long runs can be trusted. The run also found that a dropped connection made a photo count as missing. Fixed | Repeat the 2-hour run |
| **Checkpoint B**, passed | 2-hour run, second half: memory 303 to 302 MB, handles 758 to 751, threads 107 to 107. No errors in about 189,000 requests, with dropped connections every 10 minutes. At most 13 of 20 connections | None. The fixes explain the earlier growth | Phase 4: 8-hour run |
| 4 Upgrade check | Passed from 3.7.34 and from 3.7.35 before this work, and back again. Settings, the provider and its password, found names and (from 3.7.35) the search index all survive. The old versions still open the profile | 3.7.35 has no tag on GitHub, so release 1 can keep that number and needs no new release-check script | Build Installer and Portable |
| 4 Builds and download speed | Installer and Portable built. Portable passed its full test, including Edge, Chrome and Firefox. Built-in downloader: 55.7 MB/s before this work, 56.3 MB/s now (middle of 5 runs each, 210 MB, files correct). All 51 checks pass | The Installer was not run, because it has the same ID as the installed NewzDeck. The release workflow installs it on a clean PC. The SABnzbd download engine was not speed-tested. Page tag is now `design4` | 8-hour run, then the real-provider hour |
| 4 8-hour run, first try | Stopped after 75 minutes by a fault in the test tool, not in NewzDeck. Until then: no errors in about 110,000 requests, and memory stayed near 300 MB | The tool measured a temporary file just after NewzDeck removed it. Fixed | Started again from zero |
| Real-provider trial, second part | About 48 of 60 minutes: 767 photos, 126 pages, 168 archive checks, 44 counter checks, 43 name lookups. No problems and no refusals. At most 8 connections. Memory 39 to 92 MB, still rising slowly, and 399 handles at the end | Stopped early by the 2 GB guard, which counts the whole PC. The first data counter was wrong. The group has about 22,000 posts, so new photos ran out after 30 minutes. Most of the 168 archive checks were on photos. Real archives in the group: 3 RAR posts, one could be checked (listed partly), and 10 PAR2 checks gave nothing. Timings were lost | A group with real archives is needed to test Phase 7 |
| 4 Browser memory | Hidden Chrome, three batches of 50,000 photos with scrolling and 857 made-up thumbnails: page process at most 436 MB, whole test browser at most 646 MB. Limit 800 MB. Drawing a batch took 147 to 235 ms | Short test with made-up data, without a graphics card. Not an hours-long test, and not a click-through by hand | 8-hour run, then a Chrome click-through |
| 4 Archive check, second real group | 5 archive checks all worked, with part of the contents listed. Middle time 2.1 s. 19 MB received | The newest 8,845 posts held only 27 archive files. 7z, ZIP and full lists are still untested on real posts, so Phase 7 relies on test sets | Sleep and wake with a stand-in, because the PC cannot sleep |
