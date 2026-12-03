# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phases 1 to 3 and Checkpoint A. See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** Checkpoint B (2-hour memory run), then Phase 4.

- Memory run: `py -3.12 release/windows/soak-newsgroups.py --minutes 120`
- Delete permission for the seven `nd-bench` folders was given and used.
- Real-provider test group: chosen by the user, kept out of the repo.

## Later notes

- 5.1: `body_raw` counts toward the download speed limit, so previews need an option to skip it. `decode_raw_binary_article` rejects damaged data, so retry the same bytes with the old decoder.
- The release check names version 3.7.35 in about ten places.
- Real-provider test: waits for the user to add the provider in a test copy.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`
