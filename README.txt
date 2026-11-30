NewzDeck v3.7.34 - Windows CI Recovery & Path-Identity Regression Correction

Manual grabs now use tracked background NZB retrieval, explicit queue-status feedback, and safe request idempotency. Completed history no longer counts unfinished Smart Import jobs as clearable. SABnzbd 5.1.3, user data, provider settings and video browsing are preserved. See release/RELEASE_NOTES_v3.7.34.md.

Portable ZIP

Extract the entire ZIP to a writable folder and start NewzDeck.exe. The launcher
uses Microsoft Edge or Google Chrome in app mode with a dedicated profile. To
choose explicitly, run NewzDeck.exe --browser=edge or NewzDeck.exe --browser=chrome.

Keep the storage folder with the extracted program. It holds settings, caches,
downloads, queue and history, browser profiles, and temporary files. Close the
window and wait for the backend to exit before moving, copying, or updating the
package. Update by replacing the program files from a new Portable ZIP while
keeping storage. Setup is for a separate installation.

Portable uses NewzDeck's in-process download engine. Re-enter provider passwords
and indexer keys after restarting. Download locations, NZB watch folders, and
library roots are under storage/downloads, storage/watch-nzb, and storage/library.
Optional local FFmpeg, FFprobe, 7-Zip, and UnRAR executables can be placed in
storage/tools. Explicit configuration exports remain available.
