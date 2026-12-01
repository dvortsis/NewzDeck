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
