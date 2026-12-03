# Newsgroups page review

December 2, 2026. NewzDeck 3.7.35, working copy on `feature/newzdeck-stability-portable`.

This is a review only. No app code was changed.

## The short version

The page is well built for short visits. It slows down when it runs for a long time or on a fast connection. Four causes explain most of it:

1. **Thumbnails: only 5 load at a time.** The server's 80 worker slots cannot be filled from one window.
2. **Thumbnails: decoding has a traffic jam.** With many images at once, total speed can drop from about 47 to 10 MB/s, because every line of every image waits for the same lock. It happened in every test at 16 images or more, and in some tests at 4. Separately, the app already includes a decoder about 4 times faster than the one thumbnails use.
3. **Message loading: it mostly waits.** The browser pauses 0.7 seconds between pages and asks for 300 headers at a time.
4. **Long visits: nothing limits how much loads.** Cataloguing runs until the group ends, and every post stays in browser memory. List view also puts every post on screen at once.

There are also **two broken search filters**, and the saved-header index can **freeze browsing for 3 to 21 seconds** once it is full.

### Words used here

| Word | Meaning |
| --- | --- |
| Header | The short description of a post: subject, sender, date, size. Cheap to fetch. |
| Article | One stored piece of a post. Large files are split into many articles. |
| Round trip | One question and answer with the provider. Often 20 to 100 ms. |
| Lock | A rule that lets only one task continue at a time. |
| Cold / warm | A new connection / one that is already open. |
| `OVER`, `XOVER` | The newer and older commands that ask a provider for a list of headers. |
| `XZVER`, `COMPRESS DEFLATE` | Two ways a provider can send smaller, compressed replies. |
| Test provider | A fake news server running on this PC, with a set delay per reply. |

### How to read "proof"

- **Measured:** I ran the real code and timed it. Timings are from one PC (20 threads, 32 GB, Python 3.12.10).
- **Reproduced:** I triggered the bug.
- **Code:** I read the code path. It has not been triggered or timed.

No test used a real provider, so treat network speeds as comparisons, not promises.

## Top 12 findings

Effort: S = about a day or less, M = a few days, L = a week or more.

