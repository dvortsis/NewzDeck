// Newsgroups page checks that need no browser. Each block names the review item it protects.
const fs = require('fs'), vm = require('vm'), assert = require('assert'), path = require('path');
const js = fs.readFileSync(path.join(__dirname, '../../src/app/static/app.js'), 'utf8');

function source(start, end) {
  const a = js.indexOf(start), b = js.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `missing ${start}..${end}`);
  return js.slice(a, b);
}

// A clock the tests control.
function clock() {
  let now = 1_000_000, id = 0;
  const timers = new Map();
  return {
    Date: { now: () => now },
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: n => timers.delete(n),
    run(ms) {
      const end = now + ms;
      for (let guard = 0; guard < 10000; guard++) {
        const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]); now = next[1].at; next[1].fn();
      }
      now = end;
    },
    get pending() { return timers.size; },
  };
}

// T8: a photo hidden by a passing problem comes back, at most twice.
{
  const time = clock(), renders = [];
  const state = { unpreviewableMediaKeys: new Set(), unsupportedMediaKeys: new Set(), thumbFailureCache: new Map(),
    imageThumbCache: new Map(), activeView: 'browse', browseStopped: false, groupRelatedMedia: false, providerId: 'p', selectedGroup: 'g' };
  const document = { hidden: false };
  const ctx = { state, document, ...time, renderArticles: o => renders.push(o.reason) };
  vm.createContext(ctx);
  vm.runInContext(source('const hiddenPreviewRetries=', 'function rememberPreviewUnavailable('), ctx);
  const hide = (key, info) => { state.unpreviewableMediaKeys.add(key); ctx.scheduleHiddenPreviewRestore(key, info); };
  const passing = { code: 'provider_temporary', retryable: true }, missing = { code: 'article_missing', retryable: false };
  hide('p|g|a', passing); hide('p|g|b', missing); hide('p|g|c', { code: 'deferred_preview_exhausted', retryable: false });
  time.run(60_000);
  assert.strictEqual(renders.length, 0, 'retried too soon');
  time.run(120_000);
  assert.deepStrictEqual([...state.unpreviewableMediaKeys], ['p|g|b'], 'missing articles stay hidden, others return');
  assert.strictEqual(renders.length, 1, 'one redraw for the whole batch');
  hide('p|g|a', passing);
  time.run(300_000);
  assert(state.unpreviewableMediaKeys.has('p|g|a'), 'second retry came too soon');
  time.run(400_000);
  assert(!state.unpreviewableMediaKeys.has('p|g|a'), 'second retry never came');
  hide('p|g|a', passing);
  time.run(3_600_000);
  assert(state.unpreviewableMediaKeys.has('p|g|a'), 'kept retrying forever');
  assert.strictEqual(time.pending, 0, 'left a timer running');
  // Nothing returns while the page is hidden or stopped.
  document.hidden = true;
  hide('p|g|d', passing);
  time.run(600_000);
  assert(state.unpreviewableMediaKeys.has('p|g|d'), 'redrew a hidden page');
  document.hidden = false;
  time.run(60_000);
  assert(!state.unpreviewableMediaKeys.has('p|g|d'), 'did not return when the page was shown again');
  for (let i = 0; i < 9000; i++) ctx.scheduleHiddenPreviewRestore(`p|g|x${i}`, passing);
  assert(vm.runInContext('hiddenPreviewRetries.size', ctx) <= 5000, 'the retry list has no limit');
}

