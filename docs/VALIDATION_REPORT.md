# NewzDeck stabilization validation report

## Phase 0 checkout and test environment

- Audit date November 30, 2026. Source version `3.7.34`, baseline commit `770c038`, and release-source commit `e5dffc1` (`v3.7.34`). Local `main` and the recorded `origin/main` started at the same commit with a clean worktree. Remote `origin` points to `https://github.com/newzdeckadmin/NewzDeck`. The audit work is on `feature/newzdeck-stability-portable`. [Upstream repository](https://github.com/newzdeckadmin/NewzDeck)
- Windows x64, PowerShell, CPython 3.14 via `py`, and Node `v26.13.1`. The production build pins CPython 3.12.10, Go 1.23.2, SABCTools 9.6.3 and Inno Setup 7.1.0. Go, Python 3.12 and the packaged Portable ZIP were unavailable locally. The source build and release checks require the pinned toolchain. See [Windows build instructions](../release/windows/README.md) and the [release workflow](../.github/workflows/publish-release-trigger.yml).
- No checkout `AGENTS.md` was found. The session instructions supplied by the user apply. The repo’s source and notices declare GPL-3.0-only for original NewzDeck code and separate licenses for third-party components. See [license scope](../LICENSE_SCOPE.md), [license](../LICENSE), and [third-party notices](../THIRD_PARTY_NOTICES.md).
- Production source, release triggers and workflows were untouched. The Phase 0 artifacts are this report, [the implementation plan](IMPROVEMENT_PLAN.md), and the three source probes in `release/windows` listed below. The fixture suite used synthetic provider, group and content data without private configuration or credentials.

## Reproduction and regression results

| Check | Result |
| --- | --- |
| Unconfigured group after a group set to Oldest / All Posts / 1,000 headers | Actual frontend functions retained those three values. Binary package sort reset to Newest. |
| Two clients write the same group preference | Real HTTP handler accepted an older group map after a newer save. The older map restored Oldest during an unrelated thumbnail setting change. |
| Settings file deleted or corrupted while a client still has a snapshot | An actual HTTP GET returned defaults. A stale POST recreated the group preference in both cases. |
| Oldest first page with low 501 and high 10,500 | Real HTTP/NNTP handlers requested `OVER 10171-10500`, including overlap, and reported logical page `10201–10500`. |
| Same provider, two browser owners | Registering owner B caused the existing media cancellation check to reject owner A. |
| Client disconnect and session supersession during a blocked `OVER` | The fixture held the provider response for 250 ms after disconnect. The superseded server request continued and cached the page after release, measured 263 ms after disconnect in the recorded run. This is a lower-bound demonstration of continued work. |
| Empty sentinel with no scrolling | The VM used the real observer and next-page functions with deterministic intersecting callbacks. It requested every remaining page. This is an observer/control-flow reproduction with a stubbed page loader. |
| Duplicate records and sequential collections | Re-merging 300 duplicate message IDs kept the article count unchanged. Reappending 300 duplicate set members left all set member counts and membership keys unchanged. |
| Release-workflow regression script invocations | 38 passed, zero failed under the available Python and Node runtimes. The suite includes search cancellation, multipart/video reconstruction, media-set classification, thumbnail lifecycle, and installed SAB preservation logic. This is the source regression suite, separate from native Windows packaging, Setup and protected runtime gates. |
| Archived settings reliability check | `validate-v3669-regressions.py` reached its pinned `3.7.0` application-version assertion and stopped on this `3.7.34` checkout. It is outside the current workflow’s 38-script baseline. Its settings-specific source assertions ran before that assertion. |

The cross-provider persistence race and missing cancellation checks in progressive workers were traced in source. The uninstall/relaunch sequence, restart settings conflict behavior, locked settings under live browser activity and native package coexistence remain unverified scenarios and have explicit later acceptance coverage.

## Baseline benchmarks

### Python overview parsing

Actual parser, decoding and media/multipart detection from `server.py`. Three warmed runs per size, median time in 300-header batches. The fixture mixes sequential filenames, repeated promotional subjects, archives, RFC 2047 names, malformed rows and incomplete metadata. Fixture generation, networking, grouping, JSON serialization and rendering are outside this timed stage. Peak working set measures the whole Python process, including AST loading, and the benchmark discards each parsed batch before advancing.

| Input headers | Parsed headers | First batch median | Total parse median | Input headers/sec | Peak working set |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 9,900 | 5.02 ms | 0.172 s | 58,282 | 118.22 MiB |
| 100,000 | 99,000 | 6.13 ms | 1.683 s | 59,404 | 117.87 MiB |
| 1,000,000 | 990,000 | 5.03 ms | 20.668 s | 48,384 | 119.09 MiB |

### JavaScript browsing and image-set grouping

One run per size in a fresh Node process. Production sort, merge, observer and grouping functions run against synthetic collections of up to 500 images per set with date inversions, malformed dates and repeated subjects. The 300-duplicate append figures represent the index or merge step only. The main grouped gallery append also filters loaded results and checks existing group members. Stage times are synchronous, so the sort stage alone gives a lower bound on UI main-thread blocking for equivalent browser data. RSS includes fixture data, test allocations and VM overhead.

| Loaded headers | Sort first 300 | Sort loaded, Oldest | Merge 300 duplicates | Group full | Group append 300 duplicates | Peak RSS | Automatic pages after first |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 2.76 ms | 110.61 ms | 9.15 ms | 104.11 ms | 2.38 ms | 78.6 MiB | 33 |
| 100,000 | 3.27 ms | 1,432.05 ms | 81.14 ms | 869.99 ms | 2.20 ms | 186.7 MiB | 333 |
| 1,000,000 | 1.56 ms | 8,463.11 ms | 1,048.01 ms | 9,174.26 ms | 4.49 ms | 839.9 MiB | 3,333 |

The existing gallery gate enabled compaction only for Newest. Tests exercised all seven current sort values. Oldest and five other sorts bypassed it. Final comparison will use these same harnesses and repeat benchmarks in the pinned release environment. The production classifier is absent, so spam overhead and error rates become Phase 4 measurements.

### Browser gallery layout and DOM

Headless Chrome `158.0.8127.37` rendered the shipped gallery/card functions and stylesheet with a dedicated temporary profile. The fixture replaced thumbnail and event-wiring hooks with stubs. Time is a single observation per row, from entering the gallery renderer to forcing layout of the first card. Newest renders first at each size and the first 300-card result includes cold layout. Element counts exclude the fixture container. The bottom count follows one call to the existing compactor, matching one processing pass.

| Gallery input | Sort | Synchronous render and first-card layout | Live cards at top | Elements at top | Live cards after bottom compaction |
| ---: | --- | ---: | ---: | ---: | ---: |
| 300 | Newest | 120.2 ms | 300 | 3,601 | 300 |
| 300 | Oldest | 47.8 ms | 300 | 3,601 | 300 |
| 2,000 | Newest | 322.3 ms | 2,000 | 24,001 | 1,820 |
| 2,000 | Oldest | 353.6 ms | 2,000 | 24,001 | 2,000 |
| 10,000 | Newest | 2,011.7 ms | 10,000 | 120,001 | 9,820 |
| 10,000 | Oldest | 2,755.8 ms | 10,000 | 120,001 | 10,000 |

End-to-end network-to-paint, input latency during natural scrolling, and thumbnail requests under actual visible demand remain for the integrated browser benchmark. No native Windows package ran in this browser fixture.

## Portable storage audit

The loopback probe imported the unmodified backend from a disposable working directory containing spaces and Unicode and supplied synthetic AppData/default download paths. It observed the external storage paths below. The Go launcher, browser, service and bundled tools were not part of that source probe.

| Area | Current evidence | Classification |
| --- | --- | --- |
| Settings, providers, saved state, caches, logs and port file | Launcher uses `%LOCALAPPDATA%\NewzDeck`, or system temp when AppData is absent. Backend storage, caches and legacy migration follow the shared root. Synthetic startup created cache directories in simulated AppData and moved a fake legacy tree into NewzDeck. | Application-controlled. Outside the intended portable root. |
| Completed output and fragments | Launcher passes `%USERPROFILE%\Downloads\NewzDeck`; Python creates it. The runtime also honors the saved absolute folder. The simulated external default directory was created. | Application-controlled. Outside the intended portable root by default. |
| Launch and browser state | Launcher uses a shared mutex and shared port scan. Health shape/version drives reuse and the Chrome/Edge command has no `--user-data-dir`. Browser/tab storage can be shared when the localhost origin is shared. The default-browser fallback also lacks profile isolation. | Source-confirmed configuration. Exact external writes and cross-instance attachment pending runtime validation. |
| SAB, thumbnails, previews and post-processing | Existing state roots are parameterized, but the launcher gives children shared storage and does not set process-scoped temporary paths. SAB records some absolute config/download paths and writes private admin and recovery state. UnRAR may run an external installer. | Source-confirmed path exposure. Concrete child write locations and relocation behavior pending trace. |
| Downloads destination, watch folders, backups and library imports | Existing application features accept or derive paths and can write/copy outside the portable tree. | Automatic external writes would violate isolation. Explicit user-requested exports or copies are allowed. Trace each retained path. |
| Updates, service, tray and integration | Setup updater launches an installer. Service and tray commands can register a service or set Windows Run entries. They lack a portable edition guard. | Application-controlled when invoked. Disable or use a validated portable equivalent. |
| Credentials | Windows provider secrets use user-/machine-scope DPAPI. SAB has a separate provider/configuration storage boundary. | Portability limitation confirmed by implementation. Audit downstream on-disk secrets and a portable protection mechanism. [Microsoft CryptProtectData](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) |
| Windows and browser runtime artifacts | OS/security software may log launch activity, maintain journals or caches, or create crash/paging artifacts. | Identify the originating process and stack before labeling an artifact unavoidable. |

**Portable isolation is unverified.** Procmon was unavailable on this workstation. WPR is installed and lists a `FileIO` profile. There was no package or elevated trace in Phase 0. The portable approval criterion is an independent process-tree capture after implementation. [Microsoft Process Monitor documentation](https://learn.microsoft.com/en-us/sysinternals/downloads/procmon)

### Phase 2 trace procedure

Use a disposable Windows account or VM, a pinned build of the Portable ZIP, and a loopback NNTP fixture with synthetic downloadable image/video data. Store the trace outside the portable roots as an investigator-controlled output. Start an elevated Procmon capture before first launch and use its process tree to identify the launcher, Python, every Chromium child, SABnzbd, and native helpers. Include successful write/create/rename/delete, registry and process-start events. Preserve the unfiltered `.PML`, then export a filtered table with operation, process, parent, normalized destination, and classification. Check both successful writes and denied attempts, including redirected or reparse-point destinations.

Exercise first launch, provider configuration, browsing, sort/filter changes, thumbnail generation, image/video previews, completed and interrupted downloads, shutdown, restart and relocation. Run two portable roots alongside the installed edition and test no collisions, plus space/Unicode and an unwritable-root attempt. Cover external export separately. Resolve application-controlled violations before declaring isolation verified. Record environmental and third-party artifacts with evidence and keep unexplained events open.

## Reproduction commands

Run the historical benchmark commands from the repository root at `aeabc2d`, which contains the Phase 0 probes and renderer. Each benchmark process prints machine-readable results. The loopback probe may produce an expected Windows connection-aborted diagnostic from the intentionally disconnected HTTP client.

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
py -3.14 release/windows/probe-stability-baseline.py
foreach ($n in 10000, 100000, 1000000) {
    py -3.14 release/windows/benchmark-stability-baseline.py $n
    if ($LASTEXITCODE -ne 0) { throw "Python benchmark failed for $n" }
    node release/windows/benchmark-browser-baseline.js $n
    if ($LASTEXITCODE -ne 0) { throw "Node benchmark failed for $n" }
}

$env:NEWZDECK_BENCH_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node release/windows/benchmark-browser-baseline.js --dom
if ($LASTEXITCODE -ne 0) { throw 'Browser DOM benchmark failed' }

$tests = Select-String '.github/workflows/publish-release-trigger.yml' `
    -Pattern '^\s+(python|node) release/windows/validate[^ ]+\.(py|js)$'
foreach ($test in $tests) {
    $runner, $script = $test.Line.Trim().Split(' ')
    if ($runner -eq 'python') { py -3.14 $script }
    else { node $script }
    if ($LASTEXITCODE -ne 0) { throw "Regression failed in $script" }
}

node --check src/app/static/app.js
node --check release/windows/benchmark-browser-baseline.js
git diff --check
git status --short --branch
```

The host sandbox blocked headless Chrome’s GPU subprocess before rendering. The recorded browser run used the authorized local process execution path with an isolated temporary profile and normal Chrome sandboxing.

## Phase 2 portable isolation

The Phase 2 candidate was built locally on Windows with Go 1.23.2, CPython 3.12.10 and Inno Setup 7.1.0. The checksum-verified v3.7.34 release supplied SABCTools 9.6.3 for the local build. The CP312 yEnc, CRC and concurrency validator passed. The ZIP contained the root `NewzDeck.portable` marker, and the Setup compiler omitted it from the payload. Setup was compiled without installing it on the workstation.

All 38 release-workflow source regression invocations passed. The new loopback validator exercised an installed-mode backend alongside two portable roots, a copied port record and port collision, duplicate backend startup, generation-scoped shutdown, a stable port after clean restart, and location changes with spaces and Unicode. It also checked that portable startup leaves installed legacy data alone, rejects external, blocked and hard-linked storage paths, and preserves settings when the target file is locked. The download fixture verified authenticated transfer, completed history after relocation, restart of an interrupted transfer, and clean stop and resume after re-entering the session password.

The locally built ZIP started in Edge and Chrome app mode from separate temporary packages. Both windows produced desktop heartbeats and used their package-local profiles with the sync-disable flag. Each package retrieved and served a synthetic NNTP image, generated a WIC thumbnail under `storage/thumbnail-cache`, and rejected direct invocation of its service and tray helpers.

The pinned SABnzbd Windows binary writes its API URL and key to a shared registry entry and removes that entry at shutdown. The portable candidate uses NewzDeck’s in-process download engine. The Windows Setup edition continues using SABnzbd. [SABnzbd startup](https://github.com/sabnzbd/sabnzbd/blob/5.1.3/SABnzbd.py), [SABnzbd registry implementation](https://github.com/sabnzbd/sabnzbd/blob/5.1.3/sabnzbd/utils/apireg.py)

The independent process-tree file and registry audit remains open. The workstation account could not access an isolated Hyper-V guest or run an administrator-level capture. Optional FFmpeg, PAR2 and archive utilities still require coverage in that audit. Portable credentials are session-only. Persistent credential storage and the Windows installer integration smoke run remain separate release checks.

## Phase 3 gallery and Image Sets

Chrome `158.0.8127.37` exercised the production DOM, controls, thumbnail scheduler and viewer with synthetic header and image responses. The 1,200 × 650 px gallery with 10,000 loaded results mounted **30 cards at the top and 28 at the bottom** for all seven sorts. Phase 0 mounted 10,000 at the top. The Related Media pane mounted **12 cards** at either end of 1,200 sets. A narrower 100,000-header gallery reached its first and last cards and restored a middle item to its requested offset after the scrollbar exceeded the browser layout budget.

| Loaded headers | Sort | Phase 0 render and layout | Phase 3 render and layout |
| ---: | --- | ---: | ---: |
| 300 | Newest | 120.2 ms | 66.1–66.6 ms |
| 300 | Oldest | 47.8 ms | 9.8–10.0 ms |
| 2,000 | Newest | 322.3 ms | 11.7–12.4 ms |
| 2,000 | Oldest | 353.6 ms | 10.0–10.1 ms |
| 10,000 | Newest | 2,011.7 ms | 18.3–19.8 ms |
| 10,000 | Oldest | 2,755.8 ms | 13.8–15.0 ms |

The table reports synchronous render and first-card layout. Phase 0 isolated the renderer and stubbed thumbnail and event wiring. Two Phase 3 runs exercised the production render path and thumbnail scheduler against a mock provider. They issued 31–34 image thumbnail requests over the interaction sequence and peaked at five concurrent requests. An Arrow Down event that moved to an unmounted row took 6.8–8.0 ms in the handler and 27.3–28.8 ms to the next animation frame. The fixture document reported first contentful paint at 336–348 ms and 65–78 MiB of JavaScript heap after the 100,000-header scenario.

| Loaded headers | Original → Phase 3 sort of unsorted records | Original → Phase 3 reverse date order | Append 300 duplicate records | Append 300 records at the tail | Peak Node RSS |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100,000 | 336 → 155 ms | 83 → 60 ms | 0.23 ms | 0.92 ms | 147 MiB |
| 1,000,000 | 5,016 → 2,813 ms | 509 → 563 ms | 0.19 ms | 6.97 ms | 510 MiB |

The Node fixture compares both sort implementations on equal input orders. It measures appends after building the loaded-article index. The reverse-date case at one million headers was slower in this run. A page that changes ordering still requires reindexing, and the browser retains loaded article records so earlier content and selection can be restored. The one-million-header RSS figure covers the Node process. The browser figure measures JavaScript heap.

The 38 existing release-workflow source validators passed. The Phase 3 fixture covered selected items and viewer return after remount, duplicate overlap, updated article identity, set promotion and demotion, and membership changes after filename resolution. The measurements use synthetic data, with live NNTP network-to-paint timing and packaged Windows release verification still open.

```powershell
node release/windows/validate-browse-stability.js 100000
node release/windows/validate-browse-stability.js 1000000
$env:NEWZDECK_BENCH_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node release/windows/validate-browse-stability.js --browser
```

## Phase 4 header-only spam filtering

The Newsgroup Browser and Entire Newsgroup Search score the headers in each response. The filter defaults to Off and saves the selected sensitivity in application settings. Show Filtered Results restores flagged posts in the loaded page or continuous browse session. Its count covers all loaded posts at the current sensitivity, including posts excluded by another view control. Posting patterns can raise confidence only when the subject already contains both promotional wording and a domain. Burst evidence is limited to the current response and can miss campaigns split across pages.

The fixed synthetic regression set contains 29 legitimate and 16 spam records. The legitimate cases include sequential image collections from one poster, similarly sized multipart posts, quoted material and replies. At Low, Medium and High sensitivity the classifier flagged 6, 12 and 14 of the 16 spam records, respectively, and zero legitimate records. This fixture measures regression behavior. Accuracy on live newsgroups remains unverified.

The loopback HTTP and NNTP fixture preserved every article and the original paging metadata. It recorded the same OVER range with and without classification, zero provider commands on cached browse and search-result reads, and zero HEAD, ARTICLE or BODY commands. Headless Chrome verified sensitivity persistence, loaded-page counts, reversal, append, local and entire-group search, gallery and Related Media behavior, and manual paging when the filter empties a view. The independent Phase 3 Chrome regression still mounted 30 cards at the top and 28 at the bottom for all seven sorts at 10,000 headers.

On the pinned CPython 3.12.10 runtime, 500 runs of the mixed Phase 0 fixture measured a median of 7.98 ms for parsing and 0.75 ms for classification per 300-header batch. Classification added 9.4% relative to parse time in this fixture. The benchmark isolates CPU work from network and rendering.

All 40 existing Python and JavaScript release-workflow source checks and the three Go source smoke builds passed. The local Portable ZIP passed its CRC and payload checks, and the classifier's SHA-256 matched the packaged source manifest. The same payload compiled into Windows Setup. The Phase 1 browse stability gates and the independent Windows file and registry audit remain open.

```powershell
python release/windows/validate-spam-filter.py
$env:NEWZDECK_BENCH_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node release/windows/validate-spam-filter-ui.js
```

## Phase 5 release validation

The Windows release workflow now runs the Portable source isolation fixture, browse model and Chrome viewport fixtures, and Python and Chrome spam-filter fixtures before the build. The ZIP check validates the edition marker and compares the shipped `portable_runtime.py` and `spam_filter.py` with the checkout and `SOURCE_MANIFEST.json`. The clean and upgrade Setup smoke runs check that both modules are present and the Portable marker is absent. [Windows release workflow](../.github/workflows/publish-release-trigger.yml)

| Check | November 30, 2026 result |
| --- | --- |
| Source and browser regression | All 43 validator invocations and three Go source smoke builds passed locally with CPython 3.12.10, Go 1.23.2, Node 26.13.1 and Chrome 158.0.8127.37. Both browser fixtures passed in disposable profiles after running outside the workstation's process sandbox with Chrome sandboxing enabled. |
| Portable build evidence | The ZIP from `79f6002` passed CRC, payload and SHA-256 manifest checks. Three altered copies were rejected for a bad marker, changed module bytes and a mismatched manifest hash. SABCTools 9.6.3 passed the CP312 yEnc, CRC and concurrency checks against the extracted payload. |
| Native Portable smoke | The ZIP launched in both Edge and Chrome with separate profiles and ports. The test verified backend heartbeats, a preview and WIC thumbnail from synthetic NNTP data, and rejection of direct Portable service and tray startup. The source fixture also passed the installed-backend coexistence, relocation, locked-path and interrupted-download cases described under Phase 2. |
| Setup build | Inno Setup 7.1.0 compiled the validated payload with both modules and excluded the Portable marker. The final artifact checksum checks passed. |

At 10,000 headers in the reference gallery fixture, live cards went from 10,000 in Phase 0 to 30 at the top and 28 at the bottom across all seven tested sorts. Synchronous render and first-card layout went from 2,011.7 to 20.3 ms for Newest and from 2,755.8 to 13.4 ms for Oldest. The candidate peaked at five concurrent thumbnail requests and reached the next animation frame 29.2 ms after the keyboard input. These are synthetic browser measurements using the fixture paths described in Phase 3.

| Loaded headers | Original sort | Candidate sort | Candidate duplicate append | Candidate tail append | Candidate peak Node RSS |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100,000 | 329 ms | 140 ms | 0.23 ms | 0.95 ms | 148 MiB |
| 1,000,000 | 4,897 ms | 2,672 ms | 0.27 ms | 9.96 ms | 509 MiB |

The table compares unsorted input in the same Node fixture. With reverse-date input at one million headers, candidate sort took 746 ms against 631 ms for the original. The append figures cover 300 headers after the index has been built.

The Phase 0 parser harness ran against `aeabc2d` and `79f6002` on CPython 3.12.10, with three runs per size. The candidate parsed the same 9,900, 99,000 and 990,000 records. Median first-batch times were 5.94, 5.27 and 6.40 ms for the candidate and 6.61, 12.30 and 7.63 ms for the baseline. The harness loaded identical parser definitions from both commits. The timing spread illustrates run-to-run variation in this CPU-only check.

The spam fixture again flagged zero of 29 legitimate records and 6, 12 and 14 of 16 spam records at Low, Medium and High. The loopback provider recorded no additional commands and no body reads. Median classification took 0.54 ms per 300-header batch against 5.65 ms for parsing in the 500-run fixture, a 9.5% overhead relative to parsing.

### Remaining release gates

- **Phase 1 browse stability.** Re-running the loopback probe on `79f6002` reproduced stale settings overwrite and restoration after deletion or corruption, same-provider tab cancellation interference, and Oldest page one still requesting `OVER 10171-10500` from a group beginning at 501. The cancelled request cached its page 272 ms after client disconnect, including the fixture's deliberate 250 ms provider hold. With the filter Off, the simulated always-visible empty sentinel requested all 3,333 successor pages again.
- **Independent Windows Portable audit.** This workstation ran with a medium-integrity token and denied access to Hyper-V. The independent elevated file and registry capture remains pending, including concurrent installed and portable runs and FFmpeg, PAR2 and archive helper paths. Use the [trace procedure above](#phase-2-trace-procedure) on a disposable Windows target and retain the process-tree evidence.
- **Hosted release run.** Clean Setup install and upgrade execution remain pending on a disposable Windows runner. The updated hosted job has yet to run.

## Phase 6 browse stability and Windows validation

The Windows release workflow now runs a loopback browse validator alongside the Chrome regression. Both use synthetic data. The preference tests covered concurrent changes to distinct fields, rejection of a stale change to the same field, group reset with read history and bookmarks preserved, and an old snapshot after file deletion, corruption or an epoch reset. They also exercised recovery from transient replacement contention. The Portable source fixture covered a file that stayed locked through the retry window.

| Browse check | Result |
| --- | --- |
| First retained range | Oldest selected logical headers 501–800 and requested `OVER 501-830` with overlap. Newest selected 10,201–10,500 and requested `OVER 10171-10500`. A multipart image crossing the split appeared once on its anchor page. |
| Same-provider tab isolation | Starting and cancelling another browser owner left the first owner's requests usable. Chrome also verified that switching providers saved a sort change under the outgoing provider and that a late session registration issued no header request. |
| Blocked NNTP sockets | In the final loopback run, Stop closed the foreground socket in 31.5 ms, supersession in 9.6 ms, and HTTP disconnect in 43.9 ms. Supersession closed the background discovery socket in 10.0 ms. Stop closed the preview and filename probe BODY sockets in 15.1 ms and 30.5 ms. The unfinished responses produced no completed cache entry. |
| Stationary sentinel in a million-position group | Chrome requested three automatic successor pages with continuing results and one for each empty, repeated-cursor, provider-failure and header-budget case. Manual paging remained usable after repeated cursors and provider failure. The Phase 0 empty sentinel requested 3,333 successors. |
| Gallery and malformed dates | At 10,000 loaded posts, Chrome mounted 30 at the top and 28 at the bottom across all seven sort modes. Undated posts follow dated posts in either date sort and use article number to order within the undated group. |

In the Node fixture, cold sorting went from 356 to 179 ms at 100,000 records and from 5,587 to 3,430 ms at one million. A 300-record tail append took 1.1 and 12.8 ms after the index was built. The 100,000-record reverse-date comparison took 89 ms against 35 ms for the original sort. The one-million-record reverse-date results were 552 and 558 ms, respectively. These timings come from a single run per size with synthetic input.

All 44 release-workflow source and browser validator invocations and three Go smoke builds passed locally. The rebuilt ZIP passed CRC, edition marker, source hash and SABCTools runtime checks. Inno Setup compiled the candidate and both artifact checksums matched. The ZIP also passed the native launcher fixture in Edge and Chrome with separate profiles and ports, synthetic NNTP preview and WIC thumbnail generation, and Portable service and tray guards.

```powershell
python release/windows/validate-browse-stability.py
node release/windows/validate-browse-stability.js
$env:NEWZDECK_BENCH_BROWSER = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node release/windows/validate-browse-stability.js --browser
```

The elevated Portable file and registry capture and the clean-install and upgrade runs remain open. Hyper-V access was denied under the workstation account and Windows Sandbox was unavailable. The hosted workflow uses the production release trigger. The [Portable trace procedure](#phase-2-trace-procedure) and [Setup workflow smoke step](../.github/workflows/publish-release-trigger.yml) define the checks for a disposable Windows system.

## Bugbot audit follow-up

| Area | Fix and regression evidence |
| --- | --- |
| Portable storage and backup | Only defined path fields are translated. The relocation fixture preserved a path-like subject and poster, restored an Automation library backup into the moved package, and recovered a journaled hard-link pair left by an interrupted download promotion. |
| Completed downloads | Portable uses an atomic Windows rename for new flat promotions. Native and SAB recovery consult the saved plan after staging disappears, and the finalizer rejects Windows reparse points in the staging tree. The flat-output fixture checked no-overwrite behavior and interrupted promotion. |
| SAB handoff and Watch Folder | A pending ticket cannot be cancelled while SAB may be receiving it. An interrupted handoff retains its uncertainty, and the per-attempt NZB is removed after failure. A Watch Folder import that cannot archive its source keeps a cleanup record. The failure-injection fixture verified retry after restart and import of a replacement with the same name. |
| Browser | Chrome verified that a group reopened during a save keeps its pending edit, that content filtering retains entire-newsgroup search results, and that exiting search applies the selected browse direction. Search polling ignores responses from a previous job. |
| Windows startup and release | The launcher reports a missing browser heartbeat, validates hard links in the browser profile, and excludes Portable windows from installed taskbar branding. The release tag step passed against a disposable Git remote for a missing tag, a matching annotated tag and a conflicting tag. |

All 45 release-workflow source and browser validators and three Go smoke builds passed. The rebuilt Portable ZIP passed the native Edge and Chrome launcher, NNTP preview and WIC thumbnail smoke tests. Setup compiled, and payload source hashes and artifact checksums matched. The Windows thumbnail helper still reports two `go vet` warnings for its existing COM pointer conversions. The hosted Setup and elevated Portable trace gates remain open.

## Browse feature plan reassessment

The working tree based on `1bfcfba` passed `node release/windows/validate-browse-stability.js 100000` with Node 26.13.1 and `python release/windows/validate-browse-stability.py` with Python 3.15.2 on Windows. The synthetic model exercises the current ordering and append logic. The loopback fixture exercises settings revisions, directional paging, multipart overlap, and cancellation of NNTP work. These checks establish a starting point for extending those paths in place. Browser paint, native launch and privacy mode, the two recovery engines, and live provider behavior require their own evidence. The local runtime versions make these planning checks distinct from the pinned release gates.

The [delivery order](BROWSE_FEATURE_PLAN.md#delivery-order-and-dependencies) now puts Photo Sets and cache correctness before speculative loading, starts desktop launch verification early, and keeps archive inspection usable with partial metadata. The next measurements cover the first visible viewer image, idle gallery warming and jump latency, and download contention. For browser-dependent work, verify the mode and window handoff before relying on them in the Easynews journey.

## Browse feature implementation audit

The December 1, 2026 review compared the plan with the current Windows working tree based on `1bfcfba`. It identified gaps between source implementation, fixture coverage, and packaged behavior. The [updated plan](BROWSE_FEATURE_PLAN.md) makes those states explicit and keeps `alt.binaries.pictures.movie-posters` as the working example. The latest checks used synthetic data with Node 26.13.1 and Python 3.15.2.

| Area | Current evidence | Open check or implementation |
| --- | --- | --- |
| Portable title and tabs | The Portable UI and document title use the edition flag. Chrome verified keyboard menu focus, bulk close preserving the active tab, single-tab reopen, and Undo restoring the remaining tabs in order. The settings loopback rejects a stale tab snapshot. | Verify title and focus in native windows, tab position across a reload, and restoration beyond the first page. |
| Browser choice and storage | Settings and the launcher honor Chrome, Firefox and Edge and default to private browsing. Native Portable tests proved private-session isolation, regular-session persistence, and a window-specific replacement acknowledgement while the old window and backend were still live. Chrome also exercised Browse with browser storage blocked. | Verify Installed and service-hosted windows, user-facing close behavior after navigation, handoff with an active download, the mandatory policy cases, and app cache clearing separately from browser cache expiry. |
| Archives | Chrome verified that a possible gap stays visible, a confirmed missing part is hidden by default, and the toggle reveals it. Loopback recovered a filename from a synthetic ZIP prefix and blocked a body probe when the article and Message-ID disagreed. The reader counts the BODY status against its application read limit. | Verify RAR and 7z samples and incomplete, malformed, and encrypted cases. Measure provider traffic and buffering for slow replies. Exercise missing-part expiry, stable grouping across appends, and search coverage. |
| Recovery and Easynews | Loopback `STAT` checks distinguish present, absent and transient failure without issuing a BODY. Archive recovery scans bounded provider-local ranges and compares an imported NZB against loaded Message-IDs. The Portable engine recovered a missing segment from a recovery-only provider and assembled the verified output. Chrome exercised the optional Easynews web dialog, the isolated launch request, and its explicit fallback. | Exercise Installed SAB recovery, shared account limits in both engines, and queue behavior across restart. Verify the native external browser launch and full browser-to-NZB journey with an authorized Easynews subscription. |
| Reconnect | The loopback endpoint connected successfully to the selected provider and group. The Browse model and socket-cancellation checks passed. | Verify superseded connections, a different preview provider, credentials recovery, and active downloads in both engines. |
| Photos and thumbnails | Grouping tests passed for the positive sequences and the three reproduced false merges. The gallery lifecycle check and middle-segment thumbnail identity regression passed. The latest fixture also verified that a foreground preview cancels an in-flight speculative request without cancelling its Browse session, and that stale or occupied SAB queue samples defer speculation. | Share membership before display filtering. Measure stationary warming, fast jumps, full-image paint, and decoding in actual browser runs. Verify per-account capacity across windows, provider roles, previews and active downloads. |
| Local index and Windows release | The local index is scheduled after the main Browse journeys. Earlier package and browser results remain listed against their tested builds. | Validate the index, exact release ZIP and Setup, isolated install and upgrade, and independently trace Portable storage on a disposable Windows host. |

The previously failing Chrome fixture passed in a disposable profile outside the process sandbox, including the new Archive and tab checks. In the 10,000-record test, Gallery mounted 30 items at the top and 28 at the bottom. Those counts cover the existing virtualized Gallery. The fixture does not establish actual private launch mode, foreground contention, or time to a decoded original.

The 100,000-header Node model took 283.4 ms for cold sorting, 118.6 ms for reverse sorting and 1.85 ms for a 300-header tail append in one run. Its modeled legacy paths took 642.8 ms for cold sorting and 66.9 ms for reverse sorting. This run guides the next browser profiling pass, particularly reverse sorting. Release timing thresholds require repeated measurements on a comparable browser and fixture.

### Windows browser verification

The December 1 source-built launcher and helpers used Go 1.23.2 and a verified CPython 3.12.10 embeddable runtime. Test copies had independent package roots, ports, and browser profiles. Chrome and Edge used their app-window switches. A visual check showed the NewzDeck header directly below the title bar in both browsers. Firefox used a dedicated NewzDeck profile with its toolbars hidden and Windows caption retained. The Portable matrix checked a compact window frame and the Windows system menu in both privacy modes. For each browser, a private window stored a synthetic value, the regular replacement could not read it, and reopening the regular window restored its own value. A fresh private window again started clean.

The replacement acknowledged its own token with the old window still alive, and the backend generation survived. A repeated acknowledgement was rejected. The active-download fixture held the original transfer through the handoff and verified the file completed from the same request. It sent data periodically during the hold so provider timeout and window behavior could be tested independently. The fixture closed test-owned windows explicitly. In the app, the old tab tries to close itself and displays a close prompt if the browser keeps it open. Testing Installed and service-hosted windows and tracing Portable storage outside the package remain open.

### Archive recovery review

The loopback fixture identified a candidate for a missing segment using a 513-position overview query around a verified source-provider article. A mismatched anchor ID yielded no candidates. An enabled recovery-only provider returned a different article number for the same Message-ID, and the fixture verified NewzDeck used that provider's own numbering. When that provider returned zero, NewzDeck reported that it could not locate a nearby range. The checks sent only header and status commands. Review fixtures exercised a renamed volume, a same-length repost, a conflicting ordinal, duplicate manifests, and the wrong newsgroup. A match requires agreement with all known Message-IDs at their original ordinals and a complete NZB segment sequence. Review made no content requests and started no download. [NNTP article numbering](https://www.rfc-editor.org/rfc/rfc3977.html#section-6.2.4)

A separate queue confirmation accepted only matched volume indexes. The interface fixture rejected a changed provider configuration and a superseded Browse session. Repeating the same accepted request returned the same receipt with one call to the download-engine interface. The separate Portable integration used the actual engine and two NNTP fixtures. The primary served the first segment and reported the second missing. The recovery-only server supplied exactly the missing segment. Repeating confirmation returned the same job, and the output matched the expected bytes. Recovery uses a separate job in either edition. Nearby candidates stay advisory, and the comparison states that it has not checked the additional parts' availability. In-memory review receipts expire and are invalidated by a backend restart.

The opt-in Easynews dialog is available from Browse and archive details without an NNTP provider profile. Chrome verified recovery checkbox selection, focus return, retention of the archive view after queueing and manual fallback when the native Easynews launcher is unavailable. It also verified that the launch request contains no search text. The Windows launcher compiled with Go 1.23.2, and the fixture made no requests to Easynews.

## Sprint 1–5 completion and verification

All five planned Browse and launcher sprints on `feature/newzdeck-stability-portable` are implemented and verified against local Windows loopback, browser, Go, and packaging gates:

| Sprint | Verified changes | Verification evidence |
| --- | --- | --- |
| 1 & 2. Core Browse & Photo Browsing | Portable edition branding, roving/keyboard tab menu with single reopen and ordered bulk undo, provider reconnect targeting preview vs browsing providers, shared account capacity admission, middle-segment preview keys, unified Image Sets qualification (positive albums + three false-merge fixes), and viewer navigation index + immediate cached swap. | `validate-browse-stability.py`, `validate-browse-stability.js` (Node + headless Chrome & Edge), `validate-v3720-date-sequences.js`, `validate-v3721-visible-sets.js`, `validate-v3725-image-sets-pane.js`, `validate-media-set-key.js`. |
| 3. Archive View, Metadata Inspection & Recovery | Bounded RAR4/RAR5 (including encrypted headers `password_required`), ZIP (Central Directory vs Local Header partial), 7z, and PAR2/SFV/NFO sidecar parsers; SAB `_managed_server_capacity` and `optional=1` recovery-only mapping; `STAT` tri-state (`unchecked`), HTTP disconnect cancellation, repost candidate badges, Easynews direct NZB compare resume (`#easynewsResumeRow`), and inline empty-state missing-parts reveal (`#archiveEmptyShowMissing`). | `validate-browse-stability.py`, `validate-browse-stability.js --browser` (Chrome & Edge), `validate-import-reliability.py`. |
| 4. Browser Choice, Portable/Firefox Window ID & Service Handoff | Edition-isolated `isNewzDeckBrowserTitleForEdition` window detection across Chrome, Edge, and Firefox; `NewzDeck.Portable` AppID/RelaunchName; policy registry error distinction in `desktopBrowserAllowsMode()`; `NewzDeckTray.go` `token`/`port` `replace_window` & `open_easynews` handoff; `SERVICE_MODE` tray delegation in `server.py`; Settings recovery buttons (`#settingsBrowserRecovery`) and storage disclosure (`.browser-privacy-note`). | `validate-browser-choice.py` (Go 1.23.2 builds + 4 Go unit tests + `--browser-options` + native Firefox headless private launch), `validate-browse-stability.py`, `validate-browse-stability.js --browser` (Chrome & Edge). |
| 5. Opt-in SQLite FTS5 Local Header Index | `LocalHeaderIndex` in `src/app/header_index.py` (WAL mode, `index_groups` + `headers` + `headers_fts`, reset detection, DB+WAL+SHM+journal byte cap with `coverage_json` clipping and `VACUUM`, safe FTS5 query escaping, offline read-only browse preserving cached thumbnails, Portable `within='data'` confinement, config backup exclusion, clear/rebuild preserving bookmarks and saved searches), wired into `server.py`, `app.js`, `index.html`, `styles.css`, `build-portable.py`, `build-release.ps1`, and CI workflow. | Pinned Python 3.12.10 FTS5 probe, `validate-header-index.py` (unit + Portable path isolation + HTTP loopback), `validate-browse-stability.js --browser` (Chrome & Edge). |

### Final suite and packaging verification

- **Full regression suite**: 49 of 49 CI script runs passed (`py_compile` across backend + scripts, `node --check src/app/static/app.js`, 25 Python validators under `py -3.12`, 20 Node validators, plus `--browser` and `validate-spam-filter-ui.js` under both headless Chrome and headless Edge: Chrome FCP 312 ms / heap 87.45 MiB; Edge FCP 296 ms / heap 73.05 MiB).
- **Packaging and toolchain build** (using pinned Go 1.23.2, SABCTools 9.6.3 `cp312-win_amd64`, and Inno Setup 7.1.0 into disposable temporary output, then cleaned up):
  - Compiled all five Go executables (`NewzDeck.exe`, `NewzDeckService.exe`, `NewzDeckTray.exe`, `NewzDeckPicker.exe`, `NewzDeckThumb.exe`).
  - `NewzDeck_v3.7.34_Portable.zip`: `10,587,591` bytes, SHA-256 `3edbc87153c87d2a992c3e5335301a32d5f7e9f7c747ed89719c4963d005840c`; extracted `header_index.py` (`7f07c4f22f08d99736cb2fac18875ef33fa6ca929faed0e7f0350c2f63d495d9`) matched `SOURCE_MANIFEST.json`.
  - `NewzDeck_v3.7.34_Setup.exe`: `7,605,852` bytes, SHA-256 `69422790d8b41f35bea8b11d6d7c6e13258b629b4949c31cf1d2d75f7b2a9f6b`; verified against `NewzDeck_v3.7.34_SHA256.txt`.
- **Remaining environment-gated checks (pending external access)**:
  - Authorized live Easynews subscription sign-in and end-to-end Zip Manager NZB export against `easynews.com` / `news.easynews.com`.
  - Live NNTP sampling and photo-grouping comparison against real traffic on `alt.binaries.pictures.movie-posters` (covered offline here via loopback NNTP fixtures and synthetic photo/archive sets).
  - Clean disposable Windows Setup install/upgrade execution and elevated Procmon trace on an isolated test host.

## December 1, 2026 Browse and interface audit

- **Catalogue and admission.** `Show` and Gallery/List use the same loaded catalogue and provider cursor. Browser fixtures exercised idle reads, empty ranges, a search with no current matches, rapid Show changes, recovery from a transient provider failure, and a nonadvancing cursor. Off-screen thumbnail and archive warming shares one speculative request per Browse window. Visible and explicit requests take priority.
- **Archives.** The **Archive completeness** control is available in the Browse toolbar, including when it hides every result. Confirmed missing articles and possible volume gaps have distinct filters. Availability checks can hide a newly confirmed archive immediately. Loopback tests recorded zero archive BODY requests for a small single-article ZIP, including one submitted as a supposed sidecar. Verified SFV metadata still produced a partial file list.
- **Reliability.** Named multipart grouping includes poster identity. Gap summaries use ranges so a large part number does not allocate thousands of missing rows. The local index ingests finished pages and its search pagination stays on the local endpoint. Encoded 7-Zip directories report unavailable contents when the sample provides insufficient evidence.
- **Interface.** Chrome and Edge exercised the five workspaces, nine Settings sections, nine Automation tabs, five Discover tabs, five Downloads filters, 17 dialogs and viewer surfaces, and six context menus. The compact viewport checks covered menu placement and page overflow. Keyboard checks covered focus containment, Escape, focus restoration, and menu navigation. The 10,000-post gallery fixture also checked render size, scrolling, Image Sets, and viewer behavior.
- **Validation scope.** Verification used synthetic posts and loopback NNTP. The Windows launcher validator also built the native executables and verified a native Firefox private launch. Live provider retention and Easynews account workflows, a clean install, and a full Windows file/registry trace remain outside this audit's verified results.

## NewzDeck 3.7.35 theme, Settings, and interface verification

- **Settings hierarchy.** Appearance, Browsing, Downloads, and Browser & privacy are the first choices. More settings holds automation, background operation, storage, backup, and advanced controls. Compact windows use a labeled section picker and keep Save settings in view. The settings controls retain their existing saved values.
- **Browse hierarchy.** A fresh Browse view starts with choosing a newsgroup. Search, Show, and the view controls appear after a group is open. Browse options contains the secondary controls. The compact Groups button opens group search and returns focus to the trigger on Escape.
- **Theme behavior.** The 30 choices split into 15 light and 15 dark themes. Black uses `#000000` for the base background. The swatches show the background, surface, text, and two accent colors in that order. The browser fixtures checked preview, cancel, and server-side save when browser storage was blocked. Arctic and Sandstone text or accents were adjusted after the contrast audit.
- **Design checks.** Reviewed wide and compact screenshots of Settings and the main workspaces. Chrome and Edge exercised 30 themes across five workspaces at widths of 320, 390, 768, 1366, and 1920 CSS pixels. Sampled text and action color pairs met the 4.5:1 criterion at each width. The Browse browser walkthrough also covered ten Settings sections, 17 dialogs, and six context menus. The pinned Windows release validators passed.
- **Local rollout.** The 3.7.35 Setup EXE upgraded the registered Windows installation. The extracted Portable copy received the identical application payload with its Portable marker and storage directory retained. Verified every shipped application's file hash against the package and compared checksums of five existing data files. The actual installed backend served 3.7.35 and saved and reloaded the Black theme with disposable data.
- **Accessibility and native Portable proof.** Chrome's accessibility tree exposed the Settings dialog, Save settings, and all 30 theme radio buttons. The 3.7.35 Portable ZIP passed native Edge, Chrome, and Firefox launch, private and regular storage checks, window handoff, thumbnail creation, and service and tray isolation with disposable profiles.
- **Local artifacts.** The verified Installer, Portable ZIP, and SHA-256 list are in `dist/NewzDeck-3.7.35`. Setup SHA-256 is `09124ea8c5048d13bc0f93c5eef94a6769cc7e23611354193a7cd4d5d396b3f3`. Portable SHA-256 is `3abc9f95378e29e2d8505bb54a5374ecf5357927742e66cffb2d24d377c64be4`.

## Material interface review

The workspace headers, statistics cards, and navigation previously used competing gradients and shadows. All 30 themes now share a neutral surface hierarchy, one primary hue per theme, and distinct success, warning, and error colors. Controls, cards, and dialogs use shared corner sizes. The compact library actions form a two-column group, and the desktop provider control accommodates the Reconnect label.

Chrome and Edge each exercised all five workspaces in all 30 themes at 320, 390, 768, 1366, and 1920 CSS pixels. The interface fixture checked rendered Save settings contrast and geometry, Settings navigation, keyboard focus, palette previews, and horizontal overflow. Desktop and compact screenshots were inspected. The Chrome Browse walkthrough covered ten Settings sections, nine Automation tabs, five Discover tabs, five Downloads filters, seventeen dialog and viewer surfaces, and six menus using fixture data. These results apply to the working source.

## Browse grouping and local removal

Right-click a photo and choose **Group photos**. The dialog suggests a filename or subject prefix from the loaded catalogue. It can separate senders and split a series when the elapsed time between consecutive posts exceeds the chosen limit. The preview counts the photos and sets before applying. **All loaded images** derives a separate prefix for each sequence. **Selected images only** groups a Ctrl-click or Shift-click selection. Saved memberships belong to the provider and newsgroup. Grouping again includes newly loaded matches.

**Delete from Browse** removes a post, selection, or group from this device’s catalogue and preserves downloaded files. **Block sender** updates the current results immediately. Tooltips show filename, subject, posting date, poster, newsgroup, size, and known resolution.

Chrome and Edge fixtures exercised grouping, deletion, and immediate blocking. The loopback suite verified independent local Browse edits survive subsequent settings writes, confirmed a release title from an NZB with matching message IDs, and read labeled titles from NFO and TXT without fabricating an archive member list. Archive signature checks identify the container format. PAR2 file descriptions and readable internal headers provide filename evidence.

## December 2 follow-up audit

Compared the installed and Portable source files and manifests with the working tree. Group and delete actions now update Browse after the local backend confirms each saved batch. The browser fixture exercised a rejected save and grouped refreshed posts using their stable IDs. Removed posts are excluded from speculative thumbnail and archive lookup. Visible archives use visible members for title suggestions.

Bounded NNTP inspection checks a verified sidecar first. A fallback header read gets a fresh connection. A title-only NFO can supply the release title while file-list coverage remains unavailable. Loopback tests verified that distinction and recorded zero BODY reads of the small archive in that case. Chrome and Edge walkthroughs passed. The audited server and browser code were copied to the installed and extracted Portable editions, and both source manifests were verified on disk.
