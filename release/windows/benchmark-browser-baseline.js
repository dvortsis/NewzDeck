'use strict';

// Phase 0. Use the shipped functions and synthetic data without starting NewzDeck.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { pathToFileURL } = require('node:url');

const source = fs.readFileSync(path.join(__dirname, '../../src/app/static/app.js'), 'utf8');
function declaration(name) {
  const first = new RegExp(`^(?:async )?function ${name}\\([^\\n]*`, 'm').exec(source);
  if (!first) throw new Error(`Missing production function ${name}`);
  if (first[0].trimEnd().endsWith('}')) return first[0];
  const rest = source.slice(first.index + first[0].length);
  const end = /^}/m.exec(rest);
  if (!end) throw new Error(`Missing end of ${name}`);
  return first[0] + rest.slice(0, end.index + 1);
}

function browserGalleryFixture() {
  const state = {
    articles: [], selectedItems: new Map(), previewCache: new Map(), imageThumbCache: new Map(),
    downloadedIndex: new Set(), queuedIndex: new Set(), continuousMode: true, galleryVirtualTopBatches: [],
  };
  const els = { articlesList: document.querySelector('#fixture'), articleSort: { value: 'newest' } };
  const itemDownloadKey = articleKey;
  const effectiveViewMode = () => 'gallery';
  const activeThumbFailure = () => null;
  const articleStatusClass = () => '';
  const articleStatusBadge = () => '';
  const escapeHtml = s => s;
  const formatBytes = String;
  const shortDate = String;
  const continuousSentinelMarkup = () => '';
  const noop = () => {};
  const wireGalleryCards = noop, wireThumbnailImages = noop, observeThumbnails = noop;
  const scheduleEmptyGalleryImageSweep = noop, renderRelatedMediaPane = noop, updateNewContentBoundaryDom = noop;
  const scheduleGalleryVirtualization = noop, unregisterThumbnailHolder = noop, perfRecord = noop;
  const scheduleThumbnailDemandScan = noop;
  const results = [];
  for (const size of [300, 2000, 10000]) {
    state.articles = Array.from({ length: size }, (_, index) => ({
      article: index + 1, subject: `Fixture ${index}.jpg`, complete: true, bytes: 102400,
      date: '2025-01-01', media: { kind: 'image', filename: `Fixture ${index}.jpg` },
    }));
    const items = state.articles.map((a, index) => ({ a, index }));
    for (const sort of ['newest', 'oldest']) {
      els.articleSort.value = sort;
      state.galleryVirtualTopBatches = [];
      state.galleryVirtualTopHeight = 0;
      els.articlesList.scrollTop = 0;
      const started = performance.now();
      renderGallery(items);
      const first = els.articlesList.querySelector('.media-card').getBoundingClientRect();
      if (first.height <= 0) throw new Error('Gallery card did not lay out');
      const renderLayoutMs = Math.round((performance.now() - started) * 10) / 10;
      compactGalleryDom();
      const topCards = els.articlesList.querySelectorAll('.media-card').length;
      const topElements = els.articlesList.querySelectorAll('*').length;
      els.articlesList.scrollTop = els.articlesList.scrollHeight;
      compactGalleryDom();
      const bottomCards = els.articlesList.querySelectorAll('.media-card').length;
      results.push({ size, sort, render_layout_ms: renderLayoutMs, top_cards: topCards, top_elements: topElements,
        bottom_cards_after_one_compaction: bottomCards });
    }
  }
  document.querySelector('#results').textContent = JSON.stringify(results);
}

