'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const { performance } = require('node:perf_hooks');

const staticRoot = path.resolve(__dirname, '../../src/app/static');
const source = fs.readFileSync(path.join(staticRoot, 'app.js'), 'utf8');
const sorts = ['newest', 'oldest', 'size_desc', 'size_asc', 'subject_asc', 'subject_desc', 'poster_asc'];

function sourceRange(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert(first >= 0 && last > first, `Missing source range ${start}`);
  return source.slice(first, last);
}

function image(number, filename = 'Landscape.jpg') {
  return {
    article: number, message_id: `<fixture-${number}@test>`, group: 'alt.fixture',
    date: number % 19 === 0 ? 'invalid-date' : new Date(Date.UTC(2025, 0, 1, 0, 0, number)).toISOString(),
    subject: filename, from: 'Test Provider <poster@example.test>', bytes: 102400 + number % 37,
    complete: true, segment_count: 1, segment_total: 1,
    media: { kind: 'image', filename, extension: 'jpg' },
    segments: [{ message_id: `<fixture-${number}@test>`, bytes: 102400 }]
  };
}

function legacyCompare(sort) {
  const date = a => Date.parse(a.date) || Number(a.article);
  const lower = s => String(s).toLocaleLowerCase();
  return (a, b) => {
    const newest = b.article - a.article;
    if (sort === 'oldest') return date(a) - date(b) || -newest;
    if (sort === 'size_desc') return b.bytes - a.bytes || newest;
    if (sort === 'size_asc') return a.bytes - b.bytes || newest;
    if (sort === 'subject_asc') return lower(a.subject).localeCompare(lower(b.subject)) || newest;
    if (sort === 'subject_desc') return lower(b.subject).localeCompare(lower(a.subject)) || newest;
    if (sort === 'poster_asc') return lower(a.from).localeCompare(lower(b.from)) || newest;
    return date(b) - date(a) || newest;
  };
}

function validateModel(count) {
  const state = {
    articles: [], selectedItems: new Map(), thumbQueue: [], thumbQueued: new Set(),
    mediaSetIndexBuckets: new Map()
  };
  const els = { articleSort: { value: 'newest' } };
  const loadModel = new Function('state', 'els', 'performance', [
    'const perfRecord = () => {}, articleGroup = a => a.group, articleKey = a => a?.message_id;',
    sourceRange('function mergeArticleDetails(', 'let articleIndexSource='),
    sourceRange('let articleIndexSource=', 'function summarizeLoadedArticles('),
    sourceRange('function invalidateGalleryThumbnailIndices(', 'function parseQuickQuery('),
    sourceRange('function mediaSetNormalizeBase(', 'function mediaSetTitle('),
    'return { sortArticles, appendSortedArticles, loadedArticlePosition, resetMediaSetIndex, buildMediaSets, appendMediaSetIndex, mediaSetKey };',
  ].join('\n'));
  const ctx = loadModel(state, els, performance);
  for (const sort of sorts) {
    els.articleSort.value = sort;
    const rows = Array.from({ length: 55 }, (_, i) => image(i + 1, `Album ${i % 5}.jpg`));
    state.articles = rows.slice(0, 40);
    ctx.sortArticles(false);
    const replacement = { ...rows[8], article: 77, subject: 'Changed', bytes: 999999 };
    state.selectedItems.set(replacement.message_id, rows[8]);
    const expected = [...rows];
    expected[8] = replacement;
    expected.sort((a, b) => {
      if (sort === 'oldest' || sort === 'newest') {
        const invalid = Number(!Number.isFinite(Date.parse(a.date))) - Number(!Number.isFinite(Date.parse(b.date)));
        if (invalid) return invalid;
      }
      return legacyCompare(sort)(a, b);
    });
    ctx.appendSortedArticles([...rows.slice(39), replacement, rows.at(-1)]);
    assert.deepEqual(Array.from(state.articles), expected, sort);
    assert.equal(state.selectedItems.get(replacement.message_id), replacement);
    expected.forEach((a, i) => assert.equal(ctx.loadedArticlePosition(a.message_id), i));
  }
  const sameNumber = { ...image(1), message_id: 'ordered-tie' };
  const tied = [image(1), image(2), sameNumber, image(3)];
  state.articles = tied.slice();
  els.articleSort.value = 'newest';
  ctx.sortArticles(false);
  els.articleSort.value = 'oldest';
  ctx.sortArticles(false);
  assert.deepEqual(Array.from(state.articles), tied.slice().sort(legacyCompare('oldest')), 'Reversing date sort preserves ties');

  ctx.resetMediaSetIndex();
  const set = [image(1, 'Sunset001.jpg'), image(2, 'Sunset002.jpg'), image(3, 'Sunset003.jpg')];
  const items = set.map((a, index) => ({ a, index }));
  state.articles = set.slice(0, 2);
  const partial = ctx.buildMediaSets(items.slice(0, 2));
  assert.equal(partial.ungrouped.length, 2);
  state.articles.push(set[2]);
  const promoted = ctx.appendMediaSetIndex(items.slice(2));
  const key = ctx.mediaSetKey(set[0]);
  const members = promoted.groupMap.get(key).members;
  assert.equal(promoted.promoted, true);
  assert.equal(promoted.ungroupedCount, 0);
  assert.equal(ctx.buildMediaSets([...items].reverse()).groupMap.get(key).members, members, 'Reorder reuses membership');
  set[2].media.filename = 'Desert003.jpg';
  state.articles = set.slice();
  assert.equal(ctx.buildMediaSets(items).ungrouped.length, 3, 'Resolved filename can move a set member');
  set[2].media.filename = 'Sunset003.jpg';
  state.articles = set.slice();
  assert.equal(ctx.buildMediaSets(items).groups.length, 1, 'Resolved member can rejoin');
  assert.equal(ctx.buildMediaSets(items.slice(0, 2)).groups[0].members.length, 2, 'Filter preserves qualification and uses only visible members');

  // Keep payload construction and the initial index outside the measured steady-state append.
  els.articleSort.value = 'newest';
  const rows = Array.from({ length: count }, (_, i) => ({
    article: i + 1, message_id: String(i + 1), date: new Date(1735689600000 + ((i * 65537) % count) * 1000).toISOString()
  }));
  state.articles = rows.slice();
  let start = performance.now();
  ctx.sortArticles(false);
  const coldSort = performance.now() - start;
  ctx.loadedArticlePosition(String(count));
  const duplicates = state.articles.slice(0, 300).map(a => ({ ...a }));
  const older = Array.from({ length: 300 }, (_, i) => ({ article: -i, message_id: `older-${i}`, date: '2024-12-01' }));
  start = performance.now();
  for (let i = 0; i < 5; i++) assert.equal(ctx.appendSortedArticles(duplicates).appended.length, 0);
  const duplicateMs = (performance.now() - start) / 5;
  start = performance.now();
  assert.equal(ctx.appendSortedArticles(older).appended.length, 300);
  const tailMs = performance.now() - start;
  const reverseBaseline = state.articles.slice();
  start = performance.now();
  els.articleSort.value = 'oldest';
  ctx.sortArticles(false);
  const warmSort = performance.now() - start;
  start = performance.now();
  reverseBaseline.sort(legacyCompare('oldest'));
  const legacyReverse = performance.now() - start;
  start = performance.now();
  rows.sort(legacyCompare('newest'));
  const legacyCold = performance.now() - start;
  console.log(JSON.stringify({
    headers: count, cold_sort_ms: coldSort, legacy_cold_sort_ms: legacyCold,
    reverse_sort_ms: warmSort, legacy_reverse_sort_ms: legacyReverse,
    duplicate_append_ms: duplicateMs, new_tail_ms: tailMs, peak_rss_mib: process.resourceUsage().maxRSS / 1024,
  }));
}

