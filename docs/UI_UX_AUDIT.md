# NewzDeck UI/UX audit

- **Date:** December 2, 2026
- **Version:** 3.7.35 working copy, including uncommitted changes
- **How it was checked:** the real interface, running in Chrome with made-up data
- **Changes made to the app:** none
- **Pictures:** in `build/ui-audit/` on this computer only (Git ignores that folder)

## Fix status (December 2, 2026)

The findings below describe the app **before** the fixes. Every finding has been worked on. Two are only partly done.

| Finding | Status |
| --- | --- |
| B1-B4 | Fixed |
| I1, I2 | Fixed |
| I3 (shared sizes) | Mostly fixed: text uses 12/14/16/20/28, with a few leftovers of 16.4 and 21. Some older spacing values remain. |
| I4-I19 | Fixed |
| P1-P12 | Fixed |
| Themes | Look-alike themes were made different. All 30 stay, so saved choices keep working. The goal of about 12 was not applied. |
| Style rules | Partly done: the style file is about 6% smaller. `!important` rules only went from 571 to about 560. |

Every tab now uses the flat Diagnostics look: page background, thin lines, no cards. Only search boxes, posters, badges, and pop-up menus keep a box.

## The short version

The base is solid. Themes, main text colors, keyboard focus, and empty screens are mostly well built. Three things hold the app back:

1. **Some screens are broken.** A few controls can't be reached, and some text can't be read.
2. **Busy screens hide the main thing.** On a laptop, Browse uses over half the window before the first photo. The Downloads queue starts below the first screen.
3. **The styling has no shared rules.** There are 35 text sizes, 18 text weights, and several kinds of text box.

| Level | Meaning | Count |
|---|---|---|
| **Blocking** (B) | Broken or unreadable | 4 |
| **Important** (I) | Slows people down or confuses them | 19 |
| **Polish** (P) | Small cleanup | 12 |

### Fix these first

| Order | Fix | Finding | Work |
|---|---|---|---|
| 1 | Make photo details readable in light themes | B1 | Small |
| 2 | Keep the viewer's Close button on screen | B2 | Small |
| 3 | Stop Image Sets from hiding photos | B3 | Small |
| 4 | Repair three broken dialogs | B4 | Small |
| 5 | Give all text boxes one style | I1 | Small |
| 6 | Let Discover fill the window | I2 | Small |
| 7 | Show the selection bar only when something is selected | I6 | Small |
| 8 | Move download statistics below the queue | I7 | Medium |
| 9 | Remove the repeated Automation menus | I11 | Medium |
| 10 | Set one scale for text and spacing | I3 | Large |

## Blocking

### B1. Photo details are unreadable in all 15 light themes

- **What:** The viewer's **Info** panel shows near-black text on a near-black box.
- **Why:** Its contrast is **1.07:1**. Readable text needs 4.5:1. All 15 dark themes score above 12:1. The zoom label and the line under the file name are also too faint, at 2.42:1.
- **Fix:** At `themes.css:131`, use `--nz-scrim-text` for the text inside `.viewer-info`, `#viewerMeta`, and `#viewerZoomLabel`.
- **Picture:** `1366-light/fix-viewer-info@light.png`

### B2. The viewer's Close button goes off screen in narrow windows

- **What:** The viewer needs about 730px. In narrower windows, buttons run past the right edge. At 390px, Info, Select, Download, and Close are all gone, and the photo is cut off.
- **Why:** You can't scroll to them. Only people who know the `Esc` key can leave.
- **Fix:** At `styles.css:130`, remove `flex:0 0 auto` from `.viewer-actions`. Keep Close and Download fixed on the right. Below 760px, move zoom and rotate into a **More** menu.
- **Picture:** `390-night/fix-viewer-real@night.png`

### B3. Image Sets can hide the photos

- **What:** Image Sets moves photos into a **Related Media** pane. At some widths, that pane is cut off or missing. With Image Sets off, Browse fits.

| Window width tested | Result |
|---|---|
| 1150px and below | Works |
| 1151 to 1220px | Pane is missing, so grouped photos can't be reached |
| 1235 to 1417px | Right side is cut off, including part of **Queue all** |
| 1420px and up | Works |

- **Why:** 1280px and 1366px are common laptop widths. The page can't scroll sideways to show the rest.
- **Cause:** The four columns need more room than the window has. `styles.css:1324` also hides the pane, and the stacked layout at `styles.css:2568` starts too late.
- **Fix:** Start the stacked layout at 1420px, and remove the rule that hides the pane.
- **Picture:** `1366-night/fix-browse-sets@night.png`