// T3: one waiting request carries many thumbnails, and any trouble falls back to single requests.
async function thumbnailChannel() {
  const pause = (ms = 0) => new Promise(done => setTimeout(done, ms));
  function page() {
    const calls = [], server = { jobs: new Map(), ok: true, down: false, forget: false, refuse: new Set(), hold: null, wake: null };
    const state = { browseRequestsInFlight: 0, browseAbortController: new AbortController(), activeSingles: 0, singles: 0 };
    const api = async (url, body) => {
      if (url === '/api/thumbnail/image') { state.singles++; await pause(1); return { single: true }; }
      calls.push(JSON.parse(JSON.stringify(body)));
      await pause(1);
      if (server.down) throw Object.assign(new Error('network'), { code: 'x' });
      if (!server.ok) return server.ok === null ? {} : { ok: false };
      for (const id of body.got || []) server.jobs.delete(id);
      if (body.start) {
        const refused = [];
        for (const job of body.start) if (server.refuse.has(job.request.n)) refused.push(job.id); else server.jobs.set(job.id, job.request);
        return { ok: true, refused };
      }
      if (server.forget) server.jobs.clear();
      for (let i = 0; i < 200 && server.hold; i++) await pause(5);
      if (server.down) throw new Error('network');
      const lost = body.open.filter(id => !server.jobs.has(id));
      const results = [...server.jobs].map(([id, r]) => ({ id, ...(r.bad ? { status: 422, data: { error: 'gone', error_code: 'article_missing', code: 'missing' } } : { status: 200, data: { n: r.n } }) }));
      return { ok: true, results, lost };
    };
    const ctx = { state, api, performance, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)), clearTimeout, Promise, Error, Map, Date,
      makeBrowseSessionToken: () => 'tab-token', updateBrowseStop() {}, perfRecord() {}, recordPairedThumbnailTransport() {},
      thumbnailDemandClass: () => 'visible-item', thumbnailErrorReason: e => e.code || 'x', friendlyTransportErrorMessage: m => m,
      acquireThumbnailHttpAdmission: async () => { state.activeSingles++; }, releaseThumbnailHttpAdmission: () => { state.activeSingles--; } };
    vm.createContext(ctx);
    vm.runInContext(source('function browseCancelledClientError(', 'function pumpThumbnailHttpAdmission('), ctx);
    vm.runInContext(source('function apiFailure(', 'async function api('), ctx);
    vm.runInContext(source('const thumbChannel=', 'function browseCacheLimits('), ctx);
    vm.runInContext(source('async function thumbnailImageApiTimed(', 'async function finishImageThumbnailResponseTimed('), ctx);
    const get = (request, reason = 'primary', task = { role: 'item' }, options) => ctx.thumbnailImageApiTimed(request, options || { signal: state.browseAbortController.signal }, reason, task);
    const channel = vm.runInContext('thumbChannel', ctx);
    return { calls, server, state, get, channel };
  }
  const many = (p, count, from = 0) => Promise.all(Array.from({ length: count }, (_, n) => p.get({ n: n + from })));

  let p = page();
  let out = await many(p, 50);
  assert.deepStrictEqual(out.map(x => x.n), Array.from({ length: 50 }, (_, n) => n), 'every thumbnail gets its own answer');
  assert.strictEqual(p.state.singles, 0, 'the channel carries them all');
  assert(p.calls.filter(c => c.start).every(c => c.start.length <= 12), 'lists are sent in small pieces');
  assert(p.calls.length < 20, `${p.calls.length} requests for 50 thumbnails`);
  assert.strictEqual(p.channel.jobs.size, 0); assert.strictEqual(p.state.browseRequestsInFlight, 0, 'Stop must hide again');
  await pause(60);
  const quiet = p.calls.length; await pause(80);
  assert.strictEqual(p.calls.length, quiet, 'nothing is asked while nothing is wanted');
  await many(p, 1, 99);
  assert(p.server.jobs.size <= 1, 'old results are handed back');

  const err = await p.get({ n: 1, bad: true }).then(() => null, e => e);
  assert(err && err.status === 422 && err.code === 'missing' && err.data.error_code === 'article_missing' && err.message === 'gone', 'errors look the same as before');

  p = page(); p.server.ok = null;
  assert((await many(p, 3)).every(x => x.single), 'an older server');
  const asked = p.calls.length; await many(p, 3);
  assert.strictEqual(p.calls.length, asked, 'it is not asked again at once'); assert.strictEqual(p.state.activeSingles, 0);

  p = page(); p.server.forget = true;
  assert((await many(p, 3)).every(x => x.single), 'a restart must not leave a thumbnail waiting');
  p = page(); p.server.refuse.add(1);
  out = await many(p, 3);
  assert.deepStrictEqual(out.map(x => x.single ? 's' : x.n), [0, 's', 2], 'only a refused one uses a single request');
  p = page(); p.server.hold = true;
  let wait = many(p, 3); await pause(60); p.server.down = true; p.server.hold = null;
  assert((await wait).every(x => x.single), 'a broken connection'); assert.strictEqual(p.channel.polling, false);

  // Leaving the group stops them at once, and the server is told.
  p = page(); p.server.hold = true;
  wait = Promise.allSettled([p.get({ n: 1 }), p.get({ n: 2 })]); await pause(60);
  assert.strictEqual(p.state.browseRequestsInFlight, 2);
  p.state.browseAbortController.abort();
  assert((await wait).every(x => x.reason?.code === 'browse-cancelled')); assert.strictEqual(p.channel.jobs.size, 0); assert.strictEqual(p.state.browseRequestsInFlight, 0);
  p.state.browseAbortController = new AbortController(); p.server.hold = null; await pause(60);
  await many(p, 2, 10); assert(p.calls.some(c => c.got.includes('t1') && c.got.includes('t2')), 'dropped thumbnails are reported');
  assert.strictEqual((await p.get({ n: 5 }, 'primary', null, { signal: AbortSignal.abort() }).catch(e => e)).code, 'browse-cancelled');

  // These keep single requests.
  p = page();
  for (const [reason, task, options] of [['speculative', { role: 'item' }], ['retry-after-full-preview', { role: 'item' }], ['primary', { role: 'set-cover' }], ['primary', { role: 'item' }, { timeoutMs: 5 }]])
    assert((await p.get({ n: 1 }, reason, task, options)).single, reason);
  assert.strictEqual(p.calls.length, 0);
}