async function browserFixture(makeImage, sortModes) {
  const check = (result, message) => { if (!result) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const delay = () => new Promise(resolve => setTimeout(resolve, 40));
  const root = els.articlesList;
  const cards = () => [...root.querySelectorAll('.media-card')];
  const closeTo = (a, b) => Math.abs(a - b) < 2;
  const numbers = entries => entries.map(a => a.article);
  const measurements = [];
  const requests = { thumbnails: 0, active: 0, peakActive: 0, headers: 0 };
  let nextPage = [];

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 300;
  const drawing = canvas.getContext('2d');
  const pixels = drawing.createImageData(300, 300);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = i % 251;
    pixels.data[i + 1] = (i * 19) % 253;
    pixels.data[i + 2] = (i * 37) % 239;
    pixels.data[i + 3] = 255;
  }
  drawing.putImageData(pixels, 0, 0);
  const thumbnail = canvas.toDataURL();
  let rejectEdits=false;
  window.fetch = async (url, options) => {
    let body = {};
    if (url === '/api/settings/save' && options?.body) {
      const patch=JSON.parse(options.body).browse_edit_patch;
      if(patch && rejectEdits)return new Response('{}',{status:503});
      body={browse_edits:patch||[]};
    } else if (url === '/api/thumbnail/image') {
      requests.thumbnails++;
      requests.peakActive = Math.max(requests.peakActive, ++requests.active);
      await delay();
      requests.active--;
      body = { thumbnail_url: thumbnail, width: 300, height: 300 };
    } else if (url === '/api/preview/prepare') {
      body = { url: thumbnail, width: 300, height: 300 };
    } else if (url === '/api/articles') {
      requests.headers++;
      body = { articles: nextPage, paging: { page: JSON.parse(options.body).page, has_older: false } };
    }
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  };

  state.providerId = 'fixture';
  state.selectedGroup = 'alt.fixture';
  state.articlePaging = { page: 1, has_older: false };
  state.nameResolutionAutoRemaining = 0;
  els.contentFilter.value = 'images';
  root.style.cssText = 'width:1200px;height:650px!important;flex:none';
  for (const size of [300, 2000, 10000]) {
    state.articles = Array.from({ length: size }, (_, i) => makeImage(i + 1));
    for (const sort of (size === 10000 ? sortModes : sortModes.slice(0, 2))) {
      els.articleSort.value = sort;
      sortArticles(false);
      const started = performance.now();
      renderArticles({ preserveScroll: false });
      const first = cards()[0];
      check(first?.getBoundingClientRect().height > 0, 'First card needs layout');
      const renderLayout = performance.now() - started;
      const top = cards().length, elements = root.querySelectorAll('*').length;
      check(first.dataset.articleKey === articleKey(state.articles[0]), 'First item must match active sort');
      root.scrollTop = root.scrollHeight;
      paintMediaWindow(galleryWindow);
      const bottom = cards().length;
      check(cards().at(-1)?.dataset.articleKey === articleKey(state.articles.at(-1)), 'Last result must be reachable');
      check(top <= 620 && bottom <= 620, 'Both ends need bounded live cards');
      root.scrollTop = 0;
      paintMediaWindow(galleryWindow);
      check(cards()[0]?.dataset.articleKey === articleKey(state.articles[0]), 'Earlier results must remount');
      measurements.push({ size, sort, render_layout_ms: renderLayout, top, bottom, elements });
    }
  }

  // The append scenario requires a true date tail. The measurements above
  // exercise malformed dates, which sort after the valid date range.
  state.articles = state.articles.map(a => a.date === 'invalid-date'
    ? { ...a, date: new Date(Date.UTC(2025, 0, 1, 0, 0, a.article)).toISOString() } : a);
  els.articleSort.value = 'oldest';
  sortArticles(false);
  renderArticles({ preserveScroll: false });
  root.scrollTop = root.scrollHeight * .46;
  await frame();
  await frame();
  const anchor = captureBrowseAnchor();
  check(anchor?.key, 'Scrolling must mount a visible key');
  const selected = galleryWindow.nodes.get(anchor.key).node;
  selected.click();
  check(state.selectedItems.has(anchor.key), 'Card click must select the stable article');
  state.continuousMode = true;
  nextPage = Array.from({ length: 300 }, (_, i) => makeImage(10001 + i)).map(
    a => ({ ...a, date: '2025-06-01T00:00:00Z' })
  );
  await loadArticles({ page: 2, append: true });
  check(requests.headers === 1 && state.articles.length === 10300, 'A real append must load one page');
  check(state.selectedItems.has(anchor.key), 'Page append must preserve selection');
  check(closeTo(captureBrowseAnchor().offset, anchor.offset), 'Page append must preserve viewport offset');
  check(galleryWindow.nodes.get(anchor.key).node === selected, 'Tail append must preserve mounted cards');

  root.scrollTop = root.scrollHeight;
  await frame();
  await frame();
  check(!galleryWindow.nodes.has(anchor.key), 'Moving away must unmount the selected card');
  const before = performance.now();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const keyboardMs = performance.now() - before;
  await frame();
  const inputToFrameMs = performance.now() - before;
  const active = galleryWindow.nodes.get(state.selectedArticleKey)?.node;
  check(active?.classList.contains('keyboard-active'), 'Keyboard navigation must mount an offscreen row');
  check(state.selectedItems.has(anchor.key), 'Keyboard movement must retain multiselection');
  active.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await delay();
  check(state.viewerOpen && state.viewerKey === active.dataset.articleKey, 'Remounted card must open its own image');
  const viewerStart = state.viewerKey;
  navigateViewer(1);
  check(state.viewerKey !== viewerStart, 'Viewer must traverse the loaded collection');
  closeMediaViewer();
  await frame();
  await frame();
  check(state.selectedArticleKey === viewerStart, 'Closing the viewer must return to the originating card');

  const reorder = captureBrowseAnchor();
  nextPage = [makeImage(10301)];
  const pendingAppend = loadArticles({ page: 3, append: true });
  els.articleSort.value = 'newest';
  sortArticles();
  check(state.selectedItems.has(anchor.key), 'Reorder must preserve identity');
  const reordered = galleryWindow.nodes.get(reorder.key)?.node;
  check(reordered, 'Reorder anchor missing ' + JSON.stringify({
    reorder, position: galleryWindow.positions.get(reorder.key), scroll: root.scrollTop,
    height: root.scrollHeight, visible: captureBrowseAnchor(),
  }));
  check(closeTo(reordered.getBoundingClientRect().top - root.getBoundingClientRect().top,
    reorder.offset), 'Reorder must keep the anchor at the same offset');
  await pendingAppend;
  check(requests.headers === 2 && state.articlePage === 3 && state.articles.length === 10301 &&
    !state.continuousLoading, 'Changing sort while an append runs must preserve the returned page');
  const resize = captureBrowseAnchor();
  root.style.width = '840px';
  await frame();
  await frame();
  check(galleryWindow.nodes.has(resize.key), 'Resize must retain the anchored card');

  state.groupRelatedMedia = true;
  state.articles = Array.from({ length: 3600 }, (_, i) => makeImage(i + 1,
    `Set ${Math.floor(i / 3)} ${i % 3 + 1}.jpg`));
  sortArticles(false);
  renderArticles({ preserveScroll: false });
  check(relatedMediaWindow.items.length === 1200 && galleryWindow.items.length === 0, 'All sets must be indexed across both panes');
  const setsTop = relatedMediaWindow.nodes.size;
  els.previewContent.scrollTop = els.previewContent.scrollHeight;
  await frame();
  await frame();
  const setsBottom = relatedMediaWindow.nodes.size;
  const last = relatedMediaWindow.items.at(-1);
  check(setsTop <= 30 && setsBottom <= 30 && relatedMediaWindow.nodes.has(last.key), 'Related Media must window every set');
  relatedMediaWindow.nodes.get(last.key).node.querySelector('.set-open-btn').click();
  await delay();
  check(state.viewerOpen && viewerItems().length === 3 && state.activeMediaSetKey === last.key, 'Set viewer scope must survive remount');
  check(numbers(viewerItems()).every(n => n <= 3), 'Set viewer must keep the correct members');
  closeMediaViewer();
  await frame();
  await frame();
  state.groupRelatedMedia = false;
  state.continuousMode = false;
  resetMediaSetIndex();
  root.style.width = '330px';
  state.articles = Array.from({ length: 100000 }, (_, i) => makeImage(i + 1));
  sortArticles(false);
  renderArticles({ preserveScroll: false });
  check(galleryWindow.layout.ratio > 1, 'Narrow 100k gallery should exceed Chromium layout height');
  check(cards()[0]?.dataset.articleKey === articleKey(state.articles[0]), 'Scaled scroll must start with the first article');
  root.scrollTop = root.scrollHeight;
  await frame();
  await frame();
  check(cards().at(-1)?.dataset.articleKey === articleKey(state.articles.at(-1)),
    'Scaled scroll must reach the last article ' + JSON.stringify({
      last: cards().at(-1)?.dataset.articleKey, scroll: root.scrollTop, height: root.scrollHeight,
      ratio: galleryWindow.layout.ratio,
    }));
  const middleKey = articleKey(state.articles[48882]);
  setMediaWindowPosition(galleryWindow, middleKey, 0);
  const scaled = galleryWindow.nodes.get(middleKey)?.node;
  check(scaled && closeTo(scaled.getBoundingClientRect().top, root.getBoundingClientRect().top),
    'An arbitrary key in a scaled window must restore to the intended offset');
  check(requests.peakActive <= 5, 'Thumbnail HTTP admission limit must hold');
  check(state.thumbQueue.length <= cards().length, 'Detached cards must not retain queued work');
  const paintEntries = performance.getEntriesByType('paint').map(entry => ({ name: entry.name, ms: entry.startTime }));
  const photos = [1,2,3,4].map(i => makeImage(i, 'Trip_' + i + '.jpg'));
  photos[3].from = 'Another sender';
  state.articles = photos;
  state.selectedGroup = photos[0].group;
  els.contentFilter.value = 'images';
  state.articleSearchTerm = '';
  state.articleStatusFilter = 'all';
  state.groupRelatedMedia = false;
  renderArticles();
  const photo = photos[0];
  const menuCard = root.querySelector('.media-card');
  check(menuCard?.title.includes('Resolution:') && menuCard.title.includes('Poster:'), 'Rich gallery tooltip');
  menuCard.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true }));
  const groupAction = [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.includes('Group photos'));
  check(groupAction,'Group photos context action');
  groupAction.click();
  check($('photoGroupPrefix').value === 'Trip' && $('photoGroupSender').checked, 'Suggested prefix and sender');
  $('photoGroupApply').click();
  await browseEditWrites;
  const custom = mediaSetKey(photo);
  check(mediaSetGroupByKey(custom)?.members.length === 3, 'Custom sender-separated photo group');
  photos.forEach((a,i)=>{a.subject='Trip report';a.date=new Date(i*60000+(i>1?3600000:0)).toISOString()});
  openPhotoGrouping(photo,[photo]);
  $('photoGroupScope').value='all';
  $('photoGroupField').value='subject';
  $('photoGroupSender').checked=false;
  $('photoGroupGap').value='2';
  $('photoGroupForm').dispatchEvent(new Event('input'));
  check($('photoGroupCount').textContent==='4 photos in 2 groups','Subject and adjacent time gap partition');
  $('photoGroupApply').click();
  await browseEditWrites;
  check(mediaSetKey(photo)!==mediaSetKey(photos[2]),'Time-separated groups have distinct identities');
  openPhotoGrouping(photo,[{...photo},{...photos[3]}]);
  check($('photoGroupScope').value === 'selected', 'Multi-select group default');
  $('photoGroupApply').click();
  await browseEditWrites;
  check(mediaSetKey(photo) === mediaSetKey(photos[3]), 'Explicit group across senders');
  window.confirmAction = async () => true;
  rejectEdits=true;
  await deleteBrowsePosts([photo,photos[1]]);
  await browseEditWrites;
  check(filteredArticles().length===4,'A failed save must keep unsaved posts visible');
  rejectEdits=false;
  await deleteBrowsePosts([photo,photos[1]]);
  await browseEditWrites;
  check(filteredArticles().length === 2 && browseEdits.size === 4, 'Grouped local deletion persists');
  state.showBlockedPosters = true;
  filteredArticles();
  mutePoster(photos[3].from,true);
  check(filteredArticles().length === 1 && !state.showBlockedPosters, 'Blocking immediately removes visible sender');
  return { measurements, setsTop, setsBottom, keyboardMs, inputToFrameMs, requests, paintEntries,
    browserHeapMiB: performance.memory?.usedJSHeapSize / 1048576 };
}

async function waitForPage(browser, profile) {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120 && browser.exitCode === null; i++) {
    if (fs.existsSync(portFile)) {
      let port = '';
      // Windows may lock the file while the browser is still writing it.
      try { [port] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/); } catch { }
      if (Number(port)) {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        const page = (await response.json()).find(target => target.type === 'page');
        if (page) return page.webSocketDebuggerUrl;
      }
    }
    await sleep(50);
  }
  throw Error('The disposable browser did not start its DevTools session');
}

function browserCommand(socket, method, params = {}, timeoutMs = 15000) {
  const id = ++browserCommand.sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error(`Browser command timed out: ${method}`)), timeoutMs);
    const listener = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id !== id) return;
      socket.removeEventListener('message', listener);
      clearTimeout(timeout);
      if (message.error) reject(Error(message.error.message));
      else resolve(message.result);
    };
    socket.addEventListener('message', listener);
    socket.send(JSON.stringify({ id, method, params }));
  });
}
browserCommand.sequence = 0;