### B4. Three dialogs have no side padding

- **What:** In **Edit Indexer**, **TV/Movie details**, and **Import Media**, content starts 1px from the edge. In Edit Indexer, the web address box is 167px wide in a 1,020px dialog, so the address is cut off. Import Media's footer text is cut off too.
- **Why:** You can't check the address you typed. These are core setup steps, and they look broken.
- **Cause:** The dialog bodies have no padding. At `index.html:182`, the address and API key sit outside the form grid.
- **Fix:** Add one shared dialog-body rule with 24px padding. Give the address and API key full-width rows.
- **Picture:** `1366-night/auto-indexer@night.png`

## Important: inconsistent looks

### I1. Text boxes come in several styles

- **What:** Many have a sunken 2px border, 16px corners, and 2px of inner space. Others are flat with 8px corners. In **Add TV or Movie**, Title and Year sit side by side in different styles.
- **Why:** Text touches the box edge, and one control looks like two.
- **Cause:** `styles.css:1184-1188` sets a border color but no border style, so the browser's default shows.
- **Fix:** Use one rule: 1px solid border, 8px corners, 12px side padding, 32px tall (44px on touch screens), plain fill.
- **Picture:** `1366-night/auto-add@night.png`

### I2. Discover doesn't fill the window, and its width jumps

- **What:** In a 1920px window, Discover ends at 1774px on Home, 1638px on Movies, and 1536px on Search. Its scrollbar floats inside the window.
- **Why:** The page shifts each time you change tabs.
- **Cause:** `.discover-workspace` (`styles.css:351`) is missing `flex:1`.
- **Fix:** Add it. Then center the content at one shared width.
- **Picture:** `1920-night/discover-search@night.png`

### I3. Sizes have no shared scale

- **What:** Measured across every screen at laptop size, plus the style files:

| Item | Now | Goal |
|---|---|---|
| Text sizes | 35 | 5 to 7 |
| Text weights | 18 | 3 or 4 |
| Control heights | 23 | 3 |
| Gap, padding, and margin values in the CSS | 367 | About 17 |
| `!important` overrides in the CSS | 586 | Very few |

- **Why:** New style layers were stacked on old ones. This causes many of the other findings.
- **Fix:** Set shared values. Text: 12, 14, 16, 20, 28. Weight: 400, 600, 700. Controls: 32, 40, 44. Spacing: 4, 8, 12, 16, 24, 32. Move one screen at a time and delete the old rules.

### I4. Text is too small

- **What:** 53% of text is under 12px, and 31% is under 11px. The smallest is 8px. About 17% is in ALL CAPS.
- **Why:** It is tiring to read.
- **Fix:** Use 14px for normal text and 12px as the minimum. Keep capitals for short section labels.

### I5. Tabs use two opposite designs

- **What:** Discover and Automation use a green strip with a *dark* selected tab. The sidebar and group list use a dark background with a *green* selected item.
- **Why:** You have to relearn "where am I?" on each page.
- **Fix:** Use a plain strip with a green selected tab everywhere.

## Important: too busy

### I6. Browse controls take over half the window

- **What:** At 1366×768, the first photo starts 406px down. That is **53%** of the window, or about 63% with Browse options open. The gallery shows 76 controls at once. A "0 items selected" bar with seven buttons is always there.
- **Why:** The photos are the point of the page.
- **Fix:**
  1. Show the selection bar only when something is selected (`app.js:4930`). Keep **Select all** in Browse options.
  2. Put view, search, Show, and Status on one row.
  3. Remove the small label above the group name.
- **Picture:** `1366-night/browse-gallery@night.png`

### I7. Downloads puts 21 numbers above the queue

- **What:** Six live numbers, seven engine readings, and eight lifetime totals come first. The queue starts 940px down in a 768px window. At 390px wide, it starts 2,047px down.
- **Why:** People open this page to see the queue.
- **Fix:** Put the queue under the header. Keep speed, time left, and item count. Collapse lifetime totals. Move engine readings to Diagnostics.
- **Picture:** `1366-night/dl-active@night.png`

### I8. The Downloads header is crowded

