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

// T9: a video that opens on black gets a picture from a little later, when the sample reaches it.
async function videoFrames() {
  const time = clock();
  let video;
  function fakeVideo({ duration, picture, stall = [], errorAt = null }) {
    const listeners = {};
    const v = { style: {}, seeks: [], duration, seekable: { length: 1 }, videoWidth: 1280, videoHeight: 720, t: 0,
      addEventListener(type, fn, o) { (listeners[type] ||= []).push({ fn, once: o?.once }); },
      fire(type) { const l = listeners[type] || []; listeners[type] = l.filter(x => !x.once); l.forEach(x => x.fn()); },
      load() { if (!this.loaded) { this.loaded = true; time.setTimeout(() => this.fire('loadeddata'), 10); } },
      pause() {}, removeAttribute() {}, remove() {},
      label() { return `${picture(this.t)}@${this.t}`; },
      get currentTime() { return this.t; },
      set currentTime(at) {
        this.seeks.push(at);
        if (at === errorAt) return void time.setTimeout(() => this.fire('error'), 10);
        if (!stall.includes(at)) time.setTimeout(() => { this.t = at; this.fire('seeked'); }, 20);
      } };
    return v;
  }
  function canvas() {
    const c = { width: 0, height: 0, toDataURL: () => c.picture,
      getContext: () => ({ drawImage(source) { c.picture = source.label ? source.label() : source.picture; },
        getImageData(x, y, w, h) {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < w * h; i++) data.set(c.picture.startsWith('black') ? [0, 0, 0, 255] : [i * 7 % 256, i * 13 % 256, i * 29 % 256, 255], i * 4);
          return { data };
        } }) };
    return c;
  }
  const document = { createElement: kind => kind === 'video' ? video : canvas(), body: { appendChild() {} } };
  const ctx = { document, ...time, videoThumbnailError: (code, message) => Object.assign(new Error(message), { code }) };
  vm.createContext(ctx);
  vm.runInContext(source('const VIDEO_FRAME_RETRY_TIMES=', 'function thumbnailTokenFromUrl('), ctx);
  vm.runInContext(source('function pictureLooksBlank(', '\nasync function '), ctx);
  async function frame(options) {
    video = fakeVideo(options);
    const result = ctx.captureVideoFrame('/media/x').then(r => r.dataUrl, e => `failed ${e.code}`);
    time.run(20000);
    return { picture: await result, seeks: video.seeks };
  }
  const blackUntil = until => t => t < until ? 'black' : 'scene';
  let r = await frame({ duration: 10, picture: blackUntil(1) });
  assert.strictEqual(r.picture, 'scene@1.5', 'after a black frame, look again at 1.5 s');
  assert.deepStrictEqual(r.seeks, [0.5, 1.5]);
  r = await frame({ duration: 20, picture: () => 'black' });
  assert.strictEqual(r.picture, 'black@0.75', 'all black: keep the first frame');
  assert.deepStrictEqual(r.seeks, [0.75, 1.5, 3]);
  r = await frame({ duration: 20, picture: blackUntil(9), stall: [1.5] });
  assert.strictEqual(r.picture, 'black@0.75', 'a sample that ends early: keep the first frame');
  assert.strictEqual(time.pending, 0, 'left a timer running');
  r = await frame({ duration: 20, picture: () => 'scene' });
  assert.deepStrictEqual([r.picture, r.seeks], ['scene@0.75', [0.75]], 'a good first frame is kept at once');
  r = await frame({ duration: 1.2, picture: () => 'black' });
  assert.deepStrictEqual([r.picture, r.seeks], ['black@0.06', [0.06]], 'nothing past the end of a short video');
  r = await frame({ duration: 20, picture: blackUntil(9), errorAt: 1.5 });
  assert.strictEqual(r.picture, 'black@0.75', 'a decode error after the first frame keeps it');
  r = await frame({ duration: 20, picture: () => 'scene', errorAt: 0.75 });
  assert.strictEqual(r.picture, 'failed browser-decode-failed', 'no frame at all is still an error');
  r = await frame({ duration: Infinity, picture: () => 'black' });
  assert.deepStrictEqual([r.picture, r.seeks], ['black@0', []], 'no seeking without a known length');
  // The stall case finishes after the seek limit, not after the 12 s limit.
  video = fakeVideo({ duration: 20, picture: () => 'black', stall: [1.5] });
  let settled = false;
  const pending = ctx.captureVideoFrame('/media/x').then(() => { settled = true; });
  time.run(100);
  await new Promise(resolve => setImmediate(resolve));
  assert(!settled, 'finished before the seek limit');
  time.run(1500);
  await pending;
  assert(settled, 'gave up on the stalled seek after 1.5 s');
}

// D1: automatic loading asks for up to 2,000 headers after a short pause, and keeps the slow pace during downloads.
{
  let downloading = false;
  const state = { articles: [], searchMode: false }, els = { articleLimit: { value: '300' } };
  const ctx = { state, els, activeDownloadTraffic: () => downloading };
  vm.createContext(ctx);
  vm.runInContext(source('const BROWSE_BATCH_POSTS=', 'function continueBrowseBatch('), ctx);
  const pages = (limit, posts = 0) => { els.articleLimit.value = String(limit); state.articles = { length: posts }; return ctx.automaticBrowsePages(); };
  assert.deepStrictEqual([pages(300), pages(100), pages(2000), pages(25)], [6, 20, 1, 80], 'up to 2,000 headers a request');
  assert.deepStrictEqual([pages(300, 49000), pages(300, 49500), pages(300, 49990)], [3, 1, 1], 'never past the 50,000 pause');
  assert.strictEqual(ctx.automaticBrowsePause(), 50, 'a short pause');
  downloading = true;
  assert.deepStrictEqual([pages(300), ctx.automaticBrowsePause()], [1, 1800], 'the slow pace while downloading');
  assert(source('function scheduleCatalogue(', 'async function resumeCatalogue(').includes('automaticBrowsePause()'), 'the timer uses the pause');
  assert(source('async function loadArticles(', 'async function loadOlderArticles(').includes('pages:reservation?automaticBrowsePages():1'), 'only automatic requests ask for more');
}