async function phase6Fixture(makeImage) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const eventually = async condition => {
    for (let i = 0; i < 420 && !condition(); i++) await delay(20);
    check(condition(), 'Expected browser state was never reached');
  };
  const requests = [];
  const prefs = {};
  let revision = 0, mode = 'normal', releaseOldSession, pendingOldSession, releasePreference;
  let providerResult = null, archiveSubmissions = 0, releasePreview = null, holdPreview = false, transientFailure = false;
  const headerIndexState = { enabled: false, groupEnabled: false, totalArticles: 12, limitMb: 256 };
  const previewDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
  state.settingsData = { article_limit: 300, thumbnail_size: 'medium', content_filter: 'images' };
  groupSettingsRevision = 'fixture:0';
  lastUiSettings = uiSettingsSnapshot();
  window.fetch = async (url, options) => {
    let result = {}, status = 200;
    const payload = typeof options?.body === 'string' ? JSON.parse(options.body) : {};
    if (url === '/api/preview/prepare') {
      if (holdPreview) {
        await new Promise((resolve, reject) => {
          releasePreview = resolve;
          options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });
      }
      result = { url: previewDataUrl, size: 1200, cached: false };
    } else if (url === '/api/settings/save' && payload.group_state_patch) {
      const patch = payload.group_state_patch;
      if (patch.key.endsWith('::alt.fast') && patch.fields.thumbnail_size === 'large') {
        await new Promise(resolve => { releasePreference = resolve; });
      }
      prefs[patch.key] = { ...prefs[patch.key], ...patch.fields };
      result = { group_states: prefs, settings_revision: `fixture:${++revision}` };
    } else if (url === '/api/browse/session' && payload.group === 'alt.slow' && !payload.stop) {
      pendingOldSession = true;
      await new Promise(resolve => { releaseOldSession = resolve; });
    } else if (url === '/api/groups') {
      result = { groups: [], total: 0, elapsed_ms: 0 };
    } else if (url === '/api/providers' && providerResult) {
      result = { providers: providerResult };
    } else if (url === '/api/nzb/inspect') {
      result = { token: 'fixture-nzb', name: 'Example Archive', files: [
        { index: 0, filename: 'Verified.part01.rar', default_selected: true },
        { index: 1, filename: 'Repost.part01.rar', default_selected: true }
      ] };
    } else if (url === '/api/articles/archive-recovery/review') {
      check(payload.token === 'fixture-nzb' && payload.volumes.length === 1, 'Compare uses the selected visible archive');
      result = { review: 'fixture-review', download_provider: 'Fixture provider', matches: [{ index: 0, additional: 1 }] };
    } else if (url === '/api/articles/archive-nearby') {
      check(payload.segments.length === 1 && payload.article > 0, 'Nearby search uses the selected volume as an anchor');
      result = { checks: [
        { provider: 'Fixture', headers: 80, range_complete: true, matches: [{ part: 2, message_id: '<part-two@fixture.invalid>' }] },
        { provider: 'Backup', reason: 'No local article number', matches: [] }
      ] };
    } else if (url === '/api/articles/archive-recovery/queue') {
      check(payload.review === 'fixture-review' && payload.selected.join(',') === '0', 'Only the exact match is queued');
      archiveSubmissions++;
      result = { added: [{ id: 'archive-recovery' }] };
    } else if (url === '/api/app/open-easynews') {
      check(Object.keys(payload).length === 0, 'Launching the site never sends the search text');
      result = { native: false };
    } else if (url.startsWith('/api/header-index/status')) {
      result = {
        ok: true,
        enabled: headerIndexState.enabled,
        fts5_available: true,
        limit_mb: headerIndexState.limitMb,
        disk_bytes: headerIndexState.enabled ? 65536 : 0,
        total_articles: headerIndexState.enabled ? headerIndexState.totalArticles : 0,
        groups: headerIndexState.enabled ? [{ group_name: state.selectedGroup, enabled: headerIndexState.groupEnabled, total_articles: headerIndexState.totalArticles, ranges: [[1, 12]] }] : [],
        group: { group_name: state.selectedGroup, enabled: headerIndexState.groupEnabled, total_articles: headerIndexState.totalArticles, ranges: [[1, 12]] },
      };
    } else if (url === '/api/header-index/group') {
      headerIndexState.groupEnabled = Boolean(payload.enabled);
      result = { ok: true, group: { group_name: payload.group, enabled: headerIndexState.groupEnabled, total_articles: headerIndexState.totalArticles, ranges: [[1, 12]] } };
    } else if (url === '/api/header-index/search') {
      result = {
        ok: true, source: 'local_index', articles: [makeImage(777, 'LocalIndexedPoster.jpg')],
        total: 1, page: 1, page_count: 1, groups_searched: [state.selectedGroup],
        coverage: [{ group_name: state.selectedGroup, total_articles: headerIndexState.totalArticles, ranges: [[1, 12]] }],
      };
    } else if (url === '/api/header-index/clear' || url === '/api/header-index/rebuild') {
      result = { ok: true, removed_articles: headerIndexState.totalArticles, integrity: 'ok' };
    } else if (url === '/api/nzb/image-gallery') {
      check(payload.tokens?.length === 2 && payload.group === state.selectedGroup, 'Both chosen NZBs must reach the gallery import');
      result = { search: { id: 'fixture-photo-nzb', source: 'nzb', status: 'completed' } };
    } else if (url === '/api/group-search/status' && payload.id === '0123456789abcdef0123') {
      result = { search: { id: payload.id, status: 'cancelled', group: state.selectedGroup, provider_id: state.providerId,
        filters: { kind: 'images' }, match_posts: 3000 } };
    } else if (url === '/api/group-search/results') {
      const linked = payload.id === '0123456789abcdef0123';
      const imported = payload.id === 'fixture-photo-nzb';
      result = { articles: [makeImage(21)], search: { id: linked || imported ? payload.id : 'audit-search',
        source: imported ? 'nzb' : 'headers', status: linked ? 'cancelled' : 'completed',
        query: linked || imported ? '' : 'fixture', filters: linked || imported ? { kind: 'images' } : {} },
        paging: { page: 1, page_count: linked || imported ? 2 : 1, mode: 'search',
          result_count: imported ? 2500 : linked ? 3000 : 1, start: 1, end: 1 } };
    } else if (url === '/api/articles') {
      requests.push(payload);
      const page = mode === 'repeat' && payload.page > 1 ? 1 : payload.page;
      const start = payload.direction === 'oldest' ? (page - 1) * 300 + 1 : 1000001 - page * 300;
      const image = makeImage(start);
      if (mode === 'image-empty' || (mode === 'image-gap' && (page < 3 || page > 7 || page === 4))) {
        image.media = { kind: 'file', extension: 'rar', filename: `Fixture-${page}.rar` };
      }
      const visible = mode === 'empty' ? [] : [image];
      const pageCount = mode === 'image-gap' ? 10 : mode === 'image-empty' ? 5 : 4;
      result = { articles: visible, header_positions: 300,
        paging: { page, page_count: pageCount, has_next: page < pageCount, next_page: page + 1,
          direction: payload.direction, start, end: start + 299, low: 1, high: 1000000 } };
      if (mode === 'failure' && payload.page > 1) { status = 422; result = { error: 'Fixture provider rejected the scan' }; }
      if (mode === 'transient' && payload.page === 2 && !transientFailure) {
        transientFailure = true; status = 502; result = { error: 'Temporary provider disconnect' };
      }
      if (mode === 'sparse-packages') {
        result.articles = Array.from({ length: 7 }, (_, i) => ({
          ...makeImage(start + i, `Fixture-${i}.jpg`), complete: i < 2,
          segment_total: i < 2 ? 1 : 10,
        }));
        result.header_positions = 360;
        result.raw_header_count = 19;
        Object.assign(result.paging, { smart_binary_scan: true, page_count: 1659667, high: 497900000 });
      }
    }
    return new Response(JSON.stringify(result), { status });
  };

  state.selectedGroup = 'alt.first';
  state.providerId = 'fixture';
  state.providers = [{ id: 'fixture' }, { id: 'secondary' }];
  els.providerSelect.innerHTML = '<option value="fixture">Fixture</option><option value="secondary">Secondary</option>';
  state.browserTabs = [{ id: 'other-tab', group: 'alt.second', provider_id: 'secondary', title: 'Second' }];
  applyStoredGroupControls({ article_sort: 'oldest', content_filter: 'all', article_limit: 1000, thumbnail_size: 'xlarge' });
  applyStoredGroupControls({});
  check(els.articleSort.value === 'newest' && els.contentFilter.value === 'images' && els.articleLimit.value === '300'
    && state.thumbnailSize === 'medium', 'A fresh group must use the server defaults');
  state.continuousMode = false;
  els.articleSort.value = 'oldest';
  changeArticleSort();
  await activateBrowserTab('other-tab');
  await groupSettingsWrites;
  check(prefs['fixture::alt.first']?.article_sort === 'oldest' && !prefs['secondary::alt.first'], 'Sort must save under the outgoing provider');
  check(state.providerId === 'secondary' && els.articleSort.value === 'newest', 'Provider tab must restore its own controls');

  const slow = selectGroup('alt.slow');
  await eventually(() => pendingOldSession);
  check(!els.articleSort.disabled && !els.contentFilter.disabled, 'Sort and filter must stay available while attaching');
  await selectGroup('alt.fast');
  releaseOldSession();
  await slow;
  check(!requests.some(p => p.group === 'alt.slow'), 'Late registration must not issue a stale header request');

  state.thumbnailSize = 'large';
  const pendingPreference = saveGroupPreferences({ thumbnail_size: 'large' });
  await eventually(() => releasePreference);
  await selectGroup('alt.temporary');
  await selectGroup('alt.fast');
  check(state.thumbnailSize === 'large', 'Reopening a group must preserve an unacknowledged edit');
  releasePreference();
  await pendingPreference;

  state.continuousMode = false;
  state.browseDirection = 'newest';
  await loadArticles({ page: 2 });
  state.groupSearchJob = { id: 'audit-search', status: 'completed', query: 'fixture' };
  await viewEntireGroupSearchResults();
  const headerRequests = requests.length;
  els.contentFilter.value = 'all';
  await els.contentFilter.onchange();
  check(state.searchMode && state.articles[0].article === 21 && requests.length === headerRequests,
    'Changing the content filter must keep the existing full-group search results');
  els.articleSort.value = 'oldest';
  changeArticleSort();
  await exitEntireGroupSearch();
  check(requests.at(-1).direction === 'oldest' && requests.at(-1).page === 1,
    'Leaving full-group search must apply the new provider direction from page one');
  await groupSettingsWrites;

  state.continuousMode = true;
  state.browseDirection = 'oldest';
  state.nameResolutionAutoRemaining = 0;
  const observations = {};
  for (const [scenario, expected] of [['normal', 3], ['empty', 3], ['repeat', 1], ['failure', 1], ['transient', 4]]) {
    mode = scenario;
    const from = requests.length;
    await loadArticles({ page: 1 });
    await eventually(() => !state.continuousLoading &&
      (autoBrowseDemand?.paused || !hasNextBrowsePage()));
    await delay(100);
    const pages = requests.slice(from);
    observations[scenario] = pages.length - 1;
    check(pages.length === expected + 1, `${scenario} requested ${pages.length - 1} automatic successors`);
    if (scenario === 'repeat' || scenario === 'failure') {
      mode = 'normal';
      const manual = requests.length;
      await loadOlderArticles();
      check(requests[manual]?.page === 2 && requests[manual]?.header_budget === 0, 'Manual paging must remain available');
      stopBrowse();
    }
  }
  els.contentFilter.value = 'images';
  for (const [scenario, lastPage, expectedImages] of [['image-gap', 10, 4], ['image-empty', 5, 0]]) {
    mode = scenario;
    const from = requests.length;
    await loadArticles({ page: 1 });
    if (scenario === 'image-gap') {
      const session = activeBrowseSession, loaded = state.articles, pages = state.loadedPages;
      for (const display of ['archives', 'all', 'videos', 'images']) {
        els.contentFilter.value = display;
        els.contentFilter.onchange();
        check(activeBrowseSession === session && state.articles === loaded && state.loadedPages === pages,
          'Show must preserve the active group session, catalogue and cursor');
      }
      state.articleSearchTerm = 'no current match';
      renderArticles();
      check(requests.length === from + 1, 'Show switches and quick search perform no additional requests');
    }
    await eventually(() => !state.continuousLoading && !hasNextBrowsePage());
    state.articleSearchTerm = '';
    renderArticles();
    const pages = requests.slice(from);
    check(pages.every((request, i) => request.page === i + 1 && request.content_filter === 'all' && request.media_only === false)
      && pages.length === lastPage, `${scenario} must scan every logical page using one canonical request shape`);
    check(state.articles.length === lastPage && filteredArticles().length === expectedImages,
      `${scenario} must retain all posts and show the matching images`);
    observations[scenario] = pages.length - 1;
  }
  state.continuousMode = false;
  state.groupBinarySets = true;
  state.binaryPackageFilter = 'downloadable';
  els.contentFilter.value = 'all';
  mode = 'sparse-packages';
  await loadArticles({ page: 1 });
  const summary = () => els.articleSummary.textContent;
  const packages = () => els.articlesList.querySelector('.binary-summary-copy').textContent;
  check(summary().includes('Header page 1 of 1,659,667') && summary().includes('497.9m retained article positions'),
    'Browse progress must use the retention span independently of loaded results');
  check(summary().includes('Latest scan returned 19 headers from 360 positions'),
    'A sparse scan must distinguish returned headers from positions covered');
  check(summary().includes('7 images loaded') && summary().includes('2 previewable'),
    'Only complete images should count as previewable in an image-only sample');
  check(packages().includes('2 downloadable items shown') && packages().includes('5 hidden by Show'),
    'Packages must report the number of rows actually shown');
  const show = els.articlesList.querySelector('.binary-package-filter');
  show.value = 'all';
  show.dispatchEvent(new Event('change'));
  check(packages().includes('7 items shown') && els.articlesList.querySelectorAll('.article-row').length === 7,
    'Show All must expose the incomplete rows from the loaded scan');

  const setPackageFilter = value => {
    const select = els.articlesList.querySelector('.binary-package-filter');
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  const volumes = Array.from({ length: 65 }, (_, index) => {
    const filename = `Example Release.part${index + 1}.rar`;
    return { ...makeImage(index + 1, filename), media: { kind: 'archive', filename, extension: 'rar' },
      complete: index !== 64, segment_count: index === 64 ? 1 : 2, segment_total: 2 };
  });
  state.articles = volumes;
  setPackageFilter('downloadable');
  renderArticleSummary();
  check(summary().includes('0 images loaded') && summary().includes('0 videos loaded') && summary().includes('0 previewable'),
    'Complete archive volumes must not count as previewable items');
  check(els.articlesList.querySelectorAll('.article-row-download').length === 64
    && packages().includes('64 downloadable items shown') && packages().includes('1 hidden by Show'),
    'An incomplete release must expose every complete volume as an individually downloadable row');
  setPackageFilter('incomplete');
  check(els.articlesList.querySelectorAll('.binary-set-row').length === 1
    && els.articlesList.querySelector('.binary-set-queue')?.disabled,
    'Incomplete view must still show the grouped release with whole-package download disabled');

  const completeVolumes = volumes.map(volume => ({ ...volume, complete: true, segment_count: 2 }));
  state.articles = completeVolumes.filter((_, index) => index !== 30);
  setPackageFilter('downloadable');
  check(els.articlesList.querySelectorAll('.article-row-download').length === 64
    && browserSetCollectionAssignments(state.articles).size === 0,
    'A gap between complete volumes must preserve loose-file downloads');
  state.articles = completeVolumes;
  renderArticles({ preserveScroll: false });
  check(els.articlesList.querySelectorAll('.binary-set-row').length === 1
    && !els.articlesList.querySelector('.binary-set-queue')?.disabled
    && browserSetCollectionAssignments(completeVolumes).size === 65,
    'A complete release must still be grouped and downloadable as a package');

  const video = { ...makeImage(66), media: { kind: 'video', filename: 'Fixture.mp4', extension: 'mp4' } };
  const recovery = { ...makeImage(67), media: { kind: 'file', filename: 'Fixture.par2', extension: 'par2' } };
  state.articles = [...completeVolumes, video, recovery];
  renderArticleSummary();
  check(summary().includes('1 video loaded') && summary().includes('1 previewable'),
    'In a mixed result, complete video posts are previewable and recovery files are not');
  state.viewMode = 'list';
  location.hash = 'group-search=0123456789abcdef0123';
  await openLinkedGroupSearch();
  check(state.searchMode && state.groupSearchJob?.id === '0123456789abcdef0123'
    && els.contentFilter.value === 'images' && els.articlesList.querySelectorAll('.media-card').length === 1
    && summary().includes('3,000 matching posts'),
    'A local results link must open the existing image search in the gallery');
  await browsePhotoNzbs([new File(['fixture'], 'photos-1.nzb'), new File(['fixture'], 'photos-2.nzb')]);
  check(state.searchMode && state.groupSearchJob?.source === 'nzb' && summary().includes('2,500 indexed photos')
    && els.articlesList.querySelectorAll('.media-card').length === 1,
    'Photo NZBs must open their indexed image entries in the gallery');
  state.providers = [{ id: state.providerId, name: 'Fixture provider', username: 'fixture-user', has_password: false }];
  state.imageThumbCache.clear();
  state.previewCache.clear();
  state.browseStopped = false;
  renderArticles({ preserveScroll: false });
  renderSearchModeSummary();
  check(summary().includes('Re-enter your provider password') && summary().includes('2,500 indexed photos')
    && els.articlesList.querySelector('.media-card .post-placeholder')?.textContent.includes('Preview paused')
    && !queueThumbnail(0),
    'An expired Portable session must keep indexed images visible and wait for authentication before making thumbnail requests');
  providerResult = [{ ...state.providers[0], has_password: true }];
  await loadProviders();
  check(!summary().includes('Re-enter your provider password')
    && els.articlesList.querySelector('.media-card .thumb-loader'),
    'Restoring the session password must re-enable preview demand in the existing gallery');
  state.searchMode = false;
  const album = [1, 2, 3].map(n => makeImage(700 + n, `Festival_00${n}.jpg`));
  state.articles = album;
  state.articleSearchTerm = 'festival_002.jpg';
  state.groupRelatedMedia = true;
  state.viewMode = 'gallery';
  els.contentFilter.value = 'images';
  renderArticles({ preserveScroll: false });
  const photoSet = mediaSetKey(album[1]), visibleSet = mediaSetGroupByKey(photoSet);
  check(visibleSet?.members.length === 1 && viewerItemsForSet(photoSet).length === 1
    && viewerItemsForSet(photoSet)[0] === album[1],
    'A filter must preserve album qualification and expose only its matching photo');
  // Sprint 2 viewer checks: filtered 1-member set toggle, cached-thumb preview pill & swap,
  // cold-load cancellation with Retry, and warm viewerNavigationProjection reuse.
  const navFirst = viewerNavigationProjection(), navSecond = viewerNavigationProjection();
  check(navFirst === navSecond, 'Warm viewerNavigationProjection must reuse cached projection');
  state.activeMediaSetKey = photoSet;
  state.imageThumbCache.set(previewKey(album[1]), { url: previewDataUrl });
  holdPreview = true;
  const openFiltered = openMediaViewer(album[1]);
  await eventually(() => els.viewerStage.querySelector('.viewer-preview-pill') && els.viewerStage.querySelector('img[data-viewer-preview="1"]'));
  check(!els.viewerSetBtn.classList.contains('hidden') && els.viewerSetBtn.textContent.includes('Set 1'),
    'Filtered 1-member qualified set must keep #viewerSetBtn visible');
  releasePreview();
  holdPreview = false;
  await openFiltered;
  check(!els.viewerStage.querySelector('.viewer-preview-pill') && els.viewerStage.querySelector('img')?.fetchPriority === 'high',
    'Viewer must swap temporary preview pill for decoded full-priority image');
  toggleViewerSet();
  check(!state.viewerSetOnly && els.viewerSetBtn.textContent.includes('View set 1'),
    'Toggling set scope on a 1-member filtered set must exit set-only mode');
  closeMediaViewer();

  const coldItem = makeImage(705, 'ColdCancel.jpg');
  state.articles.push(coldItem);
  state.articleSearchTerm = '';
  renderArticles({ preserveScroll: false });
  holdPreview = true;
  const openCold = openMediaViewer(coldItem);
  await eventually(() => els.viewerStage.querySelector('.viewer-cancel-btn'));
  els.viewerStage.querySelector('.viewer-cancel-btn').click();
  await openCold;
  holdPreview = false;
  check(els.viewerStage.textContent.includes('Loading cancelled')
    && els.viewerStage.querySelector('.viewer-error button')?.textContent === 'Retry'
    && state.articles.includes(coldItem),
    'Cancelling cold viewer load must show Loading cancelled with Retry and keep gallery item');
  closeMediaViewer();

  state.articles = album;
  state.articleSearchTerm = 'festival_002.jpg';
  renderArticles({ preserveScroll: false });
  state.articles.push(makeImage(704, 'Festival_003.jpg'));
  renderArticles({ preserveScroll: false });
  check(!mediaSetGroupByKey(photoSet) && viewerItemsForSet(photoSet).length === 0,
    'A duplicate hidden ordinal must demote the set in both the gallery and viewer');
  state.articleSearchTerm = '';
  volumes.at(-1).segments[0] = { ...volumes.at(-1).segments[0], article: volumes.at(-1).article, part: 1 };
  state.articles = volumes.filter((_, index) => index !== 30);
  els.contentFilter.value = 'archives';
  state.articlePaging = { page: 1, page_count: 1 };
  state.loadedPages = new Set([1]);
  renderArticles({ preserveScroll: false });
  const archive = () => els.articlesList.querySelector('.archive-set');
  check(archive()?.textContent.includes('Possible gaps'), 'A multipart gap stays visible even when Browse loaded one page');
  const completeness = document.getElementById('archiveCompleteness');
  check(completeness.getClientRects().length && completeness.value === 'hide-confirmed',
    'The Archive toolbar exposes a completeness filter with confirmed gaps hidden by default');
  completeness.value = 'hide-incomplete';
  completeness.dispatchEvent(new Event('change'));
  check(!archive(), 'Strict archive completeness hides possible gaps');
  completeness.value = 'hide-confirmed';
  completeness.dispatchEvent(new Event('change'));
  volumes[0].archiveUnavailable = { session: activeBrowseSession, expires: Date.now() + 60000 };
  renderArticles();
  check(!archive() && packages().includes('1 hidden by archive completeness'), 'A verified missing part is hidden by default');
  completeness.value = 'all';
  completeness.dispatchEvent(new Event('change'));
  check(archive()?.textContent.includes('Missing parts'), 'The missing-parts toggle reveals verified gaps');
  archive().open = true;
  await eventually(() => archive()?.querySelector('[data-archive-compare]'));
  const compareButton = archive().querySelector('[data-archive-compare]');
  const archiveGroup = archiveGroups(state.articles)[0];
  const nearbyButton = archive().querySelector('[data-archive-nearby]');
  check(!!nearbyButton, 'An incomplete volume with an anchor offers a nearby search');
  await findNearbyArchiveParts(archiveGroup.members, nearbyButton);
  check(archive().textContent.includes('Possible parts found') && archive().textContent.includes('No local article number'),
    'Nearby search exposes advisories and provider coverage');
  await reviewArchiveNzb(archiveGroup, archiveGroup.members, new File(['nzb'], 'example.nzb'), compareButton);
  check(state.currentNzbPreview?.archiveReview && archiveSubmissions === 0, 'Comparing opens an NZB review without queueing');
  els.nzbSelectAllBtn.click();
  const fileCheckboxes = [...els.nzbImportFiles.querySelectorAll('input[type="checkbox"]')];
  check(fileCheckboxes[0].checked && fileCheckboxes[1].disabled && !fileCheckboxes[1].checked,
    'An unrelated file cannot be selected from archive recovery');
  document.getElementById('nzbReviewReplacement').click();
  check([...els.nzbImportFiles.querySelectorAll('input[type="checkbox"]')].every(box => !box.checked && !box.disabled),
    'A replacement is offered separately with an empty selection');
  closeNzbPreview(true);
  check(document.activeElement === compareButton, 'Closing review returns focus to the archive');
  await reviewArchiveNzb(archiveGroup, archiveGroup.members, new File(['nzb'], 'example.nzb'), compareButton);
  await queueCurrentNzb();
  check(archiveSubmissions === 1 && state.activeView === 'browse', 'Queueing a recovery preserves the archive view');
  check(document.getElementById('easynewsGlobalSearchBtn').classList.contains('hidden'), 'Easynews search is initially off');
  state.settingsData.easynews_web_enabled = true;
  updateEasynewsSearchControl();
  check(!document.getElementById('easynewsGlobalSearchBtn').classList.contains('hidden'), 'Web search does not require a provider preset');
  openEasynewsSearch(archiveGroup, archiveGroup.members);
  check(document.getElementById('easynewsSearchQuery').value.includes(archiveGroup.title), 'The archive title is offered for copying');
  await launchEasynewsSearch();
  check(!document.getElementById('easynewsAlternateLink').classList.contains('hidden'), 'An unavailable launcher offers an explicit fallback');
  document.getElementById('easynewsSearchDialog').close();

  // Sprint 3 checks: Easynews direct resume, repost candidate badge, Complete/Password inspection, keyboard nav, hidden empty-state reveal.
  openEasynewsSearch(archiveGroup, archiveGroup.members, compareButton);
  check(!document.getElementById('easynewsResumeRow').classList.contains('hidden'),
    'Archive Easynews search reveals the Compare exported NZB resume button');
  document.getElementById('easynewsSearchDialog').close();
  await reviewArchiveNzb(archiveGroup, archiveGroup.members, new File(['nzb'], 'example.nzb'), compareButton);
  const repostReviewText = document.getElementById('nzbArchiveReview').textContent;
  check(repostReviewText.includes('matching') || els.nzbImportFiles.textContent.includes('Verified.part01.rar'),
    'Recovery review keeps exact matches distinct');
  document.getElementById('nzbReviewReplacement').click();
  check(document.getElementById('nzbReviewReplacement').textContent === 'Back to archive match',
    'Replacement toggle offers returning back to archive match without re-uploading');
  document.getElementById('nzbReviewReplacement').click();
  check(document.getElementById('nzbReviewReplacement').textContent === 'Review as a separate download',
    'Clicking Back to archive match restores recovery review mode');
  closeNzbPreview(true);

  const encryptedSample = { ...archiveGroup.members[0].a, complete: true, segment_total: 1, segment_count: 1, bytes: 2048,
    segments: [{ part: 1, article: 1, message_id: '<fixture-1@test>', bytes: 2048 }],
    archive_inspection: { names: [], entries: [{ path: 'Locked/secret.mkv', name: 'secret.mkv', size: 2048, mtime: '2026-11-15 12:00', encrypted: true }],
      source: 'RAR5 header', coverage: 'password_required', reason: 'RAR5 archive headers are encrypted.' } };
  state.articles = [encryptedSample];
  currentArchivePanel().completeness = 'all';
  currentArchivePanel().expanded.clear();
  archiveProjection = null;
  renderArticles({ preserveScroll: false });
  const summaryEl = els.articlesList.querySelector('.archive-set > summary');
  keyboardMove('down');
  check(document.activeElement === summaryEl, 'Keyboard navigation moves focus onto Archive summary rows');
  els.articlesList.querySelector('.archive-set').open = true;
  await eventually(() => els.articlesList.querySelector('.archive-entries-list'));
  check(els.articlesList.textContent.includes('Password required') && els.articlesList.textContent.includes('Locked/secret.mkv')
    && els.articlesList.textContent.includes('Encrypted'),
    'Archive details display coverage badge, relative path, size, and encrypted status');
  const retryErrSample = { ...makeImage(888, 'Single.zip'), media: { kind: 'archive', filename: 'Single.zip', extension: 'zip' },
    complete: false, segment_total: 2, segment_count: 1, bytes: 190000,
    segments: [{ part: 1, article: 888, message_id: '<fixture-888@test>', bytes: 1024 }],
    archive_inspection: { error: 'Temporary NNTP error' } };
  state.articles = [retryErrSample];
  archiveProjection = null;
  renderArticles({ preserveScroll: false });
  els.articlesList.querySelector('.archive-set').open = true;
  await eventually(() => els.articlesList.querySelector('[data-archive-inspect]'));
  check(els.articlesList.querySelector('[data-archive-inspect]')?.textContent === 'Retry inspection',
    'Failed archive inspection offers a Retry inspection button');

  const longGap = missingOrdinalRanges([1, 99999]);
  check(longGap.length === 1 && longGap[0].join(',') === '2,99998', 'Large archive gaps are represented as ranges');
  const hiddenOnlySample = { ...retryErrSample, archive_inspection: null,
    archiveUnavailable: { provider: state.providerId, group: state.selectedGroup, session: activeBrowseSession, expires: Date.now() + 60000 } };
  state.articles = [hiddenOnlySample];
  currentArchivePanel().completeness = 'hide-confirmed';
  archiveProjection = null;
  renderArticles({ preserveScroll: false });
  const emptyRevealBtn = document.getElementById('archiveEmptyShowMissing');
  check(!!emptyRevealBtn && emptyRevealBtn.textContent.includes('1 hidden'),
    'Archive empty state offers an inline button to reveal hidden missing-part archives');
  emptyRevealBtn.click();
  check(!!els.articlesList.querySelector('.archive-set'), 'Clicking empty-state reveal button immediately shows the hidden archive');

  // Sprint 4 checks: policy-blocked browser recovery controls, storage-policy disclosure, service_mode relaunch visibility.
  state.browserOptions = [
    { id: 'chrome', label: 'Chrome', installed: true, private: false, regular: true },
    { id: 'firefox', label: 'Firefox', installed: true, private: true, regular: true },
    { id: 'edge', label: 'Edge', installed: false, private: false, regular: false },
  ];
  document.getElementById('settingsBrowser').value = 'chrome';
  document.getElementById('settingsPrivateBrowsing').checked = true;
  renderBrowserAvailability();
  const recoveryWrap = document.getElementById('settingsBrowserRecovery');
  const recoveryButtons = [...recoveryWrap.querySelectorAll('button')];
  check(!recoveryWrap.classList.contains('hidden') && recoveryButtons.some(b => b.textContent.includes('Firefox (private)'))
    && recoveryButtons.some(b => b.textContent.includes('Switch to regular browsing')),
    'Policy-blocked browser offers alternate browser and regular-mode recovery buttons');
  recoveryButtons.find(b => b.textContent.includes('Firefox (private)')).click();
  check(document.getElementById('settingsBrowser').value === 'firefox' && recoveryWrap.classList.contains('hidden'),
    'Recovery button switches to a valid browser and clears the warning');
  check(document.querySelector('.browser-privacy-note')?.textContent.includes('NewzDeck’s storage settings'),
    'Settings discloses that private browsing controls browser session storage while app storage follows NewzDeck settings');
  populateSettingsForm(state.settingsData, { desktop_mode: false, service_mode: true });
  check(!document.getElementById('settingsRelaunchBrowser').classList.contains('hidden'),
    'Service mode keeps Save and relaunch window available');

  // Sprint 5 checks: opt-in SQLite FTS5 header index defaults, group opt-in toggle, offline coverage badge, local index search.
  check(!document.getElementById('settingsHeaderIndexEnabled').checked && document.getElementById('settingsHeaderIndexLimitMb').value === '256',
    'Local header index is opt-in and disabled by default with a 256 MB cap');
  headerIndexState.enabled = true;
  await refreshHeaderIndexStatus({ group: state.selectedGroup });
  const idxStatusText = document.getElementById('settingsHeaderIndexStatus').textContent;
  check(idxStatusText.includes('SQLite FTS5 active') && idxStatusText.includes('12 headers indexed'),
    'Header index settings status shows FTS5 readiness and indexed header count');
  const groupIdxBtn = document.getElementById('toggleGroupIndexBtn');
  check(!groupIdxBtn.classList.contains('hidden') && groupIdxBtn.getAttribute('aria-pressed') === 'false' && groupIdxBtn.textContent === 'Index group',
    'Per-group header index button starts disabled for non-opted group');
  groupIdxBtn.click();
  await eventually(() => groupIdxBtn.getAttribute('aria-pressed') === 'true' && groupIdxBtn.textContent.includes('Indexed'));
  state.browseOfflineIndex = true;
  state.browseIndexCoverage = { ranges: [[1, 12]], gap_count: 1 };
  renderArticleSummary();
  const offlineChip = els.articleSummary.querySelector('.offline-index-chip');
  check(offlineChip && offlineChip.textContent.includes('Offline — local header index') && offlineChip.textContent.includes('1–12') && offlineChip.textContent.includes('1 gap'),
    'Offline header index badge shows coverage ranges and gaps');
  const localSearchBtn = document.getElementById('searchLocalIndexBtn');
  check(localSearchBtn && !localSearchBtn.classList.contains('hidden'), 'Local index search button activates once headers are indexed');
  localSearchBtn.click();
  await eventually(() => state.searchMode && state.groupSearchJob?.source === 'local_index' && els.articleEyebrow.textContent.includes('LOCAL HEADER INDEX'));
  state.searchMode = false;
  state.groupSearchJob = null;
  state.browseOfflineIndex = false;
  state.browseIndexCoverage = null;
  headerIndexState.enabled = false;
  await refreshHeaderIndexStatus({ group: state.selectedGroup });

  const tab = (id, group) => ({ id, group, provider_id: state.providerId, title: group });
  state.browserTabs = [tab('audit-a', state.selectedGroup), tab('audit-b', 'alt.audit-b'), tab('audit-c', 'alt.audit-c')];
  state.activeBrowserTabId = 'audit-a';
  renderBrowserTabs();
  const trigger = els.browserTabs.querySelector('[data-tab-id="audit-a"] .browser-tab-main');
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
  check(document.activeElement?.getAttribute('role') === 'menuitem', 'Keyboard opens and focuses the tab context menu');
  const action = [...document.querySelectorAll('[role="menuitem"]')].find(button => button.textContent === 'Close tabs to the right');
  action.click();
  check(state.browserTabs.length === 1 && state.activeBrowserTabId === 'audit-a', 'Bulk close preserves the active survivor');
  const batch = recentlyClosedTabs.at(-1);
  await restoreClosedBrowserTabs(batch, { single: true });
  check(state.browserTabs.length === 2 && state.activeBrowserTabId === 'audit-c', 'Reopen restores exactly one tab');
  await restoreClosedBrowserTabs(batch);
  check(state.browserTabs.map(item => item.id).join(',') === 'audit-a,audit-b,audit-c' && state.activeBrowserTabId === 'audit-c',
    'Undo restores order and keeps the surviving active tab');

  // Sprint 1 checks: roving tab arrow nav, empty Browse state on closing all tabs,
  // retainResults during reconnect, distinct preview provider button, middle-segment key, 409 conflict toast.
  const tabA = els.browserTabs.querySelector('[data-tab-id="audit-a"] .browser-tab-main');
  const tabB = els.browserTabs.querySelector('[data-tab-id="audit-b"] .browser-tab-main');
  const tabC = els.browserTabs.querySelector('[data-tab-id="audit-c"] .browser-tab-main');
  tabC.focus();
  tabC.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  check(document.activeElement === tabB && tabB.tabIndex === 0 && tabC.tabIndex === -1,
    'ArrowLeft moves focus to the previous tab with roving tabindex');
  tabB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  check(document.activeElement === tabA && tabA.tabIndex === 0, 'Home moves focus to the first tab');

  const segImg = (mid) => ({
    ...makeImage(901, 'Multi.jpg'),
    segments: [
      { part: 1, message_id: '<seg1@fixture.invalid>' },
      { part: 2, message_id: mid },
      { part: 3, message_id: '<seg3@fixture.invalid>' },
    ],
  });
  check(previewKey(segImg('<seg2a@fixture.invalid>')) !== previewKey(segImg('<seg2b@fixture.invalid>'))
    && previewKey(segImg('<seg2a@fixture.invalid>')) === previewKey(segImg('<seg2a@fixture.invalid>')),
    'Frontend previewKey must change when a middle segment changes');

  const savedProviders = state.providers;
  state.providers = [
    { id: state.providerId, name: 'BrowseOnly', host: 'browse.invalid', use_browsing: true, use_previews: false },
    { id: 'preview-distinct', name: 'PreviewBox', host: 'preview.invalid', use_browsing: false, use_previews: true },
  ];
  renderProviderConnectionStatus();
  const previewBtn = document.getElementById('reconnectPreviewProviderBtn');
  check(previewBtn && !previewBtn.classList.contains('hidden') && previewBtn.textContent.includes('PreviewBox'),
    'Distinct effective preview provider must be surfaced for reconnect');
  state.providers = savedProviders;
  renderProviderConnectionStatus();

  state.articles = [makeImage(950, 'Retain.jpg')];
  els.contentFilter.value = 'images';
  state.viewMode = 'gallery';
  renderArticles({ preserveScroll: false });
  const beforeRetainCount = els.articlesList.querySelectorAll('.media-card').length;
  setArticleLoading(true, false, { retainResults: true });
  check(beforeRetainCount > 0 && els.articlesList.getAttribute('aria-busy') === 'true'
    && els.articlesList.querySelectorAll('.media-card').length === beforeRetainCount
    && !els.articlesList.querySelector('.gallery-skeleton'),
    'Reconnect refresh with retainResults must keep existing cards visible');
  setArticleLoading(false, false);

  showBrowserTabsConflictNotice();
  const conflictToast = document.querySelector('.toast[data-tab-conflict="1"]');
  check(conflictToast && conflictToast.textContent.includes('Reload tabs') && conflictToast.textContent.includes('Keep mine'),
    'HTTP 409 tab conflict must offer Reload tabs and Keep mine actions');
  conflictToast.remove();

  await closeBrowserTabs(state.browserTabs.map(item => item.id));
  check(!state.selectedGroup && els.articlesList.textContent.includes('Choose a newsgroup')
    && !!document.getElementById('emptyReopenTabBtn'),
    'Closing all tabs must show the Choose a newsgroup empty state with Reopen closed tab');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'T', ctrlKey: true, shiftKey: true, bubbles: true }));
  await eventually(() => state.browserTabs.length === 1 && state.selectedGroup);
  check(state.browserTabs.length === 1, 'Ctrl+Shift+T must reopen the last closed tab');
  stopBrowse();
  return observations;
}