| # | Finding | What you notice | Proof | Effort | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | [Decoding waits on one shared lock](#t1) | Slow thumbnails on fast lines | Measured | S | Low |
| 2 | [Thumbnails do not use the fast decoder](#t2) | Same | Measured | M | Low |
| 3 | [Only 5 thumbnails in flight](#t3) | Galleries fill slowly | Measured | L | Medium |
| 4 | [Loading pauses between small pages](#d1) | Deep posts take ages to appear | Measured | M | Medium |
| 5 | [Loaded posts have no limit](#s1) | Browser slows, then can crash | Code, partly measured | L | Medium |
| 6 | [List view draws everything](#s2) | Freezes of 1 to 5 seconds | Measured | M | Medium |
| 7 | [A full header index blocks browsing](#s3) | 3 to 21 second stalls | Measured | M | Low |
| 8 | [Search filter "Archives" is ignored](#f1) | Wrong results, or an error | Reproduced | S | Low |
| 9 | [Search size filter checks one piece, not the file](#f2) | Large files disappear | Reproduced | M | Low |
| 10 | [One dropped connection stops auto-loading](#s4) | Catalogue "paused" for no clear reason | Reproduced (drop), code (pause) | S | Low |
| 11 | [7z file lists cannot be read](#a1), and large ZIPs are partial | "Contents unavailable" | Code | M | Medium |
| 12 | [Video samples can fill the disk](#s5) | Disk use grows for up to 12 hours | Code | S | Low |

---

## 1. Finding messages faster

<a id="d1"></a>
### D1. Loading pauses between small pages — High

**What happens.** After each page the browser waits 700 ms, then asks for the next 300 headers ([app.js](../src/app/static/app.js#L2165)). Each request repeats the "open this group" command ([server.py](../src/app/server.py#L15906)). Only one page is in flight.

**Measured** with a test provider that takes 40 ms to answer:

| Method | Headers per second | Time for 1 million |
| --- | --- | --- |
| Today, 300 per page with the pause | 376 | 44 min |
| Today, 2,000 per page with the pause | 2,039 | 8 min |
| 300 per page, no pause | 3,053 | 5 min |
| 5,000 per request, one connection, no grouping or sending to the browser | 34,595 | 30 s |

The last row is a ceiling, not a forecast. Real totals will fall between rows 3 and 4.

**Fix.** Move automatic loading into the server. One background task fetches large ranges, adjusts the range size to the response time, and sends the browser small batches. Keep the pause only while downloads are running. A quick first step is to shorten the pause and use 2,000-header pages for automatic loading only.

### D2. A dead connection is not retried — Medium

The server keeps at most 2 header connections and closes them after 10 idle seconds ([server.py](../src/app/server.py#L2896)). A connection that dies while idle fails the next page instead of quietly reconnecting. See [S4](#s4) for the effect. Cold pages took 255 ms against 97 ms warm in the 40 ms test, without encryption. Encryption adds more round trips, and building its settings alone took **22 ms** per connection.

**Fix.** Retry once on a new connection when a reused one fails before sending data. Keep one header connection open about 60 seconds while a group is on screen. Share one encryption settings object.

### D3. Compression is only used for one kind of search — Medium

NewzDeck can read compressed headers (`XZVER`), but only for image searches ([server.py](../src/app/server.py#L2537), switched on at [line 7359](../src/app/server.py#L7359)). Browsing and other searches download plain text.

**Fix.** Use it for any large range when the provider lists it. `COMPRESS DEFLATE` is worth a trial on the same terms. Measure first: it costs CPU.

### D4. Pages wait for work you did not ask for — Medium

- Automatically loaded pages ask for `progressive: false`, so they wait for the full multipart rebuild, which can reach 12,000 extra headers ([app.js](../src/app/static/app.js#L2220)).
- Saving to the header index happens **before** the page is sent ([server.py](../src/app/server.py#L16115)), even on cache hits. Cost: 27 ms for a 300-post page and 110 ms for 1,500 posts.
- The header connection stays busy while posts are grouped.
- While a rebuild is pending, the browser polls and the server sends the full page each time.

**Fix.** Send the page first, then index. Release the connection before grouping. Poll a tiny status endpoint.

### D5. Finding names throws away loaded pages — High

Each time even one hidden filename is found, **every cached page of that group is deleted** ([server.py](../src/app/server.py#L16131)). Name lookups run continuously in groups with scrambled names, so going back keeps fetching again.

Each lookup batch also rewrites the whole name file: **154 ms for a 6.8 MB file** at its 12,000-entry limit ([server.py](../src/app/server.py#L3811)). It holds the same lock as [T1](#t1), so running thumbnails pause too.

**Fix.** Update the affected posts in place. Save the file at most every 10 seconds, outside the lock, or move it to a small database.

### D6. Name lookup opens a new connection every time — Medium

Each hidden name opens a connection, reads the first lines, and throws the connection away ([server.py](../src/app/server.py#L4545)). One post can need 3 to 5 connections. Only 3 posts run at once, and the request can hold a browser connection for 70 seconds ([server.py](../src/app/server.py#L4796)).

**Fix.** Finish reading small articles so the connection can be reused. Read the rest of a ~700 KB article when that is cheaper than reconnecting. Return results as they arrive.

### D7. Smaller items

| Item | Effect | Fix |
| --- | --- | --- |
| Providers without `OVER` get it tried on every page, then `XOVER` (measured) | One wasted round trip per request | Remember the answer per provider |
| After a timeout, `XOVER` is sent on the broken connection | Hides the true error | Reconnect instead |
| Group counters open a separate connection every 3 minutes and ask about up to 50 groups one by one ([server.py](../src/app/server.py#L15881)) | 50 round trips. If the connection drops, every later group logs a warning | Reuse the pool, send commands together, stop at the first connection failure |
| Headers are parsed at about 33,000 per second on one core (measured) | Becomes the next limit after D1 | Skip the slow text matching for rows that cannot match. Consider a helper process later |
| Subjects that are not UTF-8 show `�` (reproduced: `M�nchen`) | Unreadable names, failed searches | Try UTF-8, then Windows-1252 |

---

## 2. Thumbnails

<a id="t1"></a>
### T1. Decoding waits on one shared lock — Highest value for the effort

**What happens.** While decoding, the code asks "has the user moved on?" after **every 128-byte line**: 5,603 times per 700 KB image ([server.py](../src/app/server.py#L5255)). Every check takes the same app-wide lock ([server.py](../src/app/server.py#L901)).

**Measured**, total for all images together, in the longest test:

| Images at once | With the lock (today) | Without the lock |
| --- | --- | --- |
| 1 | 47 MB/s | 59 MB/s |
| 4 | **10 MB/s** | 46 MB/s |
| 6 | **10 MB/s** | 55 MB/s |
| 8 | **9 MB/s** | 60 MB/s |
| 15 | **10 MB/s** | 58 MB/s |

**Results varied.** Two shorter tests were milder: 48 MB/s at 4 in one, 25 at 5 in the other, and 41 to 49 at 8. Both fell to about 10 at 16 and above. With 5 thumbnails in flight today, you are near the edge, so this may come and go. Raising that number (T3) would make it constant. At 10 MB/s, the limit is about **14 thumbnails per second**, on any connection.

**Fix.** Check a simple flag without a lock, or check once per 64 KB.

<a id="t2"></a>
### T2. Thumbnails do not use the fast decoder — High

The app ships `sabctools`, which decoded at **221 to 279 MB/s**. Downloads use it ([server.py](../src/app/server.py#L5141)). Thumbnails, full previews and video samples use the line-by-line Python decoder at about 50 MB/s.

**Fix.** Read each article as one block and pass it to `decode_raw_binary_article`. Keep the current path as a fallback for other encodings.

<a id="t3"></a>
### T3. Only 5 thumbnails in flight — High

**What happens.** Chrome allows 6 connections to one local server. NewzDeck keeps one free by allowing 5 thumbnail requests ([app.js](../src/app/static/app.js#L244)). Each request stays open until its image is finished.

**Measured.** With the setting at 44, the peak was **5**. Sixty thumbnails at 120 ms each took 1.5 seconds; 44 at once would take about 0.25.

**Side effects.**

- The speed tuner raises a number that changes nothing ([app.js](../src/app/static/app.js#L1158)).
- Video requests skip the limit and compete for the same 6 connections. So do previews, pages, name lookups and archive checks.
- With several videos loading, a click can wait in line.

**Fix.** Do not raise the 5. Stop using one connection per image: the browser sends one list of wanted posts, the server works on many, and one open response reports each finished image. Finished images are quick to fetch (measured: 0.5 ms for 30 KB).

### T4. Downloading and shrinking share one slot — Medium

One worker downloads the image, then waits for a shrinking slot while keeping its provider slot ([server.py](../src/app/server.py#L6715)). There are 2 to 8 shrinking slots by RAM; this PC has 4. One bad image can hold a slot for the helper timeout plus the fallback timeout, up to 90 seconds. Others give up after 30 ([server.py](../src/app/server.py#L6097)).

**Fix.** Use two queues: download, then shrink. Use one 10-second limit per image and remember images that fail.

### T5. Multi-part images load one part at a time — Medium

Each part waits for the one before ([server.py](../src/app/server.py#L6442)). The built-in download engine can already ask for several parts at once on one connection ([server.py](../src/app/server.py#L2865)). Large images can use up to 3 lanes, but the extra lanes open new connections each time.

**Fix.** Reuse that download method for images with 2 or more parts.

### T6. The whole photo is downloaded for a small thumbnail — Opportunity

Many camera JPEGs carry a small preview near the start, so the first article may be enough for an instant placeholder. **Fix.** Try the embedded preview first, then replace it with the full-quality version when idle.

### T7. Scrolled-past images keep downloading — Medium

The queue drops hidden images, but an image already started runs to the end. Video requests notice a closed browser request; normal image requests do not ([server.py](../src/app/server.py#L16508)).

**Fix.** Cancel off-screen work that is less than half finished. Watch for disconnects on images too.

### T8. A short outage hides photos — Medium

An image that cannot be recovered in about 12 seconds is marked unavailable and removed from the gallery ([app.js](../src/app/static/app.js#L5038)). The mark stays until refresh, even if the cause was a brief network problem.

**Fix.** Hide only for lasting causes such as "article missing". For timeouts, show a Retry card and try again later. Try a backup provider first; today only one preview provider is used.

### T9. Video thumbnails are costly — Medium

Each one fetches up to 12 pieces or 24 MB, one after another ([server.py](../src/app/server.py#L6852)).

- Many MP4 files keep their index at the end, so the sample cannot be decoded.
- The frame is taken at 0.35 seconds, which is often black, and blank frames are not checked.
- The frame tool (FFmpeg) has no limit of its own and cannot be cancelled ([server.py](../src/app/server.py#L6686)).

**Fix.** Read the first pieces; if the index is missing, read the last ones. Take a frame about 3 seconds in and skip blank frames. Limit FFmpeg to 2.

### T10. Background filling is slow — Opportunity

Idle work handles one item at a time with 450 ms between, so it stays below about 2 per second ([app.js](../src/app/static/app.js#L2064)). The server already knows the next page's posts. **Fix.** After T3, let the server prepare the next screen using spare connections, and stop when downloads or scrolling start.

### T11. First browse after launch — Low

The thumbnail list is built by opening every saved file twice ([server.py](../src/app/server.py#L5966)). For 2,000 files it took 0.2 seconds when Windows already had them in memory, but 16 seconds right after they were written. The slow case is probably antivirus and may not match normal use. Until it finishes, pages check the disk for each post. **Fix.** Save the list as one small file.

---

## 3. Identifying archives

<a id="a1"></a>
### A1. 7z lists cannot be read, large ZIPs are partial — High

Both formats keep their full file list at the **end**. NewzDeck reads only the first 64 KB ([server.py](../src/app/server.py#L2640)). The 7z reader can only say the list is elsewhere or encoded ([server.py](../src/app/server.py#L4354)).

**Fix.** Read the last article or two of the final volume when their IDs are loaded. ZIP parsing for this already exists. 7z also needs a decoder for packed lists; the 7-Zip program, when installed, is one option.

### A2. RAR lists usually stop at the first large file — Medium

Each file's description sits after the previous file's data, beyond the sample. **Fix.** "Header hopping": the first description says how large the data is, so the next one's article can be calculated and fetched. One small read per file, with a limit of about 10.

### A3. Some archives are never sampled — Medium

The sampler needs a post with at least 2 articles that is larger than 80 KB, starting at part 1 ([server.py](../src/app/server.py#L2640)). It skips:

- single-article archives
- archives where only part 1 is missing, though later RAR volumes usually repeat the filename
- providers that only support `XOVER`, because it sends `OVER` with no fallback

**Fix.** Allow single articles, try the next volume, and add the fallback.

### A4. One archive at a time, and results are forgotten — High

One foreground and one background check can run for the whole app ([server.py](../src/app/server.py#L254)). A second click gets "Another archive inspection is running". Each check makes a new connection, checks the header again, reads 64 KB, then discards the connection. The limit for all of it is 4 seconds.

Results are kept for **10 minutes and 128 archives**, in memory only. File lists never change, so they can be kept.

**Fix.** Use a small queue (2 to 4 at once, visible rows first). Save results to disk by Message-ID for 90 days. Remember "nothing found" for a day. Give connecting and reading separate time limits.

### A5. Checks for missing parts are slow — Medium

Up to 32 parts are checked one by one within 10 seconds ([server.py](../src/app/server.py#L16272)). At 100 ms per round trip, 32 checks take about 3.2 seconds **per provider**. A 5,000-part archive would need about 157 requests. Results last 60 seconds.

**Fix.** Send 32 checks together, sample large archives first, and keep "found" results for a day.

### A6. Good sources not used yet — Opportunity

| Source | Gain |
| --- | --- |
| PAR2 index files | Real filenames and sizes for a whole set in one small read. Use it on every archive row, not only obfuscated ones |
| Names already found in the same set | One result can name every volume |
| The local header index | Match archive names across visits without the provider |
| The post's `.nzb`, when present | Exact parts, sizes and IDs |

---

## 4. Long visits

<a id="s1"></a>
### S1. Loaded posts have no limit — High

Automatic loading is **on by default** and runs to the end of the group ([app.js](../src/app/static/app.js#L2137)). Every post stays in `state.articles`.

**Measured:** 864 bytes per post in browser memory. One million photo posts is about **0.9 GB** before the page adds its own lists. At today's speed that is about 45 minutes. D1's fix would reach it sooner, so **do S1 with D1**.

Sorting, merging and filtering also repeat over the full list. Earlier tests took 2.7 to 3.4 seconds to sort a million ([validation report](VALIDATION_REPORT.md)).

**Fix.** Keep a window of about 50,000 posts in the browser. Store the rest on the server or in the local index. Show "Paused at 50,000. Continue?". Let the server sort and filter.

<a id="s2"></a>
### S2. List view draws everything — High

Gallery shows only what is on screen. List view builds **every row**, and each automatically loaded page builds them all again ([app.js](../src/app/static/app.js#L4380)).

**Measured**, one redraw in Chrome:

| Posts | List view | All posts, ungrouped | Gallery | Archives |
| --- | --- | --- | --- | --- |
| 300 | 66 ms | 73 ms | 174 ms (first draw) | 12 ms |
| 3,000 | 416 ms | 489 ms | 18 ms | 16 ms |
| 10,000 | **1.4 s** | **1.9 s** | 23 ms | 37 ms |
| 30,000 | **3.4 s** | **5.4 s** | 48 ms | 90 ms |

At 30,000 posts List view holds 300,000 page elements. Finding one filename also redraws the whole list.

**Fix.** Reuse the gallery's on-screen window for rows. Until then, show 500 rows with Previous and Next, as Archives does.

<a id="s3"></a>
### S3. A full header index blocks browsing — High, if the index is on

When the index reaches its size limit, each new page deletes a few posts and then **rewrites the whole database**, up to 80 times, before the page is shown ([header_index.py](../src/app/header_index.py#L311)). One lock covers everything.

**Measured** at the default 256 MB limit, 1,500 posts per save: **3.3, 11.5 and 20.8 seconds**. The delete batch is 250 posts, so larger pages need more rewrites. At 32 MB it took 0.3 to 0.7 seconds.

**Fix.** Delete to 90% of the limit in one go, in the background. Give back freed space a little at a time (SQLite's "incremental vacuum") instead of rewriting the whole file. Keep one open database connection; today every call reopens it and checks its structure.

<a id="s4"></a>
### S4. One dropped connection stops auto-loading — High

**Reproduced.** The provider closed an idle connection. The next page returned error 400: "NewzDeck briefly lost a **local** connection." The one after worked.

Automatic retry only covers no status, 429 and 500+ ([app.js](../src/app/static/app.js#L2270)). Provider failures return **400** ([server.py](../src/app/server.py#L15558)), so one hiccup pauses the catalogue. Sleep, a network change or a provider restart can do it. The message also blames the wrong side.

**Fix.** Return 502 or 503 for provider problems, name the provider, and reconnect silently once.

<a id="s5"></a>
### S5. Video samples and previews can fill the disk — High

Temporary previews are deleted after 12 hours, but there is **no size limit** ([server.py](../src/app/server.py#L7075)). A sample is at most 24 MB; 12 typical pieces are about 8 MB, so 1,000 video thumbnails use about **8 GB**. Samples stay after their thumbnail is made.

**Fix.** Delete the sample once a thumbnail exists. Add a limit (default 4 GB, oldest first) and stop when free disk is low.

### S6. Slow memory growth — Medium

| What grows | Evidence | Fix |
| --- | --- | --- |
| One lock per thumbnail, never removed ([server.py](../src/app/server.py#L5598)) | Measured: 23 MB per 100,000 | Remove it when the job ends |
| Thumbnail list in memory, including "no" answers | Code | Limit it, drop "no" entries |
| Small-image and full-preview markers on disk, skipped by cleanup | Code | Include them in cleanup |
| Search results: 1,168 bytes per match, no limit, up to 8 searches kept with no expiry | Measured size, code | See [F3](#f3) |
| Unsupported-media and read-state lists in the browser | Code | Limit per group |

### S7. Name lookup can keep provider connections open — Medium

PAR2 and SFV lookups borrow the preview connection code on name-lookup threads ([server.py](../src/app/server.py#L4575)). The timer that closes idle connections is only started for preview threads ([server.py](../src/app/server.py#L7059)). Up to **3 connections** can stay open until the provider ends them. **Fix.** Start the timer there too.

### S8. Web server threads have no timeout — Low

100 idle test connections held 100 threads, with no end. Chrome's limit of 6 hides this in normal use; leftovers after sleep or a crash could build up. **Fix.** Set a 60-second idle timeout.

---

## 5. High throughput

### H1. No single budget for provider connections — High

Only previews count toward your plan's limit ([server.py](../src/app/server.py#L6943)). These do not:

| Feature | Extra connections, worst case |
| --- | --- |
| Header browsing | 2 |
| Name lookup, plus S7 leftovers | 3 + 3 |
| Extra image lanes | 4 |
| Whole-group search | 4 |
| Archive checks | 2 |
| Group counters | 1 |
| **Total outside the budget** | **19** |

Downloads are separate again. On a small plan this can cause "too many connections", and the back-off then slows only background work.

**Fix.** One connection manager per account. Every feature asks for a slot and states its priority: clicks, visible, background. Let it also share open connections.

### H2. Other shared bottlenecks — Medium

- The app-wide browse lock is also held during file renames ([server.py](../src/app/server.py#L6435)) and name-file saves (D5). Antivirus delays stop every running image. **Fix:** check first, rename outside the lock, check again.
- If the download engine's status is over 3 seconds old ([sab_engine.py](../src/app/sab_engine.py#L6462)), previews fall to a third of the limit and background work stops ([server.py](../src/app/server.py#L6943)). **Fix:** use the last known state for 30 seconds.
- Settings are read from disk for each thumbnail. **Fix:** cache by file time, as provider settings already do.
- A preview that waits 4 seconds for a slot fails as a timeout. **Fix:** keep waiting while the post is visible.
- Each archive check, search and name lookup connects from scratch (see D2).

---

## 6. Features that do not work as expected

<a id="f1"></a>
### F1. Search filter "Archives" is ignored — High, bug

Search an entire group offers Archives, but the server drops it and searches **All** ([server.py](../src/app/server.py#L7557)). With no search text it fails: "Enter search text or choose at least one filter". The matching code exists and is never reached. **Fix.** Add `archives` to the allowed list, with a test.

<a id="f2"></a>
### F2. Size filter checks one piece, not the file — High, bug

A 103 MB file posted in 140 pieces, with minimum 10 MB: **0 of 140 matched**, because each piece is under 1 MB ([server.py](../src/app/server.py#L7197)). Almost any minimum above 1 MB hides multi-part files. A maximum lets huge files through. **Fix.** Check size after pieces are grouped.

<a id="f3"></a>
### F3. Whole-group search — Medium

- "Posted within 1 day" still scans the **whole** group. **Fix:** stop once a full block is older, with some slack because dates can be wrong.
- Matches have no limit: 10 million matches is about 12 GB. **Fix:** cap at 200,000 and say so.
- Live results regroup everything each refresh: **1.4 seconds** at 100,000 matches. **Fix:** group only new matches.
- A failed or closed search starts over. **Fix:** save the position so it can resume.
- Headers it scans are not kept. **Fix:** feed the local index when that is on.

### F4. Gaps in the local header index — Medium

- It learns only from pages you open, not from searches or video discovery.
- A partly loaded file is stored under its highest article number, so it can appear twice after more parts arrive.
- It stores key details twice: in columns and inside a full copy of the post. With one-part posts, this came to about 0.7 KB per post. Multi-part posts cost more because every part is listed (not measured).
- Any error, even a bug, can switch the page to offline results. **Fix:** do so only for network errors.

### F5. Useful things that are missing

| Idea | Why |
| --- | --- |
| Jump to a date | Checking the middle and halving the range each time finds a date in about 25 small requests, even with 50 million posts |
| "New since last visit" first | Faster than paging from the top |
| Background watch for favorites | New posts ready when you open the group |
| Pause, speed and memory shown on the page | You can tell "working" from "stuck" |
| Automatic backup provider for thumbnails | Fills gaps from missing articles |
| Resume after restart | Return to the same position without reloading |

---

## 7. Blind spots

**What tests miss today**

- Real providers, encryption cost, and slow or uneven networks
- Runs of 8 hours or more, sleep and wake, network switching
- List view at 10,000 posts or more
- Several images decoding together (why T1 was not seen)
- An index that is full, a 12,000-entry name file, a disk that is nearly full
- Plans with 1 to 10 connections under mixed work
- Group searches that match millions

**What diagnostics miss today**

| Add | It would reveal |
| --- | --- |
| Time spent waiting for the browse lock | T1, D5, H2 |
| Thumbnails actually in flight, next to the target | T3 |
| Open connections by feature | H1, S7 |
| Headers per second, and the share of time spent waiting | D1 |
| Posts loaded, browser memory, page elements | S1, S2 |
| Cold against warm connections, and silent reconnects | D2, S4 |
| Index save and cleanup time | S3 |
| Temporary disk use by type | S5 |

Browser timings keep only the last 40 samples per type, so long-run drift is invisible. Save hourly totals.

## 8. What is already good

Keep these.

- **The gallery window.** 636 page elements at 300 or 30,000 posts.
- **The header path is steady.** 2,400 pages (720,000 headers) in about a minute: 8 to 9 threads, 339 to 344 open Windows handles (files, sockets and similar), memory flat at 238 MB.
- **The local web server is quick.** 0.3 ms for small requests. A suspected network-delay problem was tested and ruled out.
- **Archives and package views** stay fast at 30,000 posts.
- **Cancelling is thorough.** Earlier tests closed sockets within 10 to 44 ms.
- **Broken header connections are thrown away,** not reused.
- **Thumbnail cleanup keeps recently viewed files,** not just new ones.
- **Tab and page caches have limits.**

## 9. Suggested order

The order puts safe, high-value work first and adds limits before speed.

| Step | Work | Items | Expected result |
| --- | --- | --- | --- |
| 1. Quick fixes | Lock-free cancel check. Search filters. Correct error codes with one silent retry. Temporary disk limit. Lock cleanup. Idle timers. | T1, F1, F2, S4, D2, S5, S6, S7 | Up to 5× faster decoding in tests. Fewer false pauses |
| 2. Remove stalls | Background index cleanup. Deferred name saves. Keep cached pages. Index after sending. | S3, D4, D5, H2 | No multi-second freezes |
| 3. Add the gauges | The diagnostics in section 7, and an 8-hour test | Section 7 | Proof for later steps |
| 4. Add limits | List window. 50,000-post browser window. Search cap. | S1, S2, F3 | Stable all day |
| 5. Go faster | Fast decoder. One thumbnail channel. Server-side loading. Two queues. | T2, T3, T4, T5, D1, D3 | The large speed gains |
| 6. Archives | Saved results and queue, end-of-archive reads, header hopping, grouped checks | A1 to A6 | More lists, found once |
| 7. One connection manager | Shared budget and reuse | H1, D6 | Safe on small plans |
| 8. Extras | Previews from the first article, date jump, favorites watch | T6, T10, F5 | Nice to have |

Step 4 comes before step 5 on purpose: faster loading fills memory sooner.

## 10. How to prove the fixes

| Goal | Today | Target |
| --- | --- | --- |
| Decode, 6 images at once | 10 MB/s | 150 MB/s or more |
| Thumbnails in flight, 50-connection plan | 5 | 30 or more |
| Automatic loading, 40 ms provider | 376 headers/s | 5,000 or more |
| List redraw at 30,000 posts | 3.4 s | Under 50 ms |
| Index save when full | 3 to 21 s, in the request | Under 100 ms, outside the request |
| Browser memory after 8 hours | No limit | Under 800 MB |
| Temporary preview disk use | No limit | 4 GB |
| Provider drop while idle | Catalogue pauses | Not noticed |
| 7z and ZIP with the last volume loaded | 7z never, large ZIP partial | Full list, unless encrypted |

**8-hour test.** Use the test provider with 20, 60 and 150 ms delays. Mix browsing, thumbnails, name lookup, archive checks and a search. Drop connections every 10 minutes, and sleep and wake once. Record memory, threads, handles, sockets, disk and headers per second each minute.

## 11. Not checked

- No real provider or encrypted connection was used.
- The 1-minute steady run covered header pages only, not thumbnails or search.
- T4 to T10, all archive items, H1 and H2 come from reading the code, not timing it.
- The installed app and FFmpeg were not run. Memory use came from sample posts.
- The download engine and other pages were out of scope.
- Decode results vary by PC and Python version. Compare before and after on the same machine.

## Related documents

- [Browse feature plan](BROWSE_FEATURE_PLAN.md): the intended behavior for archives, thumbnails and shared limits. This report covers what still differs or limits speed.
- [Stabilization plan](IMPROVEMENT_PLAN.md) and [validation report](VALIDATION_REPORT.md): earlier fixes and measurements.