// D1: with nobody blocked, the filter that reruns on each new batch skips working out every poster's address.
{
  let worked = 0;
  const state = { blockedPosters: new Set() };
  const ctx = { state, mediaSetPosterKey: v => { worked++; return String(v).toLowerCase(); } };
  vm.createContext(ctx);
  vm.runInContext(source('function normalizedPoster(', 'function updateMutedPostersButton('), ctx);
  assert.strictEqual(ctx.isPosterBlocked({ from: 'A' }), false);
  assert.strictEqual(worked, 0, 'no address work when nobody is blocked');
  state.blockedPosters.add('a');
  assert.deepStrictEqual([ctx.isPosterBlocked({ from: 'A' }), ctx.isPosterBlocked({ from: 'B' })], [true, false], 'blocking still works');
}
// D1: with someone blocked, each poster's address is worked out once, not once per post and rerun.
{
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(source('const POSTER_KEYS=', 'function mediaSetSubjectSequence('), ctx);
  vm.runInContext('var matched = 0; const realMatch = String.prototype.match; String.prototype.match = function (...a) { matched++; return realMatch.apply(this, a); };', ctx);
  const posters = ['Ann <ann@x.test>', 'bob@y.test (Bob)', 'Carol'];
  for (let i = 0; i < 1000; i++) ctx.mediaSetPosterKey(posters[i % 3]);
  assert(ctx.matched > 0 && ctx.matched <= 6, `worked out ${ctx.matched} times for 3 posters`);
  assert.deepStrictEqual(posters.map(p => ctx.mediaSetPosterKey(p)), ['ann@x.test', 'bob@y.test', 'carol'], 'the same answers');
  for (let i = 0; i < 12000; i++) ctx.mediaSetPosterKey('p' + i);
  assert(vm.runInContext('POSTER_KEYS.size', ctx) <= 10000, 'the remembered answers stay limited');
}

// A4: open visible rows go first, three requests overlap, and Stop aborts the batch.
// A1: inspect the final loaded volume and send only usable tail articles.
{
  const ctx = {normalizeBinarySetBase: s => s, articleGroup: () => 'alt.test', state: {providerId:'p'},
    browsePayload: p => p, api: (_, p) => JSON.parse(JSON.stringify(p))};
  vm.createContext(ctx);
  vm.runInContext(source('function binarySetDescriptor(', 'function binarySetFamily(') +
    source('function archiveSampleEligible(', 'function applyArchiveInspection('), ctx);
  function volume(filename, total, base) {
    return {media:{filename}, segment_total:total, segments:Array.from({length:total}, (_, i) => ({
      part:i+1, article:base+i+1, message_id:'<'+(base+i+1)+'@test>'}))};
  }
  const hints = (a, volumes) => ctx.fetchArchiveContents(a, volumes && {
    members:volumes.map(v => ({a:v, descriptor:ctx.binarySetDescriptor(v)}))
  }, {}).tail_segments;
  for (const name of ['sample.zip', 'sample.7z']) {
    const a = volume(name, 3, 0);
    assert.deepStrictEqual(hints(a), a.segments.slice(1).map(s => ({...s,total:3})));
    a.segments.pop();
    assert.strictEqual(hints(a), undefined);
    assert.strictEqual(hints(volume(name, 1, 0)), undefined);
  }
  const member = a => ({a, descriptor:ctx.binarySetDescriptor(a)});
  const single = volume('sample.rar',1,0);
  single.bytes = 80*1024;
  assert.strictEqual(ctx.archiveSampleMember([member(single)]), undefined);
  single.bytes++;
  delete single.segments[0].part;
  assert.strictEqual(ctx.archiveSampleMember([member(single)]).a, single);
  assert.strictEqual(ctx.fetchArchiveContents(single,null,{}).article, 1);
  const rar = [1,2,3].map(n => member(volume('sample.part0'+n+'.rar',3,10*n)));
  assert.strictEqual(ctx.archiveSampleMember(rar.slice().reverse()), rar[0]);
  assert.strictEqual(ctx.archiveSampleMember([rar[2],rar[1]]), rar[1]);
  rar[0].a.segments.shift();
  assert.strictEqual(ctx.archiveSampleMember([rar[0],rar[2],rar[1]]), rar[1]);
  const expected = rar[1].a.segments.slice(1);
  rar[1].a.segments.reverse().push({part:4,article:0,message_id:'bad'});
  assert.deepStrictEqual(ctx.fetchArchiveContents(rar[1].a,null,{}).rar_segments, expected);
  const first = volume('sample.7z.001', 3, 0), second = volume('sample.7z.002', 2, 3);
  for (const total of [1, 2, 3]) {
    const last = volume('sample.7z.003', total, 5);
    assert.deepStrictEqual(hints(first, [second,last,first]), (total===1?last.segments:last.segments.slice(1))
      .map(s => ({...s,total,...(total===1?{split_volume:true}:{})})));
  }
  const split = volume('sample.z01', 3, 0), main = volume('sample.zip', 2, 10);
  assert.deepStrictEqual(hints(split,[split,main]), [{...main.segments[1],total:2}]);
}

async function archiveWarming() {
  const articles = Array.from({length: 6}, (_, id) => ({
    id, segment_total: 2, segments: [{part: 1, article: id + 1, message_id: '<a@test>'}],
  }));
  const rows = articles.slice(1).map(a => ({
    a, open: a.id === 4,
    getBoundingClientRect: () => a.id === 1 ? {top: -20, bottom: -5} : {top: 1, bottom: 9},
  }));
  const calls = [], time = clock();
  let stopHidden = true;
  const state = {articles, providerId: 'p', providers: [{id: 'p', connections: 8}],
    activeView: 'browse', thumbQueue: [], thumbQueued: new Set()};
  const ctx = {state, rows, ...time, AbortController, document: {hidden: false}, browseEdits: new Map(),
    $: () => ({classList: {toggle: (_, hidden) => { stopHidden = hidden; }}}),
    els: {articlesList: {getBoundingClientRect: () => ({top: 0, bottom: 10}), querySelectorAll: () => rows}},
    activeBrowseSession: {controller: new AbortController()}, browseForegroundLoading: false, catalogueTimer: null,
    activeDownloadTraffic: () => false, photoGalleryNeedsProviderPassword: () => false,
    isArchiveMode: () => true, isSpamFiltered: () => false, isPosterBlocked: () => false,
    binarySetDescriptor: () => ({family: 'ZIP', order: 1}),
    archiveSidecarCandidate: () => null, cancelBrowseSession() {}, pauseAutomaticBrowse() {}, setArticleLoading() {}, scheduleBrowseLiveStatus() {},
    fetchArchiveContents(a, group, {signal}) {
      calls.push({id: a.id, signal});
      return new Promise(resolve => signal.addEventListener('abort', () => resolve(null), {once: true}));
    },
  };
  vm.createContext(ctx);
  vm.runInContext(source('const backgroundArchiveRows=', 'let catalogueTimer=')
    + source('function updateBrowseStop()', '// Live status on the page:')
    + source('function archiveSampleEligible(', 'function archiveSidecarCandidate('), ctx);
  vm.runInContext('for(const row of rows)backgroundArchiveRows.set(row,{members:[{a:row.a,descriptor:binarySetDescriptor(row.a)}],group:{related:[]}})', ctx);
  const batch = ctx.warmBackgroundDetails();
  await ctx.warmBackgroundDetails();
  assert.deepStrictEqual(calls.map(c => c.id), [4, 2, 3]);
  assert.strictEqual(stopHidden, false);
  ctx.stopBrowse({render: false});
  assert(calls.every(c => c.signal.aborted));
  await batch;
  assert.strictEqual(stopHidden, true);
  assert.strictEqual(time.pending, 0);
}

