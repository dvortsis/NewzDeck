# Newsgroups work: where to resume

Release 3 (archives and extras) is on `feature/newsgroups-release3`, worked in `build/release3` (branched from Release 2 `feature/newsgroups-speed` `7c64a93`). The user allows publishing fork pre-releases and pushing fork branches as needed (2026-12-05); upstream gets pull requests only.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md). Since 2026-12-04 there are three releases: 1 stability (published as a fork pre-release, upstream PR #2 open), 2 speed (Phases 5 and 6, published as `v3.7.35-dvortsis.2`), 3 archives and extras (Phases 7 and 8, plus 6.2 compression, returning names one by one, and mid-scan search connection drops).

**Done:** release 1; release 2; Phase 7 complete (7.1 A4, 7.2 A1, 7.3 A2/A3, 7.4 A5/A6); Release 3 carry-overs complete (mid-scan search connection drop recovery, 6.2 D3 header compression, 6.3 D6 streaming found names one by one); Phase 8 feature work complete (8.1 F4 local header index improvements, 8.2 F3 incremental search grouping & search resume, and all 6 F5 features: 8.3a automatic backup thumbnail provider, 8.3b jump to a date, 8.3c new-since-last-visit & resume after restart, 8.3d live browse status, 8.3e background watch for favorites) on `feature/newsgroups-release3` (all 51 release checks pass). See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** Run full Release 3 verification (sleep/wake, benchmarks, profile upgrade check, release notes & page tag, Installer & Portable builds, Portable 10 runs, Chrome click-through, 8-hour soak, and optional real-provider trial), then ask the user for publishing approval.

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
