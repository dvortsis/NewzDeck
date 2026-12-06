# Newsgroups work: where to resume

Release 3 (archives and extras) is on `feature/newsgroups-release3`, worked in `build/release3` (branched from Release 2 `feature/newsgroups-speed` `7c64a93`). The user allows publishing fork pre-releases and pushing fork branches as needed (2026-12-05); upstream gets pull requests only.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md). Since 2026-12-04 there are three releases: 1 stability (published as a fork pre-release, upstream PR #2 open), 2 speed (Phases 5 and 6, published as `v3.7.35-dvortsis.2`), 3 archives and extras (Phases 7 and 8, plus 6.2 compression, returning names one by one, and mid-scan search connection drops).

**Done:** release 1; release 2; Phase 7 complete (steps 7.1 A4, 7.2 A1, 7.3 A2/A3, 7.4 A5/A6) on `feature/newsgroups-release3` (34/34 new archive tests, all 51 release checks pass). See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** Release 3 carry-overs (mid-scan search connection drop fix, 6.2 compression, 6.3 returning names one by one) and Phase 8 (F4 index improvements, F3 search resume & incremental grouping, F5 new features — confirm UI choices with the user first — followed by full Release 3 verification: 8-hour soak, upgrade check, Installer & Portable builds, Portable 10 runs, Chrome click-through, sleep/wake).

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
