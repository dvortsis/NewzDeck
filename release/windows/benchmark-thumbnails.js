// The Chrome side of benchmark-thumbnails.py: open the real page, scroll the gallery, count thumbnails.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { waitForPage, browserCommand } = require('./validate-browse-stability.js');
const [port, count] = process.argv.slice(2);
const chrome = process.env.NEWZDECK_BENCH_BROWSER || path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');

async function measure(count) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !state.providers?.length; i++) await wait(100);
  Object.assign(state, { groupRelatedMedia: false, groupBinarySets: false, nameResolutionAutoRemaining: 0 });
  els.contentFilter.value = 'images';
  await selectGroup('alt.bench');
  for (let i = 0; i < 200 && !state.articles.length; i++) await wait(100);
  const root = els.articlesList, started = performance.now(), slow = [];
  let most = 0;
  const clicks = [];
  // Open photos that are not loaded yet while the gallery is busy, as a person would.
  // Several clicks, because one click may land while every connection is still opening.
  (async () => {
    for (let n = 1; n <= 4; n++) {
      await wait(n === 1 ? 2500 : 2000);
      const a = state.articles[state.articles.length - n], t = performance.now();
      try { await fetchPrepared(a); clicks.push((performance.now() - t).toFixed(0)); } catch (e) { clicks.push('failed ' + e.message); }
    }
  })();
  while (state.imageThumbCache.size < count && performance.now() - started < 60000) {
    most = Math.max(most, state.thumbActive);
    // Scroll on once the visible photos are there, as a person would.
    if (![...root.querySelectorAll('.thumb-loader')].some(n => { const b = n.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; })) root.scrollTop += 500;
    const t = performance.now(); await fetch('/api/diagnostics/ping').catch(() => {}); slow.push(performance.now() - t);
    await wait(50);
  }
  const seconds = (performance.now() - started) / 1000;
  for (let i = 0; i < 300 && clicks.length < 4; i++) await wait(100);
  slow.sort((a, b) => a - b);
  return `${state.imageThumbCache.size} of ${state.articles.length} photos in ${seconds.toFixed(1)} s = ${(state.imageThumbCache.size / seconds).toFixed(1)}/s, wanted at once ${most} (limit ${state.thumbConcurrency}), small request middle ${slow[slow.length >> 1].toFixed(0)} ms, 95% ${slow[Math.floor(slow.length * .95)].toFixed(0)} ms, opening a photo while busy ${clicks.join(', ') || 'not finished'} ms, incomplete posts ${state.articles.filter(a => !a.complete).length}, queued ${state.thumbQueue.length}, in flight ${state.thumbActive}, scrolled ${root.scrollTop}/${root.scrollHeight}, spinners on screen ${[...root.querySelectorAll('.thumb-loader')].filter(n => { const b = n.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; }).length}, failed ${state.thumbFailureCache.size} ${JSON.stringify([...state.thumbFailureCache.values()].map(f => f.info || f).slice(0, 2))}`;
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
    const { result, exceptionDetails } = await browserCommand(socket, 'Runtime.evaluate', { expression: `(${measure})(${Number(count)})`, awaitPromise: true, returnByValue: true }, 90000);
    console.log(exceptionDetails ? JSON.stringify(exceptionDetails).slice(0, 500) : result.value);
    await browserCommand(socket, 'Browser.close').catch(() => {});
  } finally {
    await Promise.race([exited, sleep(5000)]);
    browser.kill();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
