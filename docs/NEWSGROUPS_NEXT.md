# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phase 1, Checkpoint A, Phase 2, 3.1, 3.2, 3.4. See [the progress log](NEWSGROUPS_PROGRESS.md).


**Next:** 3.3 connection budget, then Checkpoint B (2-hour memory run).

## Later notes

- 5.1: `body_raw` counts toward the download speed limit, so previews need an option to skip it. `decode_raw_binary_article` rejects damaged data, so retry the same bytes with the old decoder.
- The release check names version 3.7.35 in about ten places.
- Real-provider test: waits for the user to add the provider in a test copy and choose groups.

## Commands

- All checks: `py -3.12 release/windows/run-release-checks.py --jobs 6`
- Area tests: `py -3.12 release/windows/validate-newsgroups-stability.py`
- Speed: `py -3.12 release/windows/benchmark-newsgroups.py`

## Notes for 3.3 (connection budget)

- Today only previews pass through `_ACCOUNT_CAPACITY` (in `run_preview_task`).
- Not counted yet: the header pool, name lookup, archive probes, unknown-file checks, the extra preview lanes in `_assemble_segments_parallel`, group search, archive contents, missing-part checks and the group list. Find them with `grep -n "NntpClient(" src/app/server.py`.
- Leave out: the Settings connection tests and provider reconnect.
- **Deadlock risk:** work that already holds a slot may only *try* for another, never wait. The extra preview lanes run inside a preview that holds a slot.
- Idle pooled connections count too, so close them when a slot is needed.
- Keep one slot for clicks. An account with one connection must still work.
- Test: an account with 3 connections, with browsing, thumbnails, names, archives and search at once. The fake provider's `peak` must stay at 3 or less, and nothing may hang.
