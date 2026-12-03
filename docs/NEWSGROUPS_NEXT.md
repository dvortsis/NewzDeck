# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phase 1, Checkpoint A, 2.1, 2.2. See [the progress log](NEWSGROUPS_PROGRESS.md).

## Rest of Phase 2

| Step | What to do | Watch out for |
| --- | --- | --- |
| 2.3 (D5) | In `_serve_browse_articles`, apply saved names to copies of a cached page's posts when it is served (`_apply_cached_name_resolutions`). Then remove the page deletion in `article_name_resolution_api`. Save the name file at most every 10 s outside the locks, and on exit | Copy posts first, because other requests read the same ones. Build the file in small pieces so other work is not held up. Save on exit only if the data folder still exists |
| 2.4 (H2) | `_replace_browse_output`: check, rename without the lock, check again. Remember settings by file time for preview requests. Treat the download status as valid for 30 s in `_AccountCapacityLimiter._ceiling` only | Background previews keep the 3 s rule. An existing test requires it. Use a separate method, because tests replace `allows_speculative_connections` |
| 2.5 (D7) | Clear `_OVER_UNSUPPORTED` when a provider is saved, deleted or reconnected. Send group counter checks together over the pool. Read subjects as UTF-8, then Windows-1252 | One missing group must not stop the others. A dropped connection retries once, then stops |

Then continue with Phase 3: 3.1 list window, 3.2 50,000-post pause and Continue, 3.3 connection budget, 3.4 page cache size limit, Checkpoint B.

## Later notes

- 5.1: `body_raw` counts toward the download speed limit, so previews need an option to skip it. `decode_raw_binary_article` rejects damaged data, so retry the same bytes with the old decoder.
- The release check names version 3.7.35 in about ten places.
- Real-provider test: waits for the user to add the provider in a test copy and choose groups.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`