async function archiveAvailabilityAndNames(){
  const status={},badge={},section={querySelector:()=>status};
  const button={isConnected:true,closest:s=>s==='.archive-section'?section:{querySelector:()=>badge}};
  const ctx={activeBrowseSession:{},state:{providerId:'p'},articleGroup:()=>'alt.test',articleKey:a=>a.article,
    browsePayload:p=>p,archiveActionAbort:()=>({cleanup(){}}),isArchiveMode:()=>false,loadedArticlePosition:()=>0,
    normalizeBinarySetBase:s=>s,archiveProjection:null,backgroundScan:{attempted:new WeakMap()},
    isSpamFiltered:()=>false,isPosterBlocked:()=>false,browseEdits:new Map()};
  vm.createContext(ctx);
  vm.runInContext(source('function sampleArchiveAvailabilityIds(', 'function archiveSampleEligible(')
    +source('function binaryNameResolutionInfo(', 'function binarySetFamily(')
    +source('function backgroundCandidate(', 'function visibleArchiveCandidate(')
    +source('function archiveSampleEligible(', 'function archiveTailSegments(')
    +source('function applyArchiveInspection(', 'async function inspectArchiveContents('),ctx);
  const member=(filename,article)=>{const a={media:{filename},article,bytes:200,segment_total:1,
    segments:[{article,message_id:'<'+article+'@test>'}]};return {a,descriptor:ctx.binarySetDescriptor(a)}};
  const volumes=[member('sample.part01.rar',1),member('sample.part02.rar',2)];
  volumes[0].a.segments=Array.from({length:500},(_,i)=>({message_id:'<s'+i+'@test>'}));
  volumes[0].a.segment_total=502;
  const sample=ctx.sampleArchiveAvailabilityIds(volumes.slice(0,1));
  assert.strictEqual(sample.sampled,true);
  assert.strictEqual(sample.totalKnown,500);
  assert.strictEqual(sample.totalExpected,502);
  assert.strictEqual(sample.unseenCount,2);
  const expected=Array.from({length:32},(_,i)=>'<s'+Math.round(i*499/31)+'@test>');
  assert.deepStrictEqual(Array.from(sample.ids),expected);
  assert.strictEqual(ctx.sampleArchiveAvailabilityIds([volumes[1],volumes[1]]).ids.length,1);
  ctx.api=(_,p)=>{
    assert.deepStrictEqual(Array.from(p.message_ids),expected);
    return {providers_considered:1,parts:[{message_id:expected[31],checks:[{status:'absent'}]}]};
  };
  await ctx.checkArchiveAvailability(volumes.slice(0,1),button);
  assert.match(status.textContent,/Sampled 32 of 500 known parts \(estimate\)/);
  assert.strictEqual(badge.textContent,'Missing parts');
  const related=['sample.sfv','sample.nfo','sample.nzb','sample.vol1+2.par2','sample.par2'].map(member);
  related[0].a.segments[0].article=99;
  const group={members:volumes,related};
  const sampleVolume=ctx.archiveSampleMember([volumes[1]],{sidecar:true}).a;
  sampleVolume.archive_inspection={source:'RAR header'};
  ctx.backgroundScan.attempted.set(sampleVolume,'');
  assert.strictEqual(ctx.backgroundCandidate(sampleVolume,group).sidecarId,related[4].a.segments[0].message_id);
  for(const filename of ['sample.par2','sample.vol1+2.par2','sample.nzb','sample.nfo','sample.sfv']){
    assert.strictEqual(ctx.archiveSidecarCandidate(related).filename,filename);
    related.pop();
  }
  ctx.state.articles=volumes.map(m=>m.a);
  ctx.archiveGroups=()=>[{members:volumes}];
  const result={title:'Recovered',title_source:'PAR2 index',source:'RAR header',names:['inside.mkv'],
    par2:[{name:'Recovered.part01.rar',size:33}]};
  ctx.applyArchiveInspection(volumes[0].a,result);
  for(const {a} of volumes){
    assert.strictEqual(a.name_resolution.title_hint,'Recovered');
    assert.strictEqual(a.name_resolution.title_source,'PAR2 index');
    assert.deepStrictEqual(a.name_resolution.par2,result.par2);
    assert.deepStrictEqual(a.name_resolution.archive_names,result.names);
  }
  assert.strictEqual(ctx.binaryNameResolutionInfo(volumes.slice(1)).hint,'Recovered');
  volumes[1].a.name_resolution.title_hint='Explicit release title';
  volumes[1].a.name_resolution.title_source='NFO sidecar';
  ctx.applyArchiveInspection(volumes[0].a,result);
  assert.strictEqual(ctx.binaryNameResolutionInfo(volumes).hint,'Explicit release title');
}

async function streamNames(){
  const state={browseRequestsInFlight:0,browseAbortController:new AbortController()};
  const options={signal:state.browseAbortController.signal,timeoutMs:2000}, items=[];
  let controller, response=new Response(new ReadableStream({start(c){controller=c;}}),
    {headers:{'Content-Type':'application/x-ndjson; charset=utf-8'}});
  const ctx={state,TextDecoder,AbortController,setTimeout,clearTimeout,updateBrowseStop(){},
    friendlyTransportErrorMessage:m=>m,fetch:async(path,opts)=>{
      assert.strictEqual(path,'/api/articles/resolve-names');
      assert.strictEqual(JSON.parse(opts.body).stream,true);
      return response;
    }};
  vm.createContext(ctx);
  vm.runInContext(source('function apiFailure(', 'function makeBrowseSessionToken('),ctx);
  vm.runInContext(source('async function resolveNamesStream(', 'async function resolveObfuscatedNames('),ctx);
  const pending=ctx.resolveNamesStream({},options,r=>items.push(r.filename));
  const encode=s=>new TextEncoder().encode(s);
  const first=encode('{"type":"item","result":{"filename":"caf\u00e9.jpg"}}\n');
  const split=first.indexOf(0xc3)+1;
  controller.enqueue(first.slice(0,split));
  controller.enqueue(first.slice(split));
  controller.enqueue(encode('{"type":"it'));
  await new Promise(r=>setImmediate(r));
  assert.deepStrictEqual(items,['caf\u00e9.jpg']);
  assert.strictEqual(state.browseRequestsInFlight,1);
  controller.enqueue(encode('em","result":{"filename":"two.png"}}\n\n{"type":"done","resolved":2,"retryable":0}\n'));
  controller.close();
  const data=await pending;
  assert.deepStrictEqual(items,['caf\u00e9.jpg','two.png']);
  assert.strictEqual(data.streamed,true);
  assert.strictEqual(data.resolved,2);
  assert.deepStrictEqual(Array.from(data.results,r=>r.filename),items);
  assert.strictEqual(state.browseRequestsInFlight,0);
  const legacy={results:[{filename:'legacy.jpg'}],resolved:1};
  response={ok:true,json:async()=>legacy};
  assert.strictEqual(await ctx.resolveNamesStream({},options,()=>assert.fail('JSON was applied twice')),legacy);
  assert.strictEqual(state.browseRequestsInFlight,0);
}

