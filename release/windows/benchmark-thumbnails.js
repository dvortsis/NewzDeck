// The Chrome side of benchmark-thumbnails.py: open the real page, scroll the gallery, count thumbnails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { waitForPage, browserCommand } = require('./validate-browse-stability.js');
const [port, count] = process.argv.slice(2);
const chrome = process.env.NEWZDECK_BENCH_BROWSER || path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');

async function measure(count, process_trace, clicking) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !state.providers?.length; i++) await wait(100);
  Object.assign(state, { groupRelatedMedia: false, groupBinarySets: false, nameResolutionAutoRemaining: 0 });
  els.contentFilter.value = 'images';
  await selectGroup('alt.bench');
  for (let i = 0; i < 200 && !state.articles.length; i++) await wait(100);
  const root = els.articlesList, slow = [];
  // Wait until all posts are listed. Posts added later go above the view, and the page
  // keeps the view on the same photos, so the test would never see them.
  for (let last = -1, i = 0; i < 300 && state.articles.length !== last; i++) { last = state.articles.length; await wait(1000); }
  const startedAt = root.scrollTop;
  root.scrollTop = 0;  // start at the top, even if the page jumped to new posts
  // ND_TRACE: note which code moves the view by a lot, other than this test.
  const jumps = [], seen = { top: 0 };
  if (process_trace) {
    const real = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(root, 'scrollTop', { configurable: true, get() { return real.get.call(this); }, set(value) {
      const before = real.get.call(this);
      real.set.call(this, value);
      const stack = new Error().stack.split(String.fromCharCode(10)).slice(2, 6).map(s => s.trim().replace(/https?:\/\/[^/]+\/[^:]*/, '')).join(' < ');
      if (Math.abs(real.get.call(this) - before) > 2000 && jumps.length < 4) jumps.push(`view was at ${seen.top}, ${state.articles.length} posts, put at ${real.get.call(this)} by ${stack}`);
    } });
  }
  const started = performance.now();
  let most = 0;
  const clicks = [], trace = [];
  // Open photos that are not loaded yet while the gallery is busy, as a person would.
  // Several clicks, because one click may land while every connection is still opening.
  (async () => {
    for (let n = 1; n <= 4 && clicking; n++) {
      await wait(n === 1 ? 2500 : 2000);
      const a = state.articles[state.articles.length - n], t = performance.now();
      try { await fetchPrepared(a); clicks.push((performance.now() - t).toFixed(0)); } catch (e) { clicks.push('failed ' + e.message); }
    }
  })();
  while (state.imageThumbCache.size < count && performance.now() - started < 60000) {
    most = Math.max(most, state.thumbActive);
    seen.top = root.scrollTop;
    // Scroll on once the visible photos are there, as a person would.
    const onScreen = selector => [...root.querySelectorAll(selector)].filter(n => { const b = n.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; }).length;
    if (!onScreen('.thumb-loader')) {
      // ND_TRACE: what was on screen each time the test scrolled on.
      if (process_trace && trace.length < 12) trace.push(`${root.scrollTop}: ${onScreen('.media-card, .gallery-card, [data-article-key]')} tiles, ${onScreen('img.thumb-img')} photos`);
      root.scrollTop += 500;
    }
    const t = performance.now(); await fetch('/api/diagnostics/ping').catch(() => {}); slow.push(performance.now() - t);
    await wait(50);
  }
  const seconds = (performance.now() - started) / 1000;
  for (let i = 0; i < 300 && clicking && clicks.length < 4; i++) await wait(100);
  slow.sort((a, b) => a - b);
  return `${state.imageThumbCache.size} of ${state.articles.length} photos in ${seconds.toFixed(1)} s = ${(state.imageThumbCache.size / seconds).toFixed(1)}/s, wanted at once ${most} (limit ${state.thumbConcurrency}), small request middle ${slow[slow.length >> 1].toFixed(0)} ms, 95% ${slow[Math.floor(slow.length * .95)].toFixed(0)} ms, opening a photo while busy ${clicks.join(', ') || 'not finished'} ms${trace.length ? ', page opened at ' + startedAt + ', jumps: ' + jumps.join(' || ') + ', scrolled at: ' + trace.join(' | ') : ''}, incomplete posts ${state.articles.filter(a => !a.complete).length}, queued ${state.thumbQueue.length}, in flight ${state.thumbActive}, scrolled ${root.scrollTop}/${root.scrollHeight}, spinners on screen ${[...root.querySelectorAll('.thumb-loader')].filter(n => { const b = n.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; }).length}, failed ${state.thumbFailureCache.size} ${JSON.stringify([...state.thumbFailureCache.values()].map(f => f.info || f).slice(0, 2))}`;
}

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-thumbs-chrome-'));
  const browser = spawn(chrome, ['--headless', '--disable-gpu', '--disable-sync', '--disable-extensions', '--disable-background-networking', '--no-first-run',
    '--window-size=1600,1000', `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  const exited = once(browser, 'exit').catch(() => {});
  try {
    const socket = new WebSocket(await waitForPage(browser, profile));
    await once(socket, 'open');
    await browserCommand(socket, 'Page.enable');
    // ND_LOOK_AHEAD=off turns off loading photos past the built tiles, to compare.
    if (process.env.ND_LOOK_AHEAD === 'off') await browserCommand(socket, 'Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('newzdeckThumbLookAhead', 'off')" });
    await browserCommand(socket, 'Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await sleep(3000);
    const { result, exceptionDetails } = await browserCommand(socket, 'Runtime.evaluate', { expression: `(${measure})(${Number(count)}, ${process.env.ND_TRACE ? 'true' : 'false'}, ${process.env.ND_CLICKS === '0' ? 'false' : 'true'})`, awaitPromise: true, returnByValue: true }, 90000);
    console.log(exceptionDetails ? JSON.stringify(exceptionDetails).slice(0, 500) : result.value);
    await browserCommand(socket, 'Browser.close').catch(() => {});
  } finally {
    await Promise.race([exited, sleep(5000)]);
    browser.kill();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