async function workspaceAuditFixture(makeImage) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const shown = element => Boolean(element?.getClientRects().length);
  const key = (element, name, options = {}) => element.dispatchEvent(new KeyboardEvent('keydown', {
    key: name, bubbles: true, cancelable: true, ...options
  }));
  const coverage = { workspaces: 0, settings: 0, automation: 0, downloadFilters: 0, discover: 0, dialogs: 0, menus: 0 };
  const automation = { ok: true, library: [], profiles: [], indexers: [], settings: {}, health: {}, history: [], tasks: [] };
  window.fetch = async (url, options) => {
    const path = new URL(url, 'http://localhost').pathname;
    const payload = options?.body ? JSON.parse(options.body) : {};
    const data = path === '/api/diagnostics/ping' ? { ok: true } :
      path.startsWith('/api/diagnostics') ? { ok: true, providers: [], events: [] } :
      path.startsWith('/api/automation') ? automation :
      path.startsWith('/api/discover') ? { items: [], sections: [], total_results: 0 } :
      path.startsWith('/api/downloads') ? { jobs: [], items: [], counts: {}, history: [], paused: false } :
      path === '/api/articles/archive-contents' ? { names: ['Poster Collection.pdf'], title: 'Poster Collection', source: 'ZIP local header', coverage: 'partial' } :
      path === '/api/thumbnail/image' ? { thumbnail_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=' } :
      path === '/api/settings/save' ? { ...payload, settings_revision: 'audit:1' } : {};
    return new Response(JSON.stringify(data));
  };
  state.providerId = 'audit';
  state.selectedGroup = 'alt.binaries.pictures.example';
  state.continuousMode = false;
  state.providers = [{ id: 'audit', name: 'Fixture provider', connections: 8 }];
  state.automation = automation;
  state.nameResolutionAutoRemaining = 0;
  state.browserTabs = [{ id: 'audit-tab', group: state.selectedGroup, provider_id: state.providerId, title: state.selectedGroup }];
  state.activeBrowserTabId = 'audit-tab';
  state.groups = [{ name: state.selectedGroup, articles: 10, low: 1, high: 10 }];
  state.groupsTotal = 1;
  state.articles = Array.from({ length: 45 }, (_, i) => makeImage(100 + i, `Poster-${i}.jpg`));
  const archive = { ...makeImage(200, 'Unknown.part01.zip'), media: { kind: 'archive', extension: 'zip', filename: 'Unknown.zip' },
    segment_total: 2, segment_count: 1, complete: false, segments: [{ part: 1, article: 200, message_id: '<archive-part@test>' }] };
  state.articles.unshift(archive);
  for (const article of state.articles) article.group = state.selectedGroup;
  const firstImage = state.articles[1];
  renderBrowserTabs();
  renderGroups();
  await beginBrowseSession();
  els.contentFilter.value = 'archives';
  renderArticles({ preserveScroll: false });
  check(shown($('archiveCompleteness')), 'Completeness is visible in the compact Archive toolbar');
  await warmBackgroundDetails();
  check(archive.archive_inspection?.names[0] === 'Poster Collection.pdf' &&
    els.articlesList.querySelector('.archive-summary-main strong').textContent === 'Poster Collection',
    'The visible archive is inspected first and retitled while still in Archive view');
  await warmBackgroundDetails();
  check(state.imageThumbCache.has(previewKey(firstImage)), 'Images warm in the background even while Show is set to Archive');
  cancelBackgroundDetails();

  els.contentFilter.value = 'images';
  renderArticles({ preserveScroll: false });
  const menuChecks = (anchor, label, open) => {
    anchor.focus();
    open();
    const menu = document.querySelector('.desktop-context-menu');
    check(shown(menu) && menu.textContent.includes(label), `Expected menu action: ${label}`);
    const menuRect = menu.getBoundingClientRect();
    check(menuRect.left >= 0 && menuRect.right <= window.innerWidth && menuRect.top >= 0 && menuRect.bottom <= window.innerHeight,
      `Menu fits viewport for ${label}`);
    key(document.activeElement, 'End');
    key(document.activeElement, 'Escape');
    check(!menu.isConnected && document.activeElement === anchor, `Escape restores the menu trigger for ${label}`);
    coverage.menus++;
  };
  const context = element => element.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, clientX: innerWidth - 2, clientY: innerHeight - 2,
  }));
  const tab = els.browserTabs.querySelector('.browser-tab-main');
  menuChecks(tab, 'Close all tabs', () => key(tab, 'F10', { shiftKey: true }));
  const group = els.groupsList.querySelector('.group-row');
  menuChecks(group, 'Open in new tab', () => key(group, 'F10', { shiftKey: true }));
  state.favorites.add(state.selectedGroup);
  state.bookmarkFolders = [{ id: 'audit-folder', name: 'Poster groups', groups: [state.selectedGroup] }];
  els.groupsList.innerHTML = '';
  renderBookmarkTree();
  const folderOptions = els.groupsList.querySelector('.bookmark-folder-menu');
  menuChecks(folderOptions, 'Rename folder', () => folderOptions.click());
  const gallery = els.articlesList.querySelector('.media-card');
  menuChecks(els.contentFilter, 'Add to download queue', () => context(gallery));
  els.contentFilter.value = 'all';
  state.groupBinarySets = false;
  renderArticles({ preserveScroll: false });
  const post = els.articlesList.querySelector('.article-row');
  menuChecks(els.contentFilter, 'Block sender', () => context(post));
  els.contentFilter.value = 'images';
  renderArticles({ preserveScroll: false });

  for (const view of ['browse', 'downloads', 'discover', 'automation', 'diagnostics']) {
    setMainView(view);
    await frame();
    check(shown($(view + 'View')) && document.querySelectorAll('main:not(.hidden)').length === 1, `Only ${view} is visible`);
    check(document.documentElement.scrollWidth <= window.innerWidth, `${view} fits the browser width`);
    coverage.workspaces++;
    if (view === 'downloads') {
      for (const button of document.querySelectorAll('[data-download-filter]')) {
        button.click();check(button.classList.contains('active'), 'Download filter changes selection');coverage.downloadFilters++;
      }
      document.querySelector('[data-download-filter="queued"]').click();
      await frame();
      state.downloadSnapshot.jobs = [{ id: 'fixture-queued', name: 'Poster Collection.zip', status: 'queued', expected_bytes: 85000 }];
      renderDownloads();
      const downloadRow = els.downloadsList.querySelector('.download-row');
      check(downloadRow, 'A download row is rendered for the queue menu');
      menuChecks(document.querySelector('[data-download-filter="queued"]'), 'Move to top', () => context(downloadRow));
    }
    if (view === 'discover') for (const button of document.querySelectorAll('#discoverTabs [data-discover-tab]')) {
      button.click();check(button.classList.contains('active'), 'Discover tab changes selection');coverage.discover++;
    }
    if (view === 'automation') for (const button of document.querySelectorAll('#automationTabs [data-auto-tab]')) {
      button.click();await frame();check(button.classList.contains('active'), `Automation tab ${button.dataset.autoTab} opens`);coverage.automation++;
    }
  }
  clearTimeout(downloadPollTimer);
  const settings = $('settingsModal');
  settings.classList.remove('hidden');
  await frame();
  for (const button of settings.querySelectorAll('[data-settings-tab]')) {
    button.click();
    check(shown(settings.querySelector(`[data-settings-section="${button.dataset.settingsTab}"]`)), `Settings ${button.dataset.settingsTab} is visible`);
    coverage.settings++;
  }
  settings.classList.add('hidden');
  await frame();

  const origin = $('settingsBtn');
  for (const dialog of document.querySelectorAll('.modal, #mediaViewer')) {
    const triggers = '.close-btn,#viewerCloseBtn,#welcomeLaterBtn';
    origin.focus();
    if (dialog.id === 'welcomeModal') showWelcomeStep('intro');
    else dialog.classList.remove('hidden');
    await frame();
    check(shown(dialog) && dialog.getAttribute('role') === 'dialog' && dialog.getAttribute('aria-modal') === 'true' &&
      (dialog.getAttribute('aria-label') || shown($(dialog.getAttribute('aria-labelledby')))),
      `Dialog ${dialog.id} has a visible accessible title`);
    check(dialog.contains(document.activeElement), `Opening ${dialog.id} moves focus inside`);
    const controls = appDialogControls(dialog);
    controls.at(-1).focus();
    key(document.activeElement, 'Tab');
    check(document.activeElement === controls[0], `Tab wraps within ${dialog.id}`);
    if (shown(dialog.querySelector(triggers))) {
      key(document.activeElement, 'Escape');
      await frame();
      check(!shown(dialog) && document.activeElement === origin, `Escape closes ${dialog.id} and restores focus`);
    } else {
      dialog.classList.add('hidden');
      await frame();
    }
    coverage.dialogs++;
  }
  const easynews = $('easynewsSearchDialog');
  openEasynewsSearch();
  check(easynews.open && document.activeElement === $('easynewsSearchQuery'), 'Easynews opens in a named native dialog');
  easynews.close();
  coverage.dialogs++;
  stopBrowse();
  return { ...coverage, viewport: [innerWidth, innerHeight] };
}