- **What:** Eight items have similar weight. **Queue mode** looks like a control but can't be changed. **Stop all** sits next to **Pause queue**.
- **Why:** It is hard to scan and easy to press the wrong button.
- **Fix:** Keep **Import NZB** and **Pause queue**. Move the rest into a **More** menu, with **Stop all** set apart. Show Queue mode as plain text.

### I9. Photo cards carry too many marks

- **What:** Completeness (4/4), UNSEEN, and a + button cover each photo. Selection adds a fourth. The 4/4 badge is hard to read: 1.96:1 in Night and 3.29:1 in Light.
- **Why:** The marks cover the photos and mostly repeat the normal case.
- **Fix:** Show a badge only for missing parts. Use a small dot for unseen. Show + on hover, focus, and touch screens.

### I10. Too many main buttons compete

- **What:** Every release row has a filled **Grab & Organize** button, even rejected ones. Every Wanted row has one too. Three Settings pages show two. In TV details, **Save** looks minor beside **Import Media**.
- **Why:** When everything stands out, nothing does.
- **Fix:** Use one filled button per area and outlined buttons in rows. Label rejected releases **Grab anyway**. Make **Save** the main button in TV details.

## Important: confusing flow

### I11. Automation menus repeat

- **What:** Six pages appear in both the sidebar and a nine-tab bar. Setup and Indexers are also header buttons, even on their own pages. The same five numbers repeat on every tab.
- **Why:** Repeats take space and make people ask whether the links differ.
- **Fix:** Keep the six pages in the sidebar. Put Quality Profiles, Indexers, and Setup under **Automation settings**. Show the numbers only on TV and Movies.

### I12. Health and Diagnostics sound alike

- **What:** They sit together in the sidebar. Health covers Automation. Diagnostics covers connections and the engine.
- **Why:** Someone with a problem won't know which to open.
- **Fix:** Merge them into one **Health** page with two tabs.

### I13. Automation tabs open partway down

- **What:** With TV scrolled to 700px, Wanted opened at 463px, the lowest point that page could reach.
- **Why:** You land in the middle and miss the title.
- **Fix:** Reset the scroll position in `activateAutomationTab` (`app.js:6284`).

### I14. Settings can lose edits without warning

- **What:** Clicking outside Settings closes it and drops unsaved edits (`app.js:6061`). Some buttons act right away, beside fields that wait for **Save settings**.
- **Why:** One stray click loses work, and it's unclear what has already happened.
- **Fix:** Ask before dropping edits. Group instant buttons under "These happen right away."

### I15. Automation Setup is one very long page

- **What:** It runs 5.8 screens. Much of it is one narrow column beside empty space, with several Save buttons. It includes internal wording such as "the proven v3.3.1 high-throughput downloader."
- **Why:** New users can't tell what is required.
- **Fix:** Use four steps: **Indexers, Folders, Monitoring, Import rules**. Hide advanced timing.
- **Picture:** `tall-1366-night/auto-setup@night.png`

### I16. Diagnostics buries real problems

- **What:** It runs 3.8 screens, with 30+ internal rows in one column beside empty space. A provider with no issue still gets a red box.
- **Why:** Real problems get lost, and an empty red box looks like an error.
- **Fix:** Start with "Everything is working" or a short problem list. Collapse the rest under **Technical details**. Remove the empty red box.
- **Picture:** `tall-1366-night/diagnostics@night.png`

### I17. Plain browser pop-ups break the look

- **What:** Naming folders, deleting items, and Stop all use basic browser boxes.
- **Why:** They ignore the theme and offer vague choices: OK or Cancel.
- **Fix:** Use the app's own dialog with clear buttons, such as **Delete folder** and **Keep folder**.

## Important: hard to use for some people

### I18. Narrow windows lose labels and controls

**Why:** People can't guess what "P" means or use a 22px search box.

| Where | Problem | Fix |
|---|---|---|
| Browse, 768px and below | Buttons become single letters, such as "P" for Photo NZBs | Use real icons with names and tooltips |
| Downloads, 390px | Search shrinks to 22px wide, and "Post-processing" is cut in half | Stack the toolbar |
| Automation History, 390px | The page scrolls sideways | Wrap long names |
| Calendar month, 768px and below | Days run off the side | Use Guide view |
| Discover Home, 768px | The title overlaps the poster | Add a gap |
| Backup, 390px | Help text becomes a column of single words | Stack text above the button |
| Tab bars, 390px | Later tabs hide behind a scrollbar | Use a dropdown |

### I19. Some controls are hard to find, hit, or hear