async function resumeSearch(){
  const state={}, els=new Proxy({}, {get(target, key){
    return target[key]??={classList:{add(){},remove(){},toggle(name,on){this[name]=on}},style:{}};
  }});
  let polls=0;
  const scanning={id:'j',status:'scanning',can_resume:false};
  const ctx={state,els,startEntireGroupSearchPolling(){polls++},api:async(path,args)=>{
    assert.strictEqual(path,'/api/group-search/resume');
    assert.strictEqual(args.id,'j');
    return {search:scanning};
  }};
  vm.createContext(ctx);
  vm.runInContext(source('function renderEntireGroupSearchStatus(', 'async function startEntireGroupSearch('),ctx);
  for(const job of [null,scanning,{id:'j',status:'cancelled',can_resume:true,query:'photo',remaining_headers:10}]){
    ctx.renderEntireGroupSearchStatus(job);
    assert.strictEqual(els.resumeEntireGroupSearchBtn.classList.hidden,!job?.can_resume);
  }
  await ctx.resumeEntireGroupSearch();
  assert.strictEqual(state.groupSearchJob,scanning);
  assert.strictEqual(els.resumeEntireGroupSearchBtn.classList.hidden,true);
  assert.strictEqual(polls,1);
  assert(js.includes('els.resumeEntireGroupSearchBtn.onclick=resumeEntireGroupSearch'));
}

// F5: a revisit opens on the posts new since the last visit, and a restart reopens at the saved article.
{
  const state={providerId:'p',selectedGroup:'alt.one',browseDirection:'newest',articlePaging:{high:10000,low:1},
    browseSinceArticle:0,browseAnchorArticle:0};
  const ctx={state,els:{articleLimit:{value:'300'}},browsePayload:p=>p};
  vm.createContext(ctx);
  vm.runInContext(source('function articlePageRequest(', 'function hasNextBrowsePage('),ctx);
  const plain=ctx.articlePageRequest(1,{refresh:true});
  assert.strictEqual(plain.anchor,0);
  assert(!('since_article' in plain),'a first visit asks exactly as before');
  state.browseSinceArticle=9950;
  assert.strictEqual(ctx.articlePageRequest(1).since_article,9950);
  assert.strictEqual(ctx.articlePageRequest(2).anchor,10000,'later new-since pages keep the paging anchor');
  state.browseDirection='oldest';
  assert(!('since_article' in ctx.articlePageRequest(1)),'new-since is newest-first only');
  state.browseDirection='newest';state.browseAnchorArticle=4200;
  for(const page of [1,2]){
    const resumed=ctx.articlePageRequest(page,{refresh:page===1});
    assert.strictEqual(resumed.anchor,4200,'a resumed view counts every page from the saved article');
    assert(!('since_article' in resumed),'a resumed view is not scoped to new posts');
  }
}
{
  const loads=[];
  const state={browseAnchorArticle:0,browseSinceArticle:0,browseSinceCount:0,searchMode:false,articlePaging:{page:1}};
  const ctx={state,loadArticles:o=>loads.push(o)};
  vm.createContext(ctx);
  vm.runInContext(source('function browseStartMode(', 'function groupStateKey('),ctx);
  const plain=(o)=>JSON.parse(JSON.stringify(o));
  assert.deepStrictEqual(plain(ctx.browseStartMode({page:1},0)),{anchor:0,since:0,page:1,refresh:true},'no earlier visit opens as before');
  assert.deepStrictEqual(plain(ctx.browseStartMode(undefined,9950)),{anchor:0,since:9950,page:1,refresh:true});
  assert.deepStrictEqual(plain(ctx.browseStartMode({page:1},9950,{direction:'oldest'})),{anchor:0,since:0,page:1,refresh:true});
  assert.deepStrictEqual(plain(ctx.browseStartMode({page:3},9950,{fromTab:true})),{anchor:0,since:0,page:3,refresh:true},'an older saved page still opens');
  assert.deepStrictEqual(plain(ctx.browseStartMode({page:3,direction:'newest',browse_anchor:4200},9950,{fromTab:true})),
    {anchor:4200,since:0,page:1,refresh:false},'a restart opens at the saved article without reloading from the top');
  assert.strictEqual(ctx.browseStartMode({browse_anchor:4200},0).anchor,0,'only a restored tab resumes');
  assert.strictEqual(ctx.browseStartMode({browse_anchor:4200,direction:'oldest'},0,{fromTab:true}).anchor,0,'a watermark from the other direction is ignored');
  assert.strictEqual(ctx.leaveBrowsePositionMode(),false);
  assert.strictEqual(loads.length,0,'Latest pages normally when no mode is on');
  Object.assign(state,{browseSinceArticle:9950,browseSinceCount:50});
  assert.strictEqual(ctx.leaveBrowsePositionMode(),true);
  assert.deepStrictEqual([state.browseSinceArticle,state.browseSinceCount,state.articlePaging],[0,0,null]);
  Object.assign(state,{browseAnchorArticle:4200});
  assert.strictEqual(ctx.leaveBrowsePositionMode({refresh:true}),true);
  assert.strictEqual(state.browseAnchorArticle,0);
  assert.deepStrictEqual(plain(loads),[{page:1,append:false,refresh:false,pageJump:true},{page:1,append:false,refresh:true,pageJump:true}]);
  Object.assign(state,{browseAnchorArticle:4200,searchMode:true});
  assert.strictEqual(ctx.leaveBrowsePositionMode(),false,'search pages keep their own First button');
  const select=source('async function selectGroup(', '\nfunction mergeArticlePages(');
  assert(select.includes('browseStartMode(tab?.view,state.groupVisitBaseline[seenKey(group)],{fromTab:!!opts.fromTab,direction:state.browseDirection})'));
  assert(select.includes('loadArticles({page:start.page,append:false,refresh:start.refresh})'),'a resumed tab skips the forced refresh');
  assert(select.includes('if(opts.fromTab)mergeResumeSnapshot(tab)'),'a restored tab takes the newer local copy');
  assert(select.indexOf('clearBrowsePositionModes()')<select.indexOf('cacheMatches'),'modes never carry over from another group');
  assert(select.includes('state.browseAnchorArticle=cachedTab.browseAnchorArticle||0'),'a cached tab keeps its mode');
  const load=source('async function loadArticles(', 'async function loadOlderArticles(');
  assert(load.includes("if(data.paging?.new_since_active)state.browseSinceCount=Number(data.paging.new_since_count||0);else{state.browseSinceArticle=0;"),'nothing new falls back to every post');
  assert(load.includes('scheduleBrowsePositionSave()'),'each loaded page saves the position');
  assert(js.includes('els.latestArticlesBtn.onclick=()=>leaveBrowsePositionMode()||goToArticlePage(1)'));
  assert(js.includes(':leaveBrowsePositionMode({refresh:true})||loadArticles({page:state.articlePage,append:false,refresh:true})'),'Refresh leaves a scoped view');
  assert(js.includes("if(event.target.closest?.('[data-browse-mode]'))leaveBrowsePositionMode()"),'the summary chip leaves the mode');
  assert(js.includes("els.articlesList.addEventListener('scroll',scheduleBrowsePositionSave,{passive:true})"));
  assert(js.includes("window.addEventListener('pagehide',event=>{if(!event.persisted)saveBrowsePositionOnExit();"));
}
{
  const store=new Map(), saves=[];
  const tab={id:'t1',provider_id:'p',group:'alt.one',view:{browse_anchor:3000,updated_ts:5}};
  const state={browserTabs:[tab],activeBrowserTabId:'t1',selectedGroup:'alt.one',providerId:'p',searchMode:false,
    articlePaging:{start:3901,end:4200,high:4200,low:1},articlePage:1,browseDirection:'newest',browseAnchorArticle:0,
    articles:[{article:4190,segments:[{article:4190},{article:4202}]}]};
  const els={contentFilter:{value:'all'},articleSort:{value:'newest'},articleLimit:{value:'300'},articlesList:{scrollTop:0}};
  let top=null, now=1000;
  const ctx={state,els,browseWindowStart:1,browseForegroundLoading:false,Date:{now:()=>now},JSON,
    captureBrowseAnchor:()=>top,loadedArticlePosition:()=>0,cacheActiveTabArticles:()=>{},saveUiSettings:()=>saves.push(1),
    groupStateKey:(g,p)=>`${p}::${g}`,setTimeout:()=>1,clearTimeout:()=>{},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))}};
  vm.createContext(ctx);
  vm.runInContext(source('function captureBrowserTabView(', 'function browseStartMode('),ctx);
  ctx.captureBrowserTabView();
  assert.strictEqual(tab.view.browse_anchor,0,'the top of the latest page saves no watermark');
  assert.strictEqual(tab.view.updated_ts,1000);
  els.articlesList.scrollTop=5000;top={key:'k',article:4190,offset:-12};
  ctx.persistBrowsePosition();
  assert.strictEqual(tab.view.browse_anchor,4202,'a post is anchored by its last part, as the server keeps it');
  assert.strictEqual(saves.length,1);
  now=2000;ctx.persistBrowsePosition();
  assert.strictEqual(saves.length,1,'the same position is not written to settings again');
  const copy=JSON.parse(store.get('newzdeck_resume_tabs')).t1;
  assert.deepStrictEqual([copy.key,copy.view.browse_anchor,copy.view.updated_ts],['p::alt.one',4202,2000],'every capture keeps a local copy');
  els.articleSort.value='size_desc';
  ctx.persistBrowsePosition();
  assert.strictEqual(tab.view.browse_anchor,4200,'another sort falls back to the page bound');
  ctx.browseForegroundLoading=true;state.articlePaging={start:1,end:300};
  ctx.captureBrowserTabView();
  assert.strictEqual(tab.view.browse_anchor,4200,'a loading page keeps the saved watermark');
  ctx.browseForegroundLoading=false;state.articlePaging={start:3901,end:4200};
  // A restart: the saved settings are older than the local copy.
  tab.view={browse_anchor:1,updated_ts:1};
  ctx.mergeResumeSnapshot(tab);
  assert.strictEqual(tab.view.browse_anchor,4200,'a newer local copy wins');
  tab.view={browse_anchor:7,updated_ts:9e15};
  ctx.mergeResumeSnapshot(tab);
  assert.strictEqual(tab.view.browse_anchor,7,'an older local copy is ignored');
  tab.group='alt.two';tab.view={updated_ts:1};
  ctx.mergeResumeSnapshot(tab);
  assert.strictEqual(tab.view.browse_anchor,undefined,'a copy for another group is ignored');
}

