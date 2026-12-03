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

console.log('PASS: Newsgroups page behavior');
