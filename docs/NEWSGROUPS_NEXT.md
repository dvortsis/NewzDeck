# Newsgroups work: where to resume

Release 3 (archives and extras) is on `feature/newsgroups-release3`, worked in `build/release3` (branched from Release 2 `feature/newsgroups-speed` `7c64a93`). The user allows publishing fork pre-releases and pushing fork branches as needed (2026-12-05); upstream gets pull requests only.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md). Since 2026-12-04 there are three releases: 1 stability (published as a fork pre-release, upstream PR #2 open), 2 speed (Phases 5 and 6, published as `v3.7.35-dvortsis.2`), 3 archives and extras (Phases 7 and 8, plus 6.2 compression, returning names one by one, and mid-scan search connection drops).

**Done:** All three planned releases are complete and published as fork pre-releases on `dvortsis/NewzDeck` — Release 1 stability (`v3.7.35-dvortsis.1`, upstream PR #2 open), Release 2 speed (`v3.7.35-dvortsis.2`), and Release 3 archives and extras (`v3.7.35-dvortsis.3`, tag at `a2a6581` on `feature/newsgroups-release3`, all 51 checks, 8-hour soak, real-provider trial, and Portable browser-isolation passed). See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** No implementation work remains on the plan. After Release 3 proves stable in daily use, optionally remove old backups/worktrees/build folders, retire one-release off-switches, or open upstream follow-up PRs if desired.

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