// F5: the page shows working, paused (and why) or idle, with header speed and browser memory.
{
  const time = clock(), n = v => v.toLocaleString(), writes = { className: 0, title: 0, label: 0, metrics: 0 };
  const prop = (target, key, counter) => { let value = ''; Object.defineProperty(target, key, { get: () => value, set: v => { value = v; writes[counter]++; } }); return target; };
  const label = prop({}, 'textContent', 'label'), metrics = prop({}, 'textContent', 'metrics');
  const chip = prop(prop({ children: [label, metrics] }, 'className', 'className'), 'title', 'title');
  let chipShown = true, lookups = 0, batchFull = false, hasNext = true, downloading = false, connections = 5;
  const state = { activeView: 'browse', selectedGroup: 'alt.one', providerId: 'p', searchMode: false, articles: { length: 1200 }, thumbActive: 0, thumbQueue: [],
    continuousLoading: false, smartBinaryPending: false, browseStopped: false, continuousMode: true, browseRequestsInFlight: 0 };
  const summary = { html: '', writes: 0, get innerHTML() { return this.html; }, set innerHTML(v) { this.html = v; this.writes++; }, classList: { remove() {} } };
  const ctx = { state, ...time, document: { hidden: false }, els: { articleSummary: summary, articlesList: { classList: { add() {} } } },
    $: id => { if (id !== 'browseLiveStatus') return null; lookups++; return chipShown ? chip : null; },
    groupStateKey: () => `${state.providerId}::${state.selectedGroup}`, escapeHtml: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
    browseForegroundLoading: false, jumpDateRequest: null, backgroundRequest: null, backgroundArchiveControllers: new Set(),
    autoBrowseDemand: { paused: false, failures: 0, retryAt: 0 }, catalogueTimer: null,
    browseBatchFull: () => batchFull, hasNextBrowsePage: () => hasNext, activeDownloadTraffic: () => downloading,
    effectivePreviewProvider: () => ({ connections }) };
  vm.createContext(ctx);
  vm.runInContext(source('const BROWSE_SPEED_SAMPLES=', 'function updateArticlePaging('), ctx);
  const status = () => ctx.browseLiveStatusModel(ctx.browseLiveStatusInputs());
  const is = (expected, message) => { const s = status(); assert.deepStrictEqual([s.state, s.label], expected, message); return s; };

  is(['idle', 'Idle'], 'nothing pending with more headers to read');
  hasNext = false;
  is(['idle', 'Caught up'], 'every retained header loaded');
  hasNext = true;

  // Working, most specific first.
  ctx.browseForegroundLoading = true; is(['working', 'Loading headers'], 'a foreground page load'); ctx.browseForegroundLoading = false;
  state.continuousLoading = true; is(['working', 'Loading headers'], 'a continuous page load'); state.continuousLoading = false;
  ctx.jumpDateRequest = { key: 'p::alt.one' }; is(['working', 'Finding date'], 'a date jump'); ctx.jumpDateRequest = null;
  state.smartBinaryPending = true; is(['working', 'Scanning'], 'progressive multipart completion'); state.smartBinaryPending = false;
  ctx.backgroundArchiveControllers.add({}); is(['working', 'Scanning'], 'archive contents in the background'); ctx.backgroundArchiveControllers.clear();
  state.thumbActive = 6; state.thumbQueue = [1, 2, 3, 4];
  let s = is(['working', 'Loading thumbs (6 active)'], 'active thumbnails');
  assert.strictEqual(s.detail, '4 queued');
  assert.strictEqual(s.speedText, '6 thumbs');
  batchFull = true;
  is(['working', 'Loading thumbs (6 active)'], 'work under way beats a pause');
  state.thumbActive = 0; state.thumbQueue = [];

  // Paused, with the reason.
  is(['paused', 'Paused (50k window)'], 'the 50,000-post window is full'); batchFull = false;
  state.browseStopped = true; ctx.autoBrowseDemand.paused = true;
  is(['paused', 'Paused (stopped)'], 'stopped by the user, though Stop also pauses automatic loading');
  state.browseStopped = false;
  is(['paused', 'Paused'], 'automatic loading paused after a failed page');
  state.continuousMode = false;
  is(['idle', 'Idle'], 'manual paging is never shown as paused');
  state.continuousMode = true; ctx.autoBrowseDemand.paused = false;
  ctx.autoBrowseDemand.retryAt = time.Date.now() + 3200; ctx.catalogueTimer = 7;
  s = is(['paused', 'Paused (retrying)'], 'a retry is waiting, though its timer is set');
  assert.strictEqual(s.detail, 'in 4s');
  ctx.autoBrowseDemand.retryAt = 0;
  is(['working', 'Loading headers'], 'the next automatic page is due'); ctx.catalogueTimer = null;
  downloading = true; connections = 2;
  is(['paused', 'Paused (downloads)'], 'downloads hold a small connection budget');
  connections = 5;
  is(['idle', 'Idle'], 'enough connections keep loading going');
  downloading = false;

  // Header speed: the sum over recent responses, reset on another group.
  ctx.recordBrowseHeaderSpeed(1420, 1000);
  assert.strictEqual(status().speedText, `${n(1420)} hdr/s`);
  for (const [headers, ms] of [[0, 50], [300, 0], [NaN, 100], [undefined, undefined], [Infinity, 10]]) ctx.recordBrowseHeaderSpeed(headers, ms);
  assert.strictEqual(vm.runInContext('browseHeaderSpeed.samples.length', ctx), 1, 'empty or invalid responses are skipped');
  ctx.recordBrowseHeaderSpeed(580, 1000);
  assert.strictEqual(Math.round(ctx.browseHeaderRate()), 1000, 'total headers over total time');
  for (let i = 0; i < 8; i++) ctx.recordBrowseHeaderSpeed(100, 100);
  assert.strictEqual(vm.runInContext('browseHeaderSpeed.samples.length', ctx), 6, 'only the last six responses');
  time.run(31000);
  assert.strictEqual(status().speedText, '', 'an old speed is not shown when nothing is loading');
  ctx.browseForegroundLoading = true;
  assert.strictEqual(status().speedText, `${n(1000)} hdr/s`, 'while loading, the last response still counts');
  ctx.browseForegroundLoading = false;
  ctx.recordBrowseHeaderSpeed(300, 100);
  state.selectedGroup = 'alt.two';
  assert.strictEqual(ctx.browseHeaderRate(), 0, 'another group has no speed yet');
  ctx.recordBrowseHeaderSpeed(50, 1000);
  assert.deepStrictEqual([vm.runInContext('browseHeaderSpeed.samples.length', ctx), status().speedText], [1, '50 hdr/s'], 'the window starts again');

  // Memory, when Chromium shows it.
  s = status();
  assert.strictEqual(s.memoryText, '', 'no memory reading, no suffix');
  assert(!/memory|NaN|N\/A|undefined/i.test(s.tooltip), 'the tooltip leaves memory out');
  ctx.performance = {};
  assert.strictEqual(status().memoryText, '', 'another browser without performance.memory');
  ctx.performance = { memory: { usedJSHeapSize: 142 * 1048576 + 1000 } };
  s = status();
  assert.strictEqual(s.memoryText, '142 MB');
  assert.deepStrictEqual(s.tooltip.split('\n'), ['Idle — Nothing is loading. Load older reads the next headers.', 'Header speed: 50 headers/s',
    'Thumbnails: 0 active, 0 queued', `Loaded: ${n(1200)} posts`, 'Browser memory: 142 MB']);

  // The chip markup, then in-place updates that leave the rest of the summary alone.
  const html = ctx.browseLiveStatusHtml(Object.assign(s, { tooltip: 'a "b" <c>' }));
  assert(html.startsWith('<span class="browse-live-status is-idle" id="browseLiveStatus" title="a &#34;b&#34; &#60;c&#62;"><b>Idle</b><span>50 hdr/s • 142 MB</span>'));
  const summaryRender = source('function renderArticleSummary(', 'function clearPreviewUnavailableForGroup(');
  assert(summaryRender.includes('innerHTML=`${liveChip}${offlineBadge}${modeChip}'), 'the summary renders the chip first, beside the mode chips');
  assert(summaryRender.indexOf('ensureBrowseLiveTick()') > summaryRender.indexOf('innerHTML='));
  ctx.updateBrowseLiveStatus();
  assert.deepStrictEqual([chip.className, label.textContent, metrics.textContent], ['browse-live-status is-idle', 'Idle', '50 hdr/s • 142 MB']);
  for (const key in writes) writes[key] = 0;
  ctx.updateBrowseLiveStatus();
  assert.deepStrictEqual(writes, { className: 0, title: 0, label: 0, metrics: 0 }, 'nothing changed, nothing written');
  ctx.performance.memory.usedJSHeapSize += 1000;
  ctx.updateBrowseLiveStatus();
  assert.deepStrictEqual(writes, { className: 0, title: 0, label: 0, metrics: 0 }, 'memory is compared in whole megabytes');
  state.thumbActive = 2;
  ctx.updateBrowseLiveStatus();
  assert.deepStrictEqual(writes, { className: 1, title: 1, label: 1, metrics: 1 });
  assert.deepStrictEqual([chip.className, label.textContent, metrics.textContent], ['browse-live-status is-working', 'Loading thumbs (2 active)', '50 hdr/s • 2 thumbs • 142 MB']);

  // The real summary: the chip leads, and updates never rebuild the summary or drop its other chips.
  vm.runInContext(source('function renderArticleSummary(', 'function clearPreviewUnavailableForGroup('), ctx);
  Object.assign(ctx, { summarizeLoadedArticles: () => ({ images: 0, videos: 0, previewable: 0, unseen: 0, fresh: 0 }),
    daysBackFromLoaded: () => 0, isAllPostsMode: () => false, articleNumberSpan: () => 0, formatCount: n, renderSearchModeSummary() {} });
  Object.assign(state, { articlePaging: null, loadedPages: new Set(), browseSinceArticle: 9950, browseSinceCount: 50, browseAnchorArticle: 0 });
  for (const [mode, text] of [[{}, 'New since last visit (50 headers)'], [{ browseAnchorArticle: 4200 }, 'Resumed position']]) {
    Object.assign(state, mode, { thumbActive: 2 });
    ctx.renderArticleSummary();
    assert(summary.html.startsWith('<span class="browse-live-status is-working" id="browseLiveStatus"'), 'the chip leads the summary');
    assert(summary.html.indexOf(text) > summary.html.indexOf('id="browseLiveStatus"'), `${text} stays beside the chip`);
    summary.html += '<span class="header-cache-chip">⚡ memory</span>';
    const rendered = summary.html, rebuilt = summary.writes;
    state.thumbActive = 5;
    ctx.updateBrowseLiveStatus();
    assert.strictEqual(label.textContent, 'Loading thumbs (5 active)');
    assert.deepStrictEqual([summary.writes, summary.html], [rebuilt, rendered], `${text} and the cache chip survive an update`);
  }
  state.thumbActive = 2;

  // A thumbnail burst updates at most every 250 ms.
  ctx.document.hidden = true;
  time.run(2000);
  lookups = 0;
  for (let i = 0; i < 48; i++) { state.thumbActive = i % 7 + 1; ctx.scheduleBrowseLiveStatus(); }
  assert.strictEqual(lookups, 1, 'the first change shows at once');
  time.run(249);
  assert.strictEqual(lookups, 1);
  time.run(1);
  assert.strictEqual(lookups, 2, 'the rest of the burst lands together');
  assert.strictEqual(label.textContent, 'Loading thumbs (6 active)');
  state.thumbActive = 0;

  // The 1.5 s refresh runs only while a group's page shows.
  time.run(2000);
  assert.strictEqual(vm.runInContext('browseLiveTick', ctx), null, 'no refresh while the window is hidden');
  ctx.document.hidden = false;
  ctx.autoBrowseDemand.retryAt = time.Date.now() + 3200;
  ctx.updateBrowseLiveStatus();
  assert.strictEqual(metrics.textContent, 'in 4s • 50 hdr/s • 142 MB');
  ctx.performance.memory.usedJSHeapSize = 200 * 1048576;
  lookups = 0;
  time.run(1500);
  assert.deepStrictEqual([lookups, metrics.textContent], [1, 'in 2s • 50 hdr/s • 200 MB'], 'memory and the retry countdown stay fresh');
  time.run(3000);
  assert.deepStrictEqual([lookups, label.textContent], [3, 'Idle'], 'the retry ran out');
  ctx.autoBrowseDemand.retryAt = 0;
  state.searchMode = true;
  time.run(1500);
  assert.strictEqual(lookups, 3, 'search pages have their own live chip');
  assert.strictEqual(vm.runInContext('browseLiveTick', ctx), null);
  state.searchMode = false; chipShown = false;
  ctx.updateBrowseLiveStatus();
  time.run(3000);
  assert.strictEqual(vm.runInContext('browseLiveTick', ctx), null, 'without the chip the refresh stops');

  assert(source('function updateBrowseStop(', 'function stopBrowse(').includes('scheduleBrowseLiveStatus()'), 'thumbnails, Stop and background work update the chip');
  assert(source('function pauseAutomaticBrowse(', '// A browser tab slows down').includes('scheduleBrowseLiveStatus()'));
  assert(source('async function resumeCatalogue(', 'function scheduleProgressiveBinaryCompletion(').includes('scheduleBrowseLiveStatus()'));
  assert(source('async function loadArticles(', 'async function loadOlderArticles(').includes("if(!data.cache_source||data.cache_source==='provider')recordBrowseHeaderSpeed(data.raw_header_count,data.elapsed_ms)"), 'cached pages never set the speed');
  assert(js.includes('else{scheduleBackgroundDetails();scheduleCatalogue();updateBrowseLiveStatus()}'), 'a shown window refreshes the chip');
}