function runBrowserGallery(executable) {
  assert(executable, 'Set NEWZDECK_BENCH_BROWSER to the Chrome or Edge executable');
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'newzdeck-gallery-'));
  try {
    const htmlPath = path.join(fixtureRoot, 'fixture.html');
    const css = pathToFileURL(path.join(__dirname, '../../src/app/static/styles.css')).href;
    const functions = ['articleKey', 'articleGroup', 'previewKey', 'galleryCard', 'renderGallery',
      'galleryVirtualizationEnabled', 'galleryVirtualSpacer', 'compactGalleryDom'].map(declaration).join('\n');
    // Bind the production functions inside the browser fixture so they share its state.
    const body = browserGalleryFixture.toString().replace('{', `{\n${functions}\n`);
    fs.writeFileSync(htmlPath, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}">
      <div id="fixture" class="articles-list media-gallery" style="height:650px!important;width:1200px;--thumb-min:175px;overflow:auto"></div>
      <pre id="results">pending</pre><script>try { (${body})(); } catch (e) { document.querySelector('#results').textContent = 'Error: ' + e.stack; }</script>`);
    const child = spawnSync(executable, ['--headless', '--disable-gpu', '--disable-sync', '--disable-extensions',
      '--disable-background-networking', '--no-first-run', `--user-data-dir=${path.join(fixtureRoot, 'profile')}`, '--dump-dom',
      pathToFileURL(htmlPath).href], { encoding: 'utf8', timeout: 45000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    if (child.error) throw child.error;
    assert.equal(child.status, 0, child.stderr);
    const result = /<pre id="results">([\s\S]*?)<\/pre>/.exec(child.stdout)?.[1];
    assert(result?.startsWith('['), result || child.stderr);
    console.log(JSON.stringify(JSON.parse(result)));
  } finally {
    const resolved = fs.realpathSync(fixtureRoot);
    assert.equal(path.dirname(resolved), fs.realpathSync(os.tmpdir()));
    assert(path.basename(resolved).startsWith('newzdeck-gallery-'));
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[2] === '--dom') {
  runBrowserGallery(process.env.NEWZDECK_BENCH_BROWSER);
  process.exit(0);
}

const count = Number(process.argv[2] || 10_000);
assert([10_000, 100_000, 1_000_000].includes(count));
const state = {
  articles: [], selectedGroup: 'alt.fixture', continuousMode: true,
  mediaSetIndexBuckets: new Map(), mediaSetIndexSingles: new Map(), mediaSetIndexSeenKeys: new Map(),
};
const els = {
  articleSort: { value: 'newest' }, contentFilter: { value: 'images' },
  articleLimit: { value: '300', options: [{ value: '300' }, { value: '1000' }] }, articlesList: {},
};
const callbacks = [];
let requests = 0;
let renderedSorts = 0;
const sandbox = {
  state, els, performance, perfRecord() {}, applyThumbnailSize() {}, updateContinuousButton() {},
  renderArticleSearchHistory() {}, renderArticles() { renderedSorts++; },
  effectiveViewMode: () => 'gallery', continuousObserver: null, continuousJumpHeld: () => false,
  $: id => id === 'continuousSentinel' ? {} : null,
  IntersectionObserver: class {
    constructor(callback) { this.callback = callback; }
    observe() { callbacks.push(this.callback); }
    disconnect() {}
  },
  async loadArticles({ page }) {
    requests++;
    state.articlePage = page;
    state.articlePaging = { has_older: page < Math.ceil(count / 300), next_older_page: page + 1 };
    sandbox.wireContinuousObserver();
  },
};
vm.createContext(sandbox);
vm.runInContext([
  'articleKey', 'articleGroup', 'applyStoredGroupControls', 'galleryVirtualizationEnabled',
  'loadOlderArticles', 'wireContinuousObserver', 'mergeArticlePages', 'sortArticles',
  'mediaSetNormalizeBase', 'mediaSetPosterKey', 'mediaSetSubjectSequence', 'mediaSetSequenceBase',
  'mediaSetKey', 'resetMediaSetIndex', 'addMediaSetIndexItem', 'mediaSetIndexSnapshot',
  'rebuildMediaSetIndex', 'appendMediaSetIndex',
].map(declaration).join('\n'), sandbox);

function timed(fn) {
  const start = performance.now();
  const result = fn();
  return [Math.round((performance.now() - start) * 100) / 100, result];
}

function item(index) {
  const number = count - index;
  const album = Math.floor(index / 500).toString(36);
  const sequence = index % 500 + 1;
  const filename = `Mountain-Album-${album}-img-${sequence}.jpg`;
  const date = index % 100 === 0 ? 'invalid' : new Date(Date.UTC(2025, 0, 1) + (number + (index % 17) * 311) * 1000).toISOString();
  const a = {
    article: number, message_id: `${number}@example.invalid`, complete: true, date,
    from: 'Fixture <poster@example.invalid>', subject: filename, media: { filename, kind: 'image' },
  };
  if (index % 10 === 0) a.subject = 'Sponsored offer visit example.invalid';
  return a;
}

async function main() {
  sandbox.applyStoredGroupControls({article_sort: 'oldest', binary_package_sort: 'size_desc', content_filter: 'all', article_limit: 1000});
  sandbox.applyStoredGroupControls({});
  const emptyGroupControls = {
    article_sort: els.articleSort.value, binary_package_sort: state.binaryPackageSort,
    content_filter: els.contentFilter.value, article_limit: els.articleLimit.value,
  };
  state.articleSearchTerm = '';
  state.articlePage = 1;
  state.articlePaging = { has_older: true, next_older_page: 2 };
  sandbox.wireContinuousObserver();
  for (let i = 0; i < callbacks.length; i++) {
    callbacks[i]([{ isIntersecting: true }]);
    assert(requests < Math.ceil(count / 300), 'synthetic cursor failed to make progress');
  }

  const input = Array.from({ length: count }, (_, index) => item(index));
  state.articles = input;
  const gateBySort = {};
  for (const sort of ['newest', 'oldest', 'size_desc', 'size_asc', 'subject_asc', 'subject_desc', 'poster_asc']) {
    els.articleSort.value = sort;
    gateBySort[sort] = sandbox.galleryVirtualizationEnabled();
  }
  els.articleSort.value = 'oldest';
  const first = input.slice(0, 300);
  state.articles = first;
  const [sortFirstPageMs] = timed(() => sandbox.sortArticles(false));
  state.articles = input;
  const [sortLoadedMs] = timed(() => sandbox.sortArticles(true));
  const [mergeDuplicateMs, merged] = timed(() => sandbox.mergeArticlePages(input, input.slice(-300)));
  assert.equal(merged.length, count);
  const [groupFullMs, grouped] = timed(() => sandbox.rebuildMediaSetIndex(input.map((a, index) => ({ a, index })), { includeUngrouped: false }));
  const [groupAppendMs, appended] = timed(() => sandbox.appendMediaSetIndex(input.slice(-300).map((a, index) => ({ a, index: count - 300 + index }))));
  assert.equal(appended.changedKeys.size, 0);
  assert.equal(appended.groups.length, grouped.groups.length);
  assert.equal(grouped.groups.reduce((sum, group) => sum + group.members.length, 0), count);
  assert.equal(renderedSorts, 1);
  console.log(JSON.stringify({
    input_headers: count, empty_group_controls: emptyGroupControls, virtualization_gate_by_sort: gateBySort,
    simulated_automatic_pages_after_first: requests, sort_first_300_ms: sortFirstPageMs,
    sort_loaded_oldest_ms: sortLoadedMs, merge_300_duplicates_ms: mergeDuplicateMs,
    image_set_count: grouped.groups.length, group_full_ms: groupFullMs, group_append_300_duplicates_ms: groupAppendMs,
    peak_process_rss_mib: Math.round(process.resourceUsage().maxRSS / 1024 * 10) / 10,
  }));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