// 5.6: the page asks for photos past the tiles it has built, so the server is not left waiting.
{
  const photo = n => ({ key: `k${n}`, complete: true, media: { kind: n % 10 === 3 ? 'video' : 'image' } });
  const articles = Array.from({ length: 200 }, (_, n) => photo(n));
  const items = articles.map((a, index) => ({ a, index })).reverse();  // shown in a different order than loaded
  const positions = new Map(items.map((item, n) => [item.a.key, n]));
  const run = ({ down = true, demanded = 0, downloading = false, edge = 9, on = true } = {}) => {
    const queued = [];
    const ctx = { state: { articles, imageThumbCache: new Map([['k188', {}]]) }, galleryWindow: { items, positions, layout: { columns: 5, stride: 200 } },
      THUMB_LOOK_AHEAD: on, articleKey: a => a.key, previewKey: a => a.key, activeDownloadTraffic: () => downloading, thumbnailTaskQueued: index => index === 187,
      queueThumbnail: (index, priority, distance) => { queued.push({ index, priority, distance }); return true; } };
    vm.createContext(ctx);
    vm.runInContext(source('function queueThumbnailsAhead(', '\nfunction '), ctx);
    // Tiles exist for display positions 0..edge only.
    const holders = Array.from({ length: edge + 1 }, (_, n) => ({ dataset: { thumbIndex: String(items[n].index) } }));
    ctx.queueThumbnailsAhead(holders, demanded, 60, down, 2000);
    return queued;
  };
  let queued = run();
  assert.strictEqual(queued[0].index, items[10].index, 'starts right after the last tile, in display order');
  assert(queued.every(q => q.priority === 1 && q.distance > 0), 'never ahead of photos on screen');
  assert(queued.every(q => articles[q.index].media.kind === 'image'), 'photos only, videos cost far more');
  assert.strictEqual(queued.length, 43, 'only as far ahead as the look-ahead distance: 10 rows of 5, less 5 videos, 1 loaded and 1 queued');
  assert(!queued.some(q => q.index === 188 || q.index === 187), 'loaded and queued photos are skipped');
  assert.strictEqual(run({ demanded: 55 }).length, 5, 'stops when the page has enough work');
  assert.strictEqual(run({ downloading: true }).length, 0, 'a download goes first');
  assert.strictEqual(run({ on: false }).length, 0, 'the off switch works');
  queued = run({ down: false, edge: 199 });
  assert(queued.length === 0, 'nothing above the first photo');
}

// T7: a queued photo the view has moved far away from is not started.
{
  const articles = Array.from({ length: 1000 }, (_, n) => ({ key: `k${n}` }));
  const positions = new Map(articles.map((a, n) => [a.key, n]));
  let view = 0;
  const ctx = { state: { articles }, articleKey: a => a.key, mediaWindowScrollOffset: () => view, mediaWindowLogicalOffset: offset => offset,
    galleryWindow: { positions, layout: { viewport: 1000, position: n => ({ top: Math.floor(n / 5) * 200 }) } } };
  vm.createContext(ctx);
  vm.runInContext(source('const THUMB_TOO_FAR_PX=', '\nfunction pumpThumbQueue('), ctx);
  const far = (index, role = 'item') => ctx.thumbnailTaskTooFar({ index, role });
  assert(!far(0) && !far(400), 'on screen, and as far ahead as the look-ahead reaches');
  assert(far(450), 'beyond the look-ahead');
  view = 40000;
  assert(far(0) && !far(1000 - 1) && !far(1000 - 400), 'far behind after a jump; near ones stay');
  assert(!far(0, 'set-cover'), 'covers keep their own rules');
  ctx.galleryWindow.layout = null;
  assert(!far(0), 'no gallery, nothing dropped');
}

thumbnailChannel().then(() => console.log('PASS: Newsgroups page behavior'), e => { console.error(e); process.exitCode = 1; });