async function wave2aFixture(makeImage) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const equal = (actual, expected, message) =>
    check(JSON.stringify(actual) === JSON.stringify(expected), message + ' • ' + JSON.stringify(actual));
  const turn = () => new Promise(resolve => setTimeout(resolve, 0));
  const pending = new Map();
  function hold(route) {
    let resolve, reject, requested;
    const response = new Promise((yes, no) => { resolve = yes; reject = no; });
    const request = new Promise(yes => { requested = yes; });
    const queue = pending.get(route) || [];
    queue.push(payload => { requested(payload); return response; });
    pending.set(route, queue);
    return {resolve, reject, request};
  }
  api = async (route, payload) => {
    const next = pending.get(route)?.shift();
    if (next) return next(payload);
    if (route === '/api/providers') return {providers: state.providers};
    if (route === '/api/providers/save') return {provider: payload};
    return {};
  };
  const show = {id:'series', title:'Series', kind:'tv', seasons:[{season_number:1, episodes:[{episode_number:2}]}]};
  state.automation = {library:[show]};
  openManualMediaImport(show);
  const source = $('manualImportSource');
  const folder = name => { source.value = name; source.dispatchEvent(new Event('input')); };
  const previewRoute = '/api/automation/manual-import/preview';
  const previewA = hold(previewRoute), previewB = hold(previewRoute);
  folder('Folder A');
  const inspectA = $('manualImportInspect').onclick();
  folder('Folder B');
  check($('manualImportCommit').disabled, 'Editing invalidates Commit');
  const inspectB = $('manualImportInspect').onclick();
  const accepted = await previewB.request;
  equal(accepted, {item_id:'series',source_folder:'Folder B',season:1,episode:null}, 'Accepted preview selection');
  previewB.resolve({ok:true,can_import:true,files_found:2}); await inspectB;
  const previewHtml = $('manualImportPreview').innerHTML;
  previewA.resolve({ok:false,reason:'old folder'}); await inspectA;
  check(!$('manualImportCommit').disabled && $('manualImportPreview').innerHTML === previewHtml, 'Only B enables Commit');
  source.value = 'Unreviewed';
  const start = hold('/api/automation/manual-import/start');
  const commit = $('manualImportCommit').onclick();
  equal(await start.request, accepted, 'Commit sends the accepted preview verbatim');
  start.reject(Error('fixture end')); await commit; closeManualMediaImport();

  state.providers = ['A','B'].map(id => ({id,name:id,host:id+'.example',connections:4}));
  state.providerId = 'A'; renderProviderSelect(); els.providerSelect.value = 'A';
  state.selectedGroup = 'alt.A'; state.articles = [makeImage(1)];
  editProvider('B');
  await els.providerForm.onsubmit({preventDefault(){}});
  equal([state.providerId,els.providerSelect.value,state.selectedGroup,state.articles[0].message_id],
    ['A','A','alt.A','<fixture-1@test>'], 'Saving provider B preserves the A workspace');
  editProvider('A');
  const testA = hold('/api/providers/test'), testB = hold('/api/providers/test');
  const testingA = $('testProviderBtn').onclick();
  const status = els.providerTestResult;
  check(status.textContent.includes('Testing') && status.textContent.includes('A.example'), 'Announce the host being tested');
  $('providerHost').value = 'B.example'; $('providerHost').dispatchEvent(new Event('input',{bubbles:true}));
  check(status.textContent === '' && status.className === 'test-result' &&
    status.getAttribute('role') === 'status' && status.getAttribute('aria-live') === 'polite',
    'Editing clears the test outcome and preserves the provider live region');
  const testingB = $('testProviderBtn').onclick();
  testB.resolve({latency_ms:42,capabilities:[]}); await testingB;
  testA.reject(Error('A failed')); await testingA;
  check(els.providerTestResult.textContent.includes('B.example') && els.providerTestResult.textContent.includes('42'), 'Latest tested host and latency');
  for (const [id, value] of [['providerPort','119'], ['providerSsl',false], ['providerUsername','user'], ['providerPassword','password']]) {
    status.textContent = 'Previous failure';
    status.classList.add('error');
    const field = $(id);
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
    field.dispatchEvent(new Event(field.type === 'checkbox' ? 'change' : 'input', {bubbles:true}));
    check($('providerTestResult') === status && !status.textContent && status.className === 'test-result', id + ' clears stale status');
  }

  // Change provider before the initial paint yield finishes, including a filename probe and a complete set.
  els.contentFilter.value='all';
  const packageItems=[makeImage(20,'set.rar'),makeImage(21,'set.par2')];
  packageItems.forEach(article=>delete article.group);
  state.binarySetGroups=new Map([['set',{health:{queueReady:true},displayTitle:'Reviewed set',members:packageItems.map(a=>({a}))}]]);
  const unresolved={...makeImage(22),media:null,unknown_inspection:{can_queue:true}};
  delete unresolved.group;
  const probe=hold('/api/articles/resolve-names'), pack=hold('/api/downloads/add'), loose=hold('/api/downloads/add');
  const preparing=downloadItems([...packageItems,unresolved]);
  els.providerSelect.value='B';els.providerSelect.onchange();state.binarySetGroups.clear();
  const probeBody=await probe.request;
  equal([probeBody.provider_id,probeBody.group,probeBody.items[0].client_key],['A','alt.A',articleKey(unresolved)],'Filename probe retains provider, group and item');
  probe.resolve({results:[{client_key:articleKey(unresolved),resolved:true,media:{filename:'found.jpg',kind:'image'}}]});
  const packBody=await pack.request;
  check(packBody.items.length===2 && packBody.items.every(row=>row.source==='browser_set'&&row.collection_name==='Reviewed set'&&row.collection_id===packBody.items[0].collection_id),'Package retains its reviewed membership');
  pack.resolve({added:packBody.items});
  const looseBody=await loose.request;
  equal([looseBody.provider_id,looseBody.group,looseBody.items[0].media.filename],['A','alt.A','found.jpg'],'Resolved filename belongs to original queue submission');
  loose.resolve({added:looseBody.items}); await preparing;
  els.providerSelect.value='A';els.providerSelect.onchange();state.selectedGroup='alt.A';

  const articles = Array.from({length:13}, (_, i) => {const article=makeImage(i+1);delete article.group;return article;});
  const addA = hold('/api/downloads/add'), addB = hold('/api/downloads/add');
  const queueing = downloadItems(articles);
  const first = await addA.request;
  state.favorites = new Set(['alt.shared']);
  const watchA = hold('/api/groups/watch-favorites'), watchB = hold('/api/groups/watch-favorites');
  const watchingA = refreshTrackedGroupStatus({quiet:false});
  els.providerSelect.value = 'B'; els.providerSelect.onchange();
  state.groups = [{name:'alt.shared'}];
  const watchingB = refreshTrackedGroupStatus({quiet:false});
  watchB.resolve({groups:[{name:'alt.shared',high:22,warmed:false}]}); await watchingB;
  watchA.resolve({groups:[{name:'alt.shared',high:11,warmed:true}],watching:true}); await watchingA;
  equal([state.providerId,state.groups[0].high,trackedStatusFor('alt.shared').warmed,favoritesWatchFollowUp],['B',22,false,null],'Favorites follow active provider');
  state.selectedItems.set(articles[0].message_id,makeImage(1));
  addA.resolve({added:first.items});
  const second = await addB.request;
  addB.resolve({added:second.items}); await queueing;
  equal([first.provider_id,second.provider_id,first.group,second.group],['A','A','alt.A','alt.A'],'Every batch retains its original provider and group');
  equal([...first.items,...second.items].map(i=>i.client_key),articles.map(articleKey),'Every selected item queued exactly once');
  check(state.selectedItems.has(articles[0].message_id),'Completion preserves the new provider selection');

  const discover = {tmdb_id:2,title:'Discover B',kind:'movie'};
  const searchA = hold('/api/discover/releases/search'), searchB = hold('/api/automation/releases/search');
  const searchingA = openDiscoverReleaseSearch(discover);
  const searchingB = openReleaseSearch(show.id,1,2);
  const release = {title:'Episode 2',accepted:true,item_id:show.id,season:1,episode:2};
  searchB.resolve({releases:[release]}); await searchingB;
  searchA.resolve({releases:[{title:'Wrong release'}]}); await searchingA;
  const grab = hold('/api/automation/releases/grab');
  document.querySelector('[data-grab-release]').click();
  const grabbed = await grab.request;
  equal([$('releaseSearchTitle').textContent,grabbed.title,grabbed.item_id,grabbed.season,grabbed.episode],
    ['Series · S01E02','Episode 2','series',1,2],'Rendered heading and Grab target');
  const closing = hold('/api/automation/releases/search');
  const searching = openReleaseSearch(show.id,1,3);
  $('releaseSearchClose').click();
  const closedBody = $('releaseSearchBody').innerHTML;
  closing.reject(Error('late failure')); await searching;
  check($('releaseSearchBody').innerHTML === closedBody, 'Closed release search drops stale errors');

  const person = hold('/api/discover/person'), title = hold('/api/discover/detail');
  const loadingPerson = openDiscoverPerson(1), loadingTitle = openDiscoverDetail(discover);
  title.resolve({item:discover}); await loadingTitle;
  person.resolve({person:{name:'Old person'}}); await loadingPerson;
  equal([$('discoverDetailTitle').textContent,state.discoverCurrentDetail.tmdb_id,state.discoverPersonReturn],
    ['Discover B',2,null], 'Current Discover title and back destination');
  const preference = hold('/api/discover/preference');
  const likeButton = $('discoverLikeBtn');
  likeButton.click(); preference.resolve({}); await turn();
  check(likeButton.textContent === 'More like this', 'Like updates its captured button after awaiting');
  closeDiscoverDetail();
  for(let id=0;id<100;id++)storeDiscoverDetail('movie:'+id,{id});
  discoverCachedDetail({kind:'movie',tmdb_id:1});
  storeDiscoverDetail('movie:100',{id:100});
  check(state.discoverDetailCache.size===100 && state.discoverDetailCache.has('movie:1') && !state.discoverDetailCache.has('movie:0'),'Cache evicts the least recently used detail');
  state.discoverDetailCache.get('movie:1').expires=0;
  discoverCachedDetail(discover);
  check(!state.discoverDetailCache.has('movie:1'),'Cache removes expired details on access');

  state.activeView='downloads';
  const history=(scope,offset=0)=>hold('/api/downloads?scope='+scope+'&limit=50&offset='+offset);
  const done=history('completed'), failed=history('failed');
  const filter=name=>document.querySelector('[data-download-filter="'+name+'"]').click();
  const snapshot=(scope,id,seq,more=false)=>({jobs:[{id,name:id,status:scope}],snapshot_seq:seq,view:{scope,has_more:more,total:2,returned:1}});
  filter('completed'); filter('failed');
  failed.resolve(snapshot('failed','failed-one',4,true)); await turn();
  done.resolve(snapshot('completed','completed-one',5)); await turn();
  const more=history('failed',1);
  document.querySelector('[data-download-history-more]').click();
  await more.request; more.resolve(snapshot('failed','failed-two',6)); await turn();
  equal([state.downloadFilter,state.downloadHistoryOffset,state.downloadSnapshot.jobs.map(j=>j.id),state.downloadHistoryByFilter.completed],
    ['failed',1,['failed-one','failed-two'],[]],'Load more paginates Failed only');

  const oldSnapshot=history('failed',1), loadingOld=loadDownloads();
  oldSnapshot.resolve(snapshot('failed','stale-backend-row',3)); await loadingOld;
  equal(state.downloadHistoryLoaded.map(j=>j.id),['failed-one','failed-two'],'Earlier backend snapshot leaves the cache intact');

  state.selectedGroup='alt.tick'; state.articlePaging={page:1,page_count:1};renderArticleSummary();
  setMainView('browse'); await new Promise(requestAnimationFrame);
  check(browseLiveTickAllowed() && browseLiveTick!==null,'Returning to Browse arms its status tick');
  setMainView('downloads');
  check(!browseLiveTickAllowed() && browseLiveTick===null,'Leaving Browse cancels its status tick');
  setMainView('browse'); setMainView('downloads'); await new Promise(requestAnimationFrame);
  check(!browseLiveTickAllowed() && browseLiveTick===null,'Deferred Browse entry cannot rearm a hidden tick');
  setMainView('browse'); await new Promise(requestAnimationFrame);
  check(browseLiveTickAllowed() && browseLiveTick!==null,'Second Browse visit resumes its status tick');
  return 'Passed';
}