- **What:**
  - Four search boxes rely on placeholder text. Four folder boxes in Settings have no name.
  - Pop-up messages aren't announced to screen readers. Standard ones, including errors, vanish after 4.2 seconds.
  - Automation and Discover tabs don't tell screen readers which tab is selected.
  - Discover's Like and Hide buttons are about 20×20px. Calendar's Open button is 18px tall.
- **Why:** Some people can't find, press, or read them in time.
- **Fix:** Add labels and proper tab roles. Announce messages, and keep errors until closed. Make targets at least 24px, or 44px for touch.

## Polish

| ID | Problem | Why | Fix |
|---|---|---|---|
| P1 | **ROOT OFFLINE** is a strip down the whole poster (84×357px). | It covers the poster. | Add `bottom:auto` at `styles.css:564`. |
| P2 | Wanted rows don't line up. | Uneven columns are slow to scan. | Use fixed columns. |
| P3 | History shows "2.8 GBOpen title." Failures have green dots. | Failures look like successes. | Add a gap. Use red and a word for failures. |
| P4 | Calendar legend colors repeat. Indexer on and off dots look the same. Day counts in the month view are too faint (1.58:1 in Night, 2.59:1 in Light). | You can't tell the states apart. | Add words or shapes, not just color. Use the main text color for counts. |
| P5 | Minor buttons stretch while main buttons stay small in Welcome and new-provider screens. | The eye goes to the wrong button. | Right-align both at natural width. |
| P6 | Grammar: "1 finding need review," "1 download need attention," "1 upgrades." | Errors look careless. | Match the word to the number. |
| P7 | Most dialog titles are green, but Settings and Group photos are white. The Easynews background ignores the theme. | Dialogs don't look like one app. | Use one title color and one background. |
| P8 | Small labels repeat titles: "DOWNLOAD STATISTICS / Download Statistics." | Repeats add clutter. | Remove the repeats. |
| P9 | Drawn icons mix with text symbols (⌕ ▦ ☷ ✦). | Symbols change size and weight by font. | Use one icon set. |
| P10 | "Download automation" in Settings opens a page titled "Automation," the same name as the TV and Movies area. | One name means two things. | Rename both **Download rules**. |
| P11 | In Browser & privacy and Smart Categories, labels float away from their fields. | It is unclear what each label belongs to. | Stack each label above its field. |
| P12 | "Find Your Next Watch" reads like an ad. Discover's load error has no Retry button. The stopped-service logo is nearly invisible. | The page is less clear, and errors are a dead end. | Title it **Discover**. Add **Retry**. Fix the logo color. |

## Color and gradients

**Good:** Main text, muted text, accent, and status colors pass in all 30 themes.

**Needs work:**

- **Faint borders:** They are 1.3 to 1.4:1 against their panel. Aim for 3:1 where a border marks a control. The existing `border-strong` color already passes.
- **Blended panels:** Panel against page is only 1.06 to 1.34:1.
- **Too much green:** Tabs, bars, fields, and cards all use it, so green no longer means "selected."
- **Two accents that match:** They look the same, so they can't separate TV from Movies. Use words or icons.
- **Near-twin themes:** Night/Aurora, Slate/Cobalt, Sandstone/Peach, and Light/Arctic. Consider keeping about 12.

| Gradient | Decision |
|---|---|
| Dark shade over posters and photos | **Keep.** It makes text readable. |
| Loading shimmer | **Keep.** It shows loading and stops for reduced motion. |
| Discover detail picture fade | **Keep.** |
| Group list resize handle | **Keep.** It shows you can drag. |
| Discover featured banner | **Fix.** It stays dark in light themes. |
| Empty picture band on a person's page | **Remove.** It adds an empty strip. |
| Viewer background and top bar | **Remove.** Flat color suits photos better. |
| Calendar glow | **Remove.** Decoration only. |

## Spacing, shape, and motion

- **Corners:** Mostly 4, 8, 12, and 16px. Fix strays at 9, 10, 14, and 20px.
- **Library cards:** Posters are so tall that one row fills a laptop screen. Gaps below them are uneven.
- **Alignment:** Library content starts about 16px right of the page title.
- **Page width:** It differs from page to page. Pick one.
- **Motion:** Calm, and it respects reduced motion. Cut 37 timing rules to two speeds: 160ms and 280ms.

## The main flows

