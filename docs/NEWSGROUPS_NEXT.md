# Newsgroups work: where to resume

Release 2 (speed) is on `feature/newsgroups-speed`, worked in `build/speed`. The user allows publishing fork pre-releases and pushing fork branches as needed (2026-12-05); upstream gets pull requests only.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md). Since 2026-12-04 there are three releases: 1 stability (published as a fork pre-release, upstream PR #2 open), 2 speed (Phases 5 and 6), 3 archives and extras (Phases 7 and 8, plus 6.2 compression and returning names one by one).

**Done:** release 1; Phases 5 and 6 (6.2 moved to release 3, 6.4 skipped). The stability branch is merged into the speed branch. See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** release 2 checks are done (see the progress log). The user chose to keep 3.7.35 with fork tag `v3.7.35-dvortsis.2`, and asked for an 8-hour rerun on the final code first; it started 2026-12-05 at about 12:00. When it ends: record it, tag the last commit, and publish the files in `build/NewzDeck-3.7.35-speed-7eaf18c/publish` (renamed builds, checksums, draft notes) as a fork pre-release with `--latest=false`. The slow-page fix is also on `feature/newsgroups-stability` (156f941), pushed so PR #2 has it.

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