// F5: favorites are watched in the background, and a warmed favorite opens from the server's page cache.
async function favoritesWatch(){
  const calls=[], merged=[], timers=[];
  const state={providerId:'p',favorites:new Set(['alt.fav','alt.new']),selectedGroup:'alt.open',browseDirection:'newest',
    groupReadStates:{'p::alt.new':{acknowledged_high:9950}},groupSeenHigh:{'p::alt.fav':10000},trackedGroupStatus:{},
    browserTabs:[{provider_id:'p',group:'alt.new',view:{article_limit:200}}],settingsData:{article_limit:300}};
  const els={articleLimit:{value:'300'}};
  let reply={groups:[{name:'alt.fav',high:10000,warmed:true}],watching:true}, downloading=false;
  const ctx={state,els,document:{hidden:false},toast:()=>{},
    seenKey:(g,p=state.providerId)=>`${p}::${g}`,groupStateKey:(g,p=state.providerId)=>`${p}::${g}`,
    currentGroupPreferences:()=>({}),currentProviderRecentNames:()=>['alt.recent'],activeDownloadTraffic:()=>downloading,
    trackedStatusFor:g=>state.trackedGroupStatus[`p::${g}`]||null,
    mergeTrackedGroupStatus:groups=>{merged.push(groups);for(const g of groups)state.trackedGroupStatus[`p::${g.name}`]=g},
    setTimeout:(fn,ms)=>{timers.push([fn,ms]);return timers.length},clearTimeout:()=>{},
    api:async(route,body)=>{calls.push([route,JSON.parse(JSON.stringify(body))]);return reply}};
  vm.createContext(ctx);
  vm.runInContext(source('// Background watch: the server reads', 'function startTrackedGroupRefresh('),ctx);
  await ctx.refreshTrackedGroupStatus();
  assert.deepStrictEqual(calls[0],['/api/groups/watch-favorites',{provider_id:'p',
    favorites:[{name:'alt.fav',since_article:10000,limit:300,smart_binaries:true},{name:'alt.new',since_article:9950,limit:200,smart_binaries:true}],
    extra_groups:['alt.recent','alt.open'],active_group:'alt.open'}],'each favorite carries its watermark and page size');
  assert.strictEqual(state.groupReadStates['p::alt.fav'],undefined,'watching does not invent read state');
  assert.strictEqual(merged.length,1);
  assert.strictEqual(timers.length,1,'a started watch is looked at again soon');
  await timers[0][0]();
  assert.strictEqual(timers.length,1,'the follow-up does not chain');
  ctx.document.hidden=true;
  await ctx.refreshTrackedGroupStatus();
  assert.strictEqual(calls.at(-1)[0],'/api/groups/status','a hidden page only checks counts');
  ctx.document.hidden=false;
  state.favorites=new Set();
  reply={groups:[]};
  await ctx.refreshTrackedGroupStatus();
  assert.deepStrictEqual(calls.at(-1),['/api/groups/status',{provider_id:'p',groups:['alt.recent','alt.open']}],'no favorites checks counts as before');
  downloading=true;
  const before=calls.length;
  await ctx.refreshTrackedGroupStatus();
  assert.strictEqual(calls.length,before,'nothing is asked while downloading');

  const start=since=>({anchor:0,since,page:1,refresh:true});
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',start(10000)),false,'not warmed for this watermark');
  state.trackedGroupStatus['p::alt.fav']={name:'alt.fav',warmed:true,warmed_limit:300,warmed_since:10000};
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',start(10000)),true,'a warmed favorite opens from the cache');
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',start(9000)),false,'another watermark is another page');
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',{...start(10000),refresh:false,anchor:4200}),false,'a resumed tab keeps its own mode');
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',{...start(10000),page:3}),false);
  els.articleLimit.value='500';
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',start(10000)),false,'another page size is another page');
  els.articleLimit.value='300';state.browseDirection='oldest';
  assert.strictEqual(ctx.warmedFavoriteStart('alt.fav',start(10000)),false,'oldest-first pages are never warmed');
  assert.strictEqual(ctx.warmedFavoriteStart('alt.none',start(0)),false);
  const select=source('async function selectGroup(', '\nfunction mergeArticlePages(');
  const warmAt=select.indexOf('if(warmedFavoriteStart(group,start))start.refresh=false;');
  assert(warmAt>select.indexOf('cacheMatches')&&warmAt<select.indexOf('loadArticles({page:start.page,append:false,refresh:start.refresh})'),'only a fresh open of another group uses the warmed page');
  assert(select.indexOf('await loadArticles({page:1,append:false,refresh:true})')<warmAt,'clicking the open group still refreshes');
}

