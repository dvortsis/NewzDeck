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
    expected.sort(legacyCompare(sort));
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
  const partial = ctx.buildMediaSets(items.slice(0, 2));
  assert.equal(partial.ungrouped.length, 2);
  const promoted = ctx.appendMediaSetIndex(items.slice(2));
  const key = ctx.mediaSetKey(set[0]);
  const members = promoted.groupMap.get(key).members;
  assert.equal(promoted.promoted, true);
  assert.equal(promoted.ungroupedCount, 0);
  assert.equal(ctx.buildMediaSets([...items].reverse()).groupMap.get(key).members, members, 'Reorder reuses membership');
  set[2].media.filename = 'Desert003.jpg';
  assert.equal(ctx.buildMediaSets(items).ungrouped.length, 3, 'Resolved filename can move a set member');
  set[2].media.filename = 'Sunset003.jpg';
  assert.equal(ctx.buildMediaSets(items).groups.length, 1, 'Resolved member can rejoin');
  assert.equal(ctx.buildMediaSets(items.slice(0, 2)).groups.length, 0, 'Filter demotes a set below three');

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
  window.fetch = async (url, options) => {
    let body = {};
    if (url === '/api/thumbnail/image') {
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
  return { measurements, setsTop, setsBottom, keyboardMs, inputToFrameMs, requests, paintEntries,
    browserHeapMiB: performance.memory?.usedJSHeapSize / 1048576 };
}

async function waitForPage(browser, profile) {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120 && browser.exitCode === null; i++) {
    if (fs.existsSync(portFile)) {
      const [port] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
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

function browserCommand(socket, method, params = {}) {
  const id = ++browserCommand.sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error(`Browser command timed out: ${method}`)), 15000);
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

async function runBrowserFixture(executable, fixtureFunctionCall) {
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
      .replace(/href="\/(styles\.css|themes\.css|app-icon\.ico)[^"]*"/g,
        (_, filename) => `href="${pathToFileURL(path.join(staticRoot, filename)).href}"`)
      .replace(/<script src="\/app\.js[^"]*"><\/script>/,
        '<script src="fixture.js"></script>');
    fs.writeFileSync(fixture, html);
    browser = spawn(executable, [
      '--headless', '--disable-gpu', '--disable-sync', '--disable-extensions', '--disable-background-networking',
      '--no-first-run', '--window-size=1600,1000', `--user-data-dir=${profile}`,
      '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let errors = '';
    browser.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4000); });
    exited = once(browser, 'exit').catch(() => {});
    const endpoint = await waitForPage(browser, profile).catch(error => { throw Error(error.message + '\n' + errors); });
    socket = new WebSocket(endpoint);
    await once(socket, 'open');
    await browserCommand(socket, 'Page.enable');
    const loaded = new Promise(resolve => socket.addEventListener('message', ({ data }) => {
      if (JSON.parse(data).method === 'Page.loadEventFired') resolve();
    }));
    await browserCommand(socket, 'Page.navigate', { url: pathToFileURL(fixture).href });
    await Promise.race([loaded, sleep(5000)]);
    const { result, exceptionDetails } = await browserCommand(socket, 'Runtime.evaluate', {
      expression: 'window.fixtureResult', awaitPromise: true, returnByValue: true,
    });
    assert(!exceptionDetails, JSON.stringify(exceptionDetails));
    assert(result.value?.result, result.value?.error || 'Browser fixture did not initialize');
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

module.exports = { runBrowserFixture };

if (require.main === module) {
  if (process.argv.includes('--browser')) {
    runBrowserFixture(process.env.NEWZDECK_BENCH_BROWSER, `(${browserFixture})(${image}, ${JSON.stringify(sorts)})`)
      .then(result => console.log(JSON.stringify(result)))
      .catch(error => {
        console.error(error);
        process.exitCode = 1;
      });
  } else validateModel(Number(process.argv[2] || 10000));
}
