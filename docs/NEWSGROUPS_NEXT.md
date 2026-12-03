# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phase 1, Checkpoint A, Phase 2 (2.1 to 2.5). See [the progress log](NEWSGROUPS_PROGRESS.md).


**Next:** Phase 3: 3.1 list window, 3.2 50,000-post pause and Continue, 3.3 connection budget, 3.4 page cache size limit, Checkpoint B.

## Later notes

- 5.1: `body_raw` counts toward the download speed limit, so previews need an option to skip it. `decode_raw_binary_article` rejects damaged data, so retry the same bytes with the old decoder.
- The release check names version 3.7.35 in about ten places.
- Real-provider test: waits for the user to add the provider in a test copy and choose groups.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`
