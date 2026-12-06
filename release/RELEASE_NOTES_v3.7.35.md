# NewzDeck 3.7.35

- Choose from 30 themes, including true black. Themes have background-first color previews in Settings and preview immediately while you choose.
- Settings starts with Appearance and keeps everyday options together. More settings contains the service, automation, storage, backup, and recovery controls.
- Browse keeps cataloguing the selected newsgroup as you switch what it shows. Visible thumbnails and manual archive checks have priority over background work.
- Archive completeness is beside Show in Archive view. The app can hide confirmed missing parts or also hide possible gaps.
- Compact layouts keep Newsgroups and Settings available. Dialogs and menus restore keyboard focus when closed.

## Newsgroups: steadier during long use

- Memory use stays steady. Loading pauses at 50,000 posts, and Continue loads the next batch.
- The list stays fast with tens of thousands of posts.
- If your provider drops an idle connection, NewzDeck reconnects without showing an error. Photos hidden by a network problem come back. Photos are no longer hidden as missing when Windows is busy with a file.
- Browsing, previews, and searches now share one connection limit. Downloads keep priority.
- Pages no longer wait for the search index to save. Temporary previews are limited to 4 GB.
- The Archives search filter works. The size filter counts every part of a post. A search stops at 200,000 results and tells you.
- If your provider has a problem, NewzDeck now says so.

## Newsgroups: faster

- On accounts with many connections, thumbnails load two to three times as fast. The gallery asks for many photos at once, loads the photos just past the screen, and fetches a photo's parts together.
- Photos decode about five times faster. Damaged photos still show.
- Opening a photo stays quick while the gallery is busy.
- Video thumbnails work for more MP4 files and skip black opening frames.
- Automatic loading reads up to 2,000 headers at a time, with a short pause between requests. It still slows down during downloads.
- Finding file names reuses open connections, so 12 names take about 3 seconds instead of 7.
- Saved thumbnails are listed faster when NewzDeck starts.

## Newsgroups: archives and extras

- Archive file lists are saved on disk by Message-ID for 90 days and checked up to 4 at once (visible rows first).
- 7z and large or split ZIP archives now read the directory at the end of the archive (using installed 7-Zip in list-only mode for packed 7z headers, with no extraction).
- Multi-file RAR archives hop between file headers (up to 10 hops) instead of stopping after the first large file, support single-article archives and later-volume fallbacks, and use `XOVER` when `OVER` is unsupported.
- Missing-part checks batch up to 32 `STAT` checks at once, sample large archives with clear estimate labels, and reuse PAR2 and NZB file names across sibling volumes.
- Header compression (`XZVER` / `COMPRESS DEFLATE`) turns on automatically when a provider supports it, and whole-group searches recover from mid-scan connection drops, group only new matches incrementally, and can resume after cancel, failure, or restart.
- Found file names stream into the list one by one as each probe finishes.
- The local header index merges partly loaded multipart posts, learns in the background from whole-group searches and video discovery, and falls back to offline mode only for network errors.
- New browsing tools: jump to a date via binary search, "New since last visit" first, resume your exact browse position after restart, live pause/speed/memory status on the page, automatic backup-provider fallback for missing thumbnail parts, and low-priority background warming for favorite groups.