async function pollRecovery(){
  let now=0,timer,callback;
  const requests=[],state={groupSearchJob:{id:'running',status:'scanning'}};
  const els={entireGroupSearchStatus:{},startEntireGroupSearchBtn:{classList:{remove(){}}}};
  const ctx={state,els,Date:{now:()=>now},setInterval:fn=>{callback=fn;return ++timer},
    clearInterval(){},toast(){},renderEntireGroupSearchStatus(){},
    api:(route,body)=>new Promise((resolve,reject)=>requests.push({route,body,resolve,reject}))};
  timer=0;vm.createContext(ctx);
  vm.runInContext(source('async function startEntireGroupSearch()', 'async function cancelEntireGroupSearch()'),ctx);
  ctx.startEntireGroupSearchPolling();
  for(const delay of [1500,3000,6000,12000,15000,15000]){
    const before=requests.length,latest=requests.at(-1);
    latest.reject(Error('temporary outage'));await new Promise(setImmediate);
    assert.strictEqual(els.entireGroupSearchStatus.textContent,'Reconnecting…');
    assert.strictEqual(els.startEntireGroupSearchBtn.disabled,false);
    now+=delay-1;await callback();
    assert.strictEqual(requests.length,before,'retry respects its backoff');
    now++;void callback();
    assert.strictEqual(requests.length,before+1,'retry occurs when the delay expires');
  }
  const stale=requests.at(-1);
  await ctx.startEntireGroupSearch(); // The modal's Refresh status button.
  requests.at(-1).resolve({search:{id:'running',status:'completed'}});await new Promise(setImmediate);
  stale.resolve({search:{id:'running',status:'scanning'}});await new Promise(setImmediate);
  assert.strictEqual(state.groupSearchJob.status,'completed');
  assert.strictEqual(state.groupSearchPollTimer,null);
  assert(requests.every(r=>r.route==='/api/group-search/status'&&r.body.id==='running'),'refresh reuses the job ID');
}

