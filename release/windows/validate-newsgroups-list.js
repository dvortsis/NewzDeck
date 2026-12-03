// List view with 30,000 posts in a real browser: fast to draw, and nothing is lost when rows leave the page.
const { runBrowserFixture } = require('./validate-browse-stability.js');

async function listFixture() {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 60)); };
  const root = els.articlesList;
  const post = n => ({ article: n, message_id: `<list-${n}@test>`, group: 'alt.fixture', date: new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString(),
    subject: `Document ${n}.pdf`, from: 'Poster <p@example.test>', bytes: 100000 + n, complete: true, segment_count: 1, segment_total: 1,
    media: { kind: 'file', filename: `Document ${n}.pdf`, extension: 'pdf' }, segments: [{ message_id: `<list-${n}@test>`, bytes: 100000 }] });
  window.fetch = async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } });
  Object.assign(state, { providerId: 'fixture', selectedGroup: 'alt.fixture', articlePaging: { page: 1, has_older: false },
    nameResolutionAutoRemaining: 0, continuousMode: false, groupBinarySets: false });
  els.contentFilter.value = 'all';
  els.articleSort.value = 'newest';
  root.style.cssText = 'width:1200px;height:650px!important;flex:none';
  const count = 30000;
  state.articles = Array.from({ length: count }, (_, i) => post(count - i));
  const rows = () => [...root.querySelectorAll('.article-row')];
  const times = [];
  for (let i = 0; i < 5; i++) {
    const started = performance.now();
    renderArticles({ preserveScroll: false });
    root.offsetHeight;
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  await settle();
  check(rows().length && rows().length <= 800, `rows in the page: ${rows().length}`);
  check(rows()[0].dataset.index === '0', 'the list must start at the first post');

  const visible = () => { const box = root.getBoundingClientRect(); return rows().filter(r => { const b = r.getBoundingClientRect(); return b.bottom > box.top && b.top < box.bottom; }); };
  let highest = 0;
  for (const part of [0.1, 0.5, 0.9, 1, 0.3, 0]) {
    root.scrollTop = part * root.scrollHeight;
    await settle();
    highest = Math.max(highest, rows().length);
    check(visible().length >= 5, `blank list at ${part}`);
  }
  check(highest <= 1200, `too many rows while scrolling: ${highest}`);
  root.scrollTop = root.scrollHeight;
  await settle(); root.scrollTop = root.scrollHeight; await settle();
  check(visible().some(r => Number(r.dataset.index) === count - 1), 'the last post must be reachable');

  // A selected post keeps its mark after it leaves and returns.
  root.scrollTop = 0; await settle();
  const key = articleKey(state.articles[2]);
  state.selectedItems.set(key, state.articles[2]);
  updateSelectionDomInPlace();
  root.scrollTop = root.scrollHeight / 2; await settle();
  check(!root.querySelector('[data-index="2"]'), 'far rows must leave the page');
  root.scrollTop = 0; await settle();
  check(root.querySelector('.article-row[data-index="2"]').classList.contains('selected'), 'the selection mark was lost');

  // Redrawing keeps the reading place, and a jump reaches a post that is not drawn.
  root.scrollTop = root.scrollHeight / 2; await settle();
  const before = visible()[0], inside = r => r.getBoundingClientRect().top - root.getBoundingClientRect().top, place = inside(before), index = before.dataset.index;
  renderArticles({ preserveScroll: true });
  await settle();
  const after = root.querySelector(`.article-row[data-index="${index}"]`);
  check(after && Math.abs(inside(after) - place) < 3, `redrawing moved the list: ${after ? inside(after) - place : 'row missing'}`);
  scrollUnseenNode(25000);
  await new Promise(r => setTimeout(r, 1500));
  check(visible().some(r => r.dataset.index === '25000'), 'jump did not reach its post');

  // At 50,000 posts loading pauses. Continue starts the next batch and frees this one.
  state.articles = Array.from({ length: 50000 }, (_, i) => post(60000 - i));
  Object.assign(state, { continuousMode: true, articlePage: 167, loadedPages: new Set([1, 166, 167]), activeView: 'browse', browseStopped: false,
    articlePaging: { page: 167, has_next: true, next_page: 168, page_count: 400, direction: 'newest' } });
  const pages = [];
  window.fetch = async (url, options) => {
    if (String(url).includes('/api/articles')) pages.push(JSON.parse(options.body).page);
    const body = String(url).endsWith('/api/articles') ? { articles: [post(9000), post(8999)], group: { name: 'alt.fixture' },
      paging: { page: 168, has_next: false, page_count: 400, direction: 'newest' } } : {};
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  };
  renderArticles({ preserveScroll: false }); await settle();
  check(!automaticBrowseAllowed(), 'loading must pause at the limit');
  const text = document.getElementById('continuousSentinel').textContent;
  check(text.includes('50,000 posts from pages 1 to 167') && text.includes('Continue'), text);
  await loadOlderArticles({ automatic: true });
  check(!pages.length, 'background loading ignored the limit');
  document.getElementById('continueBatchBtn').click();
  for (let i = 0; i < 40 && state.articles.length !== 2; i++) await new Promise(r => setTimeout(r, 50));
  check(pages[0] === 168 && state.articles.length === 2, `Continue loaded ${pages} and kept ${state.articles.length}`);
  check(state.loadedPages.size === 1 && browseWindowStart === 168 && state.selectedItems.has(key), 'the new batch must start clean and keep the selection');
  check(!document.getElementById('continueBatchBtn'), 'Continue must go away');
  state.continuousMode = false;

  // Package rows, then leaving List view.
  state.groupBinarySets = true; state.binaryPackageFilter = 'all';
  state.articles = Array.from({ length: 300 }, (_, i) => post(300 - i));
  renderArticles({ preserveScroll: false }); await settle();
  check(rows().length > 0 || root.querySelector('.binary-set-row'), 'package view is empty');
  els.contentFilter.value = 'images'; renderArticles({ preserveScroll: false });
  check(listBlocks === null, 'the list must be released');
  return { redrawMs: Math.round(times[2]), mostRows: highest };
}

if (process.argv.includes('--browser')) {
  runBrowserFixture(process.env.NEWZDECK_BENCH_BROWSER, `(${listFixture})()`).then(result => {
    console.log(JSON.stringify(result));
    if (result.redrawMs > 400) throw Error(`Redrawing 30,000 posts took ${result.redrawMs} ms`);
    console.log('PASS: 30,000-post list');
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