| Flow | Works well | Gets in the way |
|---|---|---|
| First run | Three clear steps. Saving a provider leads to the folder step. | **Set up later** is the bigger button. Connection tuning comes before server and login. |
| Browse to download | Clear start screen and right-click menus. | Crowded controls (I6). Image Sets can hide photos (B3). |
| Import an NZB | Clear review with sizes and a running total. | Crowded header (I8). Folder choices are also in Settings. |
| Discover to Automation | Folder, quality, and monitoring sit beside Add. | Six nearby buttons compete. The width jumps (I2). |
| Settings | Theme preview works, and Cancel undoes it. | Stray clicks lose edits (I14). Advanced is only two links. |

## Earlier claims, rechecked

These come from `docs/VALIDATION_REPORT.md`.

| Claim | Result |
|---|---|
| Browse tools appear after you choose a group | **True** |
| 15 light and 15 dark themes | **True** |
| Cancel restores the old theme | **True in code** |
| Dialogs are named and receive focus | **True** (focus read in code) |
| Sampled text colors pass | **True for main colors.** It missed B1, I9, and P12 |
| No sideways page overflow | **True for the page.** Panes inside it are cut off (B2, B3, I18) |
| Controls, cards, and dialogs share corner sizes | **Partly.** Text boxes don't (I1) |

## Strengths

1. **Accessible base.** Named dialogs, visible focus, keyboard menus, and reduced motion.
2. **Strong themes.** Core colors are readable in all 30.
3. **Clear, safe wording.** For example, "Media is never deleted automatically."
4. **Helpful failures.** A failed download says what happened and what to do.

## Highest-leverage change

**Create one shared set of rules for dialogs, fields, and page layout. Then delete the old style layers.** This fixes B4, I1, and I2, and makes I3, I4, and I5 much easier.

**Fastest wins:** B1, P1, and I13 are tiny changes.

## Limits of this audit

- **Data:** All data was made up. No live provider, real library, or real photos.
- **Browser:** Chrome only. Not Firefox, Edge, the tray menu, the installer, or the Windows folder picker.
- **People:** No user testing and no real screen reader. Flows were checked from screens and code.
- **Themes:** Night was viewed at four sizes and Light at laptop size. Black was viewed on seven screens. All 30 were measured for core colors and for the photo details panel.
- **About:** Seen only while loading.

Some oddities came from the sample data and are **not** bugs: missing logos, "Add a provider to start browsing," an Indexers count of 0, and "Season undefined." Screens that were staged wrong were captured again. Their names start with `fix-`.

## Every screen checked

**95 captures.** Pictures are in `build/ui-audit/1366-night/`. Each file is named `<screen>@night.png`. That folder is on this computer only, because Git ignores it.

The same names repeat in `1920-night`, `768-night`, and `390-night`. `1366-light` has all but five of the re-captured screens. Eighteen long screens also have full-height copies in `tall-1366-night`.

### Browse

| Screen | Findings |
|---|---|
| `browse-allposts` | I3, I4, I6, I18, P9 |
| `browse-archives` | I3, I4, I6, I18, P9 |
| `browse-bookmarks` | I3, I4, I6, I17, I18, P9 |
| `browse-empty` | I3, I4, I6, I18, P9 |
| `browse-gallery` | I3, I4, I6, I9, I18, P9 |
| `browse-groups-drawer` | I3, I4, I6, I18, P9 |
| `browse-list` | I3, I4, I6, I18, P9 |
| `browse-loading` | I3, I4, I6, I18, P9 |
| `browse-options-open` | I3, I4, I6, I18, P9 |
| `browse-recent` | I3, I4, I6, I17, I18, P9 |
| `browse-searchhistory` | I3, I4, I6, I18, I19, P9 |
| `browse-selection` | I3, I4, I6, I9, I18, P9 |
| `browse-sets` | I3, I4, I6, I18, P9 |

### Right-click menus

| Screen | Findings |
|---|---|
| `menu-bookmarkfolder` | I4, I17 |
| `menu-download` | I4 |
| `menu-gallery` | I4 |
| `menu-group` | I4 |
| `menu-tab` | I4 |

### Photo viewer

| Screen | Findings |
|---|---|
| `viewer` | B1, B2 |
| `viewer-info` | B1, B2 |

### Discover

