# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phases 1 to 3, Checkpoints A and B, and the first part of the real-provider trial. See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** Phase 4: 8-hour run, upgrade test, Installer and Portable builds, release preparation.

- Memory run: `py -3.12 release/windows/soak-newsgroups.py --minutes 480`
- Real-provider copy: `py -3.12 release/windows/provider-trial.py FOLDER`. Check that nothing is downloading first.
- The test group was chosen by the user and is kept out of the repo.

## Later notes

- 5.1: `body_raw` counts toward the download speed limit, so previews need an option to skip it. `decode_raw_binary_article` rejects damaged data, so retry the same bytes with the old decoder.
- The release check names version 3.7.35 in about ten places.
- Real-provider test still to do: archives with real posts, and an hour of use.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`