async function runBrowserFixture(executable, fixtureFunctionCall, {
  portable = false, blockedStorage = false, windowSize = '1600,1000', viewport, screenshots, accessibility, interaction
} = {}) {
  assert(executable, 'Set NEWZDECK_BENCH_BROWSER to a Chrome or Edge executable');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'newzdeck-browse-fixture-'));
  let browser, socket, exited;
  try {
    const fixture = path.join(temp, 'fixture.html');
    const profile = path.join(temp, 'profile');
    // Keep the production DOM, listeners and renderers. Replace startup polling
    // with an isolated synthetic provider and a deterministic image response.
    const app = source.slice(0, source.indexOf('(async function initializeApp()'));
    fs.writeFileSync(path.join(temp, 'fixture.js'), app + `
      window.fixtureResult = (${fixtureFunctionCall})
        .then(result => ({result}), error => ({error: error.stack}));`);
    const html = fs.readFileSync(path.join(staticRoot, 'index.html'), 'utf8')
      .replace('<html', portable ? '<html data-portable="true"' : '<html')
      .replace(/href="\/(styles\.css|themes\.css|app-icon\.ico)[^"]*"/g,
        (_, filename) => `href="${pathToFileURL(path.join(staticRoot, filename)).href}"`)
      .replace(/src="\/app-icon\.ico"/g,
        `src="${pathToFileURL(path.join(staticRoot, '../../assets/NewzDeck.ico')).href}"`)
      .replace(/<script src="\/app\.js[^"]*"><\/script>/,
        '<script src="fixture.js"></script>');
    fs.writeFileSync(fixture, html);
    browser = spawn(executable, [
      '--headless', '--disable-gpu', '--disable-sync', '--disable-extensions', '--disable-background-networking',
      '--no-first-run', `--window-size=${windowSize}`, `--user-data-dir=${profile}`,
      '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let errors = '';
    browser.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4000); });
    exited = once(browser, 'exit').catch(() => {});
    const endpoint = await waitForPage(browser, profile).catch(error => { throw Error(error.message + '\n' + errors); });
    socket = new WebSocket(endpoint);
    await once(socket, 'open');
    await browserCommand(socket, 'Page.enable');
    await browserCommand(socket, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    if (viewport) {
      await browserCommand(socket, 'Emulation.setDeviceMetricsOverride', {
        width: viewport[0], height: viewport[1], deviceScaleFactor: 1, mobile: false,
      });
    }
    if (blockedStorage) {
      await browserCommand(socket, 'Page.addScriptToEvaluateOnNewDocument', {
        source: `for (const key of ['localStorage', 'sessionStorage']) {
          Object.defineProperty(window, key, {
            get() { throw new DOMException('Test blocked browser storage', 'SecurityError'); }
          });
        }`,
      });
    }
    const loaded = new Promise(resolve => socket.addEventListener('message', ({ data }) => {
      if (JSON.parse(data).method === 'Page.loadEventFired') resolve();
    }));
    await browserCommand(socket, 'Page.navigate', { url: pathToFileURL(fixture).href });
    await Promise.race([loaded, sleep(5000)]);
    const { result, exceptionDetails } = await browserCommand(socket, 'Runtime.evaluate', {
      expression: 'window.fixtureResult', awaitPromise: true, returnByValue: true,
    }, 45000);
    assert(!exceptionDetails, JSON.stringify(exceptionDetails));
    assert(result.value?.result, result.value?.error || 'Browser fixture did not initialize');
    if (interaction) await interaction(socket);
    if (accessibility) {
      const { exceptionDetails: accessibilityError } = await browserCommand(socket, 'Runtime.evaluate', {
        expression: `window.reviewScreen(${JSON.stringify(accessibility.screen)})`, awaitPromise: true,
      });
      assert(!accessibilityError, JSON.stringify(accessibilityError));
      const { nodes } = await browserCommand(socket, 'Accessibility.getFullAXTree');
      const known = nodes.filter(node => !node.ignored);
      for (const [role, name] of accessibility.named) {
        assert(known.some(node => node.role?.value === role && node.name?.value === name),
          `Missing accessible ${role} named ${name}`);
      }
      assert.equal(known.filter(node => node.role?.value === 'radio').length, accessibility.radios);
    }
    if (screenshots) {
      fs.mkdirSync(screenshots.directory, { recursive: true });
      for (const label of screenshots.labels) {
        const state = await browserCommand(socket, 'Runtime.evaluate', {
          expression: `window.reviewScreen(${JSON.stringify(label)})`, awaitPromise: true,
        });
        assert(!state.exceptionDetails, JSON.stringify(state.exceptionDetails));
        const shot = await browserCommand(socket, 'Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(screenshots.directory, `${label}.png`), Buffer.from(shot.data, 'base64'));
      }
    }
    return result.value.result;
  } finally {
    if (browser?.exitCode === null) {
      if (socket?.readyState === WebSocket.OPEN) {
        await Promise.race([browserCommand(socket, 'Browser.close').catch(() => {}), exited]);
      } else browser.kill();
      await exited;
    }
    socket?.close();
    const resolved = fs.realpathSync(temp);
    assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
    assert(path.basename(resolved).startsWith('newzdeck-browse-fixture-'));
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { runBrowserFixture, waitForPage, browserCommand };

if (require.main === module) {
  if (process.argv.includes('--browser')) {
    const browser = process.env.NEWZDECK_BENCH_BROWSER;
    runBrowserFixture(browser, `(${browserFixture})(${image}, ${JSON.stringify(sorts)})`)
      .then(async result => ({ ...result, automaticPages: await runBrowserFixture(browser, `(${phase6Fixture})(${image})`, { portable: true, blockedStorage: true }) }))
      .then(async result => ({ ...result, workspaceAudit: await runBrowserFixture(browser,
        `(${workspaceAuditFixture})(${image})`, { windowSize: '1024,820' }) }))
      .then(async result => ({ ...result, wave2a: await runBrowserFixture(browser, `(${wave2aFixture})(${image})`) }))
      .then(result => console.log(JSON.stringify(result)))
      .catch(error => {
        console.error(error);
        process.exitCode = 1;
      });
  } else validateModel(Number(process.argv[2] || 10000));
}