| Screen | Findings |
|---|---|
| `discover-detail` | I2, I4, I5, I10, P12 |
| `discover-detail-owned` | I2, I4, I5, I10, P12 |
| `discover-empty` | I2, I4, I5, P12 |
| `discover-foryou` | I2, I4, I5, I19, P12 |
| `discover-home` | I2, I4, I5, I18, P12 |
| `discover-loading` | I2, I4, I5, P12 |
| `discover-movies` | I2, I4, I5, P12 |
| `discover-new` | I2, I4, I5, P12 |
| `discover-person` | I2, I4, I5, P12 |
| `discover-search` | I2, I4, I5, I19, P12 |
| `discover-tv` | I2, I4, I5, P12 |

### Automation

| Screen | Findings |
|---|---|
| `auto-add` | I1, I3, I4, I11, I13 |
| `auto-calendar` | I3, I4, I11, I13, P4 |
| `auto-calendar-month` | I3, I4, I11, I13, I18, I19, P4 |
| `auto-empty` | I3, I4, I10, I11, I13 |
| `auto-health` | I3, I4, I11, I12, I13, P6 |
| `auto-history` | I3, I4, I11, I13, I18, P3 |
| `auto-indexer` | B4, I1, I3, I4, I11, I13, I17 |
| `auto-indexers` | I3, I4, I11, I13, P4 |
| `auto-integrity` | I3, I4, I11, I13, I17, P6 |
| `auto-item-movie` | B4, I3, I4, I10, I11, I13, I17 |
| `auto-item-tv` | B4, I3, I4, I10, I11, I13, I17 |
| `auto-manual-import` | B4, I1, I3, I4, I11, I13 |
| `auto-movies` | I3, I4, I11, I13 |
| `auto-profile` | I1, I3, I4, I11, I13, I17 |
| `auto-profiles` | I3, I4, I11, I13 |
| `auto-release-search` | I3, I4, I10, I11, I13 |
| `auto-scan` | I3, I4, I11, I13, P1 |
| `auto-setup` | I3, I4, I11, I13, I15 |
| `auto-setup-continuous` | I3, I4, I11, I13, I15 |
| `auto-tv` | I3, I4, I11, I13, P1 |
| `auto-wanted` | I3, I4, I10, I11, I13, P2 |

### Downloads

| Screen | Findings |
|---|---|
| `dl-active` | I4, I7, I8, I18 |
| `dl-completed` | I4, I7, I8, I18 |
| `dl-empty` | I4, I7, I8, I18 |
| `dl-expanded` | I4, I7, I8, I18 |
| `dl-failed` | I4, I7, I8, I18 |
| `dl-list` | I4, I7, I8, I18 |
| `dl-post` | I4, I7, I8, I18 |
| `dl-queued` | I4, I7, I8, I18 |
| `dl-selection` | I4, I7, I8, I18, P6 |

### Diagnostics

| Screen | Findings |
|---|---|
| `diagnostics` | I12, I16 |

### Settings

| Screen | Findings |
|---|---|
| `settings-advanced` | I10, I14 |
| `settings-automation` | I1, I14, I19, P10, P11 |
| `settings-background` | I10, I14 |
| `settings-backup` | I1, I10, I14, I18 |
| `settings-browser` | I14, P11 |
| `settings-browsing` | I14 |
| `settings-downloads` | I14 |
| `settings-general` | I14 |
| `settings-post` | I14 |
| `settings-storage` | I14 |
| `settings-themes` | I14 |

### Dialogs

| Screen | Findings |
|---|---|
| `modal-about` | P7 |
| `modal-easynews` | I1, P7 |
| `modal-groupsearch` | P7 |
| `modal-groupsearch-running` | P7 |
| `modal-nzb` | I1, P7 |
| `modal-password` | I1, P7 |
| `modal-photogroup` | I1, P5, P7 |
| `modal-provider` | I17, P5, P7 |
| `modal-welcome-1` | P5, P7 |
| `modal-welcome-2` | P5, P7 |
| `modal-welcome-3` | P5, P7 |

### Pop-up messages

| Screen | Findings |
|---|---|
| `toasts` | I19 |

### Service screen

| Screen | Findings |
|---|---|
| `service-overlay` | P12 |

### Captured again with corrected sample data

| Screen | Findings |
|---|---|
| `fix-browse-empty` | None |
| `fix-browse-sets` | B3, I6 |
| `fix-discover-width` | I2 |
| `fix-groupsearch-idle` | None |
| `fix-item-tv` | B4, I10 |
| `fix-manual-import` | B4, I1 |
| `fix-provider-edit` | I17 |
| `fix-viewer-info` | B1, B2 |
| `fix-viewer-real` | B1, B2 |