async function jumpDate(){
  const priorZone=process.env.TZ;process.env.TZ='America/Denver';
  try{
  const pages=[], notices=[], calls=[];
  const state={selectedGroup:'alt.one',providerId:'p',galleryGeneration:1,loadedPages:new Set(),
    articlePaging:{page:1,page_count:5,high:1500,low:1}};
  const els=new Proxy({}, {get(target,key){
    return target[key]??={dataset:{},classList:{toggle(name,on){this[name]=on}},reportValidity:()=>true};
  }});
  els.articleLimit.value='300';
  let finish;
  els.browseModeSelect.options=[{},{},{}];state.groupVisitBaseline={};
  const ctx={els,state,$:id=>els[id],savedBrowsePosition:()=>0,seenKey:s=>s,browseForegroundLoading:false,groupStateKey:()=>state.selectedGroup,
    browsePayload:p=>({...p,browse_session:'visit'}),browseRequestOptions:()=>({signal:'signal'}),
    hasNextBrowsePage:()=>true,goToArticlePage:p=>pages.push(p),toast:m=>notices.push(m),scheduleBrowseLiveStatus:()=>{},
    api:(...args)=>{calls.push(args);return new Promise(resolve=>{finish=resolve})}};
  vm.createContext(ctx);
  vm.runInContext(source('function updateArticlePaging()', 'function goToArticlePage('),ctx);
  ctx.updateArticlePaging();
  els.articleJumpDateInput.value='2026-06-15';
  ctx.updateJumpDateControl();
  const pending=ctx.jumpToBrowseDate();
  assert(els.jumpDateBtn.disabled);
  const [route,payload,options]=calls[0];
  assert.strictEqual(route,'/api/group/jump-date');
  assert.deepStrictEqual({...payload},{group:'alt.one',provider_id:'p',limit:300,anchor:1500,
    direction:'newest',date:'2026-06-15',tz_offset_minutes:360,browse_session:'visit'});
  assert.strictEqual(options.signal,'signal');
  finish({page:4});
  await pending;
  assert.deepStrictEqual(pages,[4]);
  els.articleJumpDateInput.value='2026-11-01';
  const stale=ctx.jumpToBrowseDate();
  assert.strictEqual(calls.at(-1)[1].tz_offset_minutes,420,'use the offset after the fall transition that day');
  state.selectedGroup='alt.two';
  ctx.updateArticlePaging();
  assert.strictEqual(els.articleJumpDateInput.value,'');
  finish({page:2});
  await stale;
  assert.deepStrictEqual(pages,[4]);
  assert.strictEqual(notices.length,1);
  state.searchMode=true;
  ctx.updateArticlePaging();
  assert(els.articleJumpDateWrap.classList.hidden);
  }finally{if(priorZone===undefined)delete process.env.TZ;else process.env.TZ=priorZone}
}

jumpDate().then(pollRecovery).then(favoritesWatch).then(resumeSearch).then(streamNames).then(archiveAvailabilityAndNames).then(archiveWarming).then(thumbnailChannel).then(videoFrames).then(() => console.log('PASS: Newsgroups page behavior'), e => { console.error(e); process.exitCode = 1; });
