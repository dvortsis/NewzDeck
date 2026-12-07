# Newsgroups work: where to resume

Release 3 (archives and extras) is on `feature/newsgroups-release3`, worked in `build/release3` (branched from Release 2 `feature/newsgroups-speed` `7c64a93`). The user allows publishing fork pre-releases and pushing fork branches as needed (2026-12-05); upstream gets pull requests only.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md). Since 2026-12-04 there are three releases: 1 stability (published as a fork pre-release, upstream PR #2 open), 2 speed (Phases 5 and 6, published as `v3.7.35-dvortsis.2`), 3 archives and extras (Phases 7 and 8, plus 6.2 compression, returning names one by one, and mid-scan search connection drops).

**Done:** release 1; release 2; all Release 3 feature work on `feature/newsgroups-release3` — Phase 7 (7.1 A4, 7.2 A1, 7.3 A2/A3, 7.4 A5/A6), carry-overs (search drop recovery, 6.2 D3 header compression, 6.3 D6 streaming names), and Phase 8 (8.1 F4 header index, 8.2 F3 incremental search grouping & resume, and all 6 F5 features: 8.3a backup thumbnail provider, 8.3b jump to date, 8.3c new-since-last-visit & restart resume, 8.3d live browse status, 8.3e background watch for favorites); release notes + `design6` tag (`762062e`); RAR hop TLS timeout fix (`bddba59`); 51/51 release checks; profile upgrade/downgrade (`R1 -> R2 -> R3 -> R2 -> R1`); sleep & wake (`wake-newsgroups.py`); speed benchmark (5,940 headers/s at 40 ms delay); download speed A/B (R2 95.1 vs R3 102.4 MB/s); Chrome click-through (10/10 flows, 0 JS exceptions) & 3×50,000-post memory check (533 MB total private < 800 MB); Portable browser-isolation suite (9/10 in 10-run suite, 11/13 overall); **8-hour soak PASS** (`81ef6fa`: 692,200 requests, memory +0.5% over last 6 h, handles +0.0%, threads +0.5%, 20/20 connections, 0 refused, 3.0 GB peak preview disk, 0 search errors across 905 searches); and **real-provider trial PASS** (re-verified `bddba59`: 10-hop RAR lists 11 entries, repeat hits disk cache in 2–9 ms; trial folder deleted). See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** User approval to push `feature/newsgroups-release3` and publish Release 3 (`v3.7.35-dvortsis.3`).

- Memory run: `py -3.12 release/windows/soak-newsgroups.py --minutes 480`
- Sleep and wake stand-in: `py -3.12 release/windows/wake-newsgroups.py`
- Real-provider copy: `py -3.12 release/windows/provider-trial.py FOLDER`. Check that nothing is downloading first.
- The test group was chosen by the user and is kept out of the repo.

## Later notes

- The release check names version 3.7.35 in about ten places.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`
