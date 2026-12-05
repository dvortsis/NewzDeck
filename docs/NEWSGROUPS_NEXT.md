# Newsgroups work: where to resume

Branch `feature/newsgroups-stability`. Local commits only. Never push without the user's approval.

Approved plan: [NEWSGROUPS_PLAN.md](NEWSGROUPS_PLAN.md).

**Done:** Phases 1 to 3, Checkpoints A and B, the upgrade check, both builds, the download speed check, and the release notes and page tag. Step 5.1 is done on `feature/newsgroups-speed` (code copy in `build/speed`). See [the progress log](NEWSGROUPS_PROGRESS.md).

**Next:** ask the user to publish the builds in `build/NewzDeck-3.7.35-newsgroups-8e2f988`. The 8-hour run passed. Tell them a real sleep was not tested, and that the 8-hour run used the code just before the two thumbnail fixes. The user approves publishing. Speed work continues on `feature/newsgroups-speed` (in `build/speed`): steps 5.2 to 5.4 and part of 5.6 are done; next is 5.5 (videos).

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
