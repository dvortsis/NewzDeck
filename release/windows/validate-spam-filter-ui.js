'use strict';

const { runBrowserFixture } = require('./validate-browse-stability.js');

async function spamFilterFixture() {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const equal = (actual, expected, message) =>
    check(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)}`);
  const article = (n, score = 0, subject = `Glacier ${n}`) => ({
    article: n, message_id: `<${n}@fixture.test>`, date: '2026-11-30T14:00:00Z',
    subject, bytes: 56000, from: 'Fixture Poster', complete: true,
    segment_count: 1, segment_total: 1, segments: [{ article: n, message_id: `<${n}@fixture.test>` }],
    ...(score ? { spam_score: score } : {}),
  });
  const image = (n, score = 0) => ({
    ...article(n, score, `Glacier ${n}.jpg`),
    media: { kind: 'image', filename: `Glacier ${n}.jpg`, extension: 'jpg' },
    cached_thumbnail_url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  });
  const first = [article(40), article(39, 3, 'Claim your free trial'), article(38, 2), article(37, 1)];
  const next = [article(36, 2), article(35)];
  const search = { id: 'fixture-search', status: 'completed', query: 'trial' };
  const requests = [];
  let preference = 0;
  window.fetch = async (route, options) => {
    const payload = options.body ? JSON.parse(options.body) : {};
    requests.push({ route, payload });
    let data = {};
    if (route === '/api/settings') data = { spam_filter_level: preference, content_filter: 'all' };
    if (route === '/api/settings/save') preference = payload.spam_filter_level;
    if (route === '/api/articles') data = {
      articles: payload.page === 1 ? first : next,
      paging: { page: payload.page, page_count: 2, has_older: false, low: 1, high: 40, start: payload.page === 1 ? 21 : 1, end: payload.page === 1 ? 40 : 20 },
    };
    if (route === '/api/group-search/results') data = {
      search, articles: [first[1], next[1]], paging: { mode: 'search', page: 1, result_count: 2, page_count: 1 },
    };
    return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
  };
  const projection = () => filteredArticles().map(({ a }) => a.article);
  const loaded = () => state.articles.map(a => a.article);
  const rendered = () => [...els.articlesList.querySelectorAll('.article-row, .media-card')]
    .map(node => state.articles[Number(node.dataset.index)].article);
  const level = value => {
    els.spamFilterLevel.value = String(value);
    els.spamFilterLevel.dispatchEvent(new Event('change'));
  };
  const reveal = els.showFilteredSpamBtn;
  const countIs = count => check(reveal.textContent.endsWith(`(${count})`), `Wrong count ${reveal.textContent}`);
  const dataRequestCount = () => requests.filter(({ route }) =>
    ['/api/articles', '/api/group-search/results', '/api/thumbnail/image', '/api/articles/resolve-names'].includes(route)).length;

  await loadUiSettings();
  state.providerId = 'fixture';
  state.selectedGroup = 'alt.fixture';
  state.continuousMode = false;
  state.groupBinarySets = false;
  state.nameResolutionAutoRemaining = 0;
  await loadArticles({ page: 1 });
  check(reveal.classList.contains('hidden'), 'Filter defaults to Off');
  equal(rendered(), [40, 39, 38, 37], 'Off renders every loaded result');
  const initialRequests = dataRequestCount();
  state.selectedItems.set(articleKey(state.articles[0]), state.articles[0]);
  level(3);
  countIs(1);
  equal(rendered(), [40, 38, 37], 'Low hides score-three results');
  level(2);
  countIs(2);
  equal(rendered(), [40, 37], 'Medium also hides score-two results');
  level(1);
  countIs(3);
  equal(rendered(), [40], 'High hides all flagged results');
  await spamFilterSave;
  equal(requests.filter(({ route }) => route === '/api/settings/save').map(({ payload }) => payload),
    [{ spam_filter_level: 3 }, { spam_filter_level: 2 }, { spam_filter_level: 1 }], 'Sensitivity patches save in input order');
  equal(dataRequestCount(), initialRequests, 'Sensitivity changes do not request article data');
  equal(loaded(), [40, 39, 38, 37], 'Filtering preserves the complete loaded payload');
  check(state.selectedItems.has(articleKey(state.articles[0])), 'Filtering preserves selected article identity');
  reveal.click();
  check(reveal.getAttribute('aria-pressed') === 'true', 'Reveal exposes its active state');
  equal(rendered(), [40, 39, 38, 37], 'Reveal restores filtered posts');
  state.articleSearchTerm = 'trial';
  renderArticles();
  equal(rendered(), [39], 'Local search can find a revealed result');
  reveal.click();
  equal(projection(), [], 'Local search respects hidden results');
  check(els.articlesList.textContent.includes('Show Filtered Results'), 'Empty state offers reversal');
  state.articleSearchTerm = '';
  renderArticles();
  equal(dataRequestCount(), initialRequests, 'Reveal and local search do not request article data');
  await loadArticles({ page: 2, append: true });
  equal(rendered(), [40, 35], 'Append applies the active filter');
  countIs(4);

  state.searchMode = true;
  state.groupSearchJob = search;
  await loadEntireGroupSearchResults(1);
  countIs(1);
  equal(rendered(), [35], 'Entire Newsgroup Search uses the same filter');
  const searchRequests = dataRequestCount();
  reveal.click();
  equal(rendered(), [39, 35], 'Search reveal restores the result');
  equal(dataRequestCount(), searchRequests, 'Search reveal reads the loaded result');
  level(0);
  equal(rendered(), [39, 35], 'Off reverses the filter in search results');
  check(reveal.classList.contains('hidden'), 'Off hides the reveal action');

  state.searchMode = false;
  state.continuousMode = true;
  els.contentFilter.value = 'images';
  state.groupRelatedMedia = true;
  state.articles = [image(33, 3)];
  state.articlePaging = { page: 1, page_count: 2, has_older: true, start: 21, end: 40 };
  state.loadedPages = new Set([1]);
  level(3);
  renderArticles();
  const beforeEmpty = dataRequestCount();
  resetAutomaticBrowse();
  scheduleCatalogue();
  check(document.getElementById('loadOlderInlineBtn'), 'Manual paging stays available');
  for (let i = 0; i < 50 && dataRequestCount() === beforeEmpty; i++) await new Promise(resolve => setTimeout(resolve, 25));
  equal(dataRequestCount(), beforeEmpty + 1, 'An empty filtered gallery still catalogues the next page');
  state.continuousMode = false;
  state.articlePaging.has_older = false;
  state.articles = [image(34), image(33, 3), image(32), image(31)];
  renderArticles();
  equal(viewerItems().map(a => a.article), [34, 32, 31], 'Related Media and viewer skip filtered images');
  reveal.click();
  equal(viewerItems().map(a => a.article), [34, 33, 32, 31], 'Related Media and viewer restore filtered images');
  await spamFilterSave;
  await loadUiSettings();
  check(els.spamFilterLevel.value === '3', 'Persisted sensitivity reloads from settings');
  return { checked: 'settings, browse, append, search, related media, viewer, reversal and request admission' };
}

runBrowserFixture(process.env.NEWZDECK_BENCH_BROWSER, `(${spamFilterFixture})()`)
  .then(result => console.log(JSON.stringify(result)))
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
