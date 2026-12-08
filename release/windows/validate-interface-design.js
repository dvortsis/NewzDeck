'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { browserCommand, runBrowserFixture } = require('./validate-browse-stability.js');

async function layoutFixture() {
  const check = (ok, message) => { if (!ok) throw Error(`${innerWidth}x${innerHeight}: ${message}`); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const metrics = {};
  // Only scroll containers a user can scroll. scrollIntoView() can also move
  // overflow:hidden ancestors, masking the very regression this checks for.
  function reachable(target, { scroll = true } = {}) {
    const el = typeof target === 'string' ? $(target) : target;
    const label = el.id || el.textContent.trim();
    check(el.getClientRects().length && !el.matches(':disabled'), label + ' hidden or disabled');
    const clip = /^(auto|scroll|clip|hidden|overlay)$/;
    let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
    const parents = [];
    for (let p = el.parentElement; p; p = p.parentElement) {
      const css = getComputedStyle(p);
      parents.push([p, css]);
      if (!scroll) continue;
      const r = el.getBoundingClientRect(), b = p.getBoundingClientRect();
      const y = b.top + p.clientTop, x = b.left + p.clientLeft;
      if (/^(auto|scroll|overlay)$/.test(css.overflowY) && (r.top < y || r.bottom > y + p.clientHeight))
        p.scrollTop += (r.top + r.bottom - p.clientHeight) / 2 - y;
      if (/^(auto|scroll|overlay)$/.test(css.overflowX) && (r.left < x || r.right > x + p.clientWidth))
        p.scrollLeft += (r.left + r.right - p.clientWidth) / 2 - x;
    }
    for (const [p, css] of parents) {
      const b = p.getBoundingClientRect();
      if (clip.test(css.overflowX)) {
        left = Math.max(left, b.left + p.clientLeft);
        right = Math.min(right, b.left + p.clientLeft + p.clientWidth);
      }
      if (clip.test(css.overflowY)) {
        top = Math.max(top, b.top + p.clientTop);
        bottom = Math.min(bottom, b.top + p.clientTop + p.clientHeight);
      }
    }
    const r = el.getBoundingClientRect();
    check(r.width && r.height && r.left >= left - 1 && r.right <= right + 1 &&
      r.top >= top - 1 && r.bottom <= bottom + 1, label + ' clipped');
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    check(el.contains(hit), label + ' covered by ' + (hit?.id || hit?.className));
    return r;
  }
  const pinned = id => reachable(id, { scroll: false });
  const provider = { id: 'layout', name: 'Layout test', host: 'example.invalid', connections: 5 };
  const calls = [];
  window.fetch = async (url, options = {}) => {
    const route = new URL(url, 'http://localhost').pathname;
    calls.push([route, JSON.parse(options.body || '{}')]);
    const data = route === '/api/providers/test' ? { latency_ms: 12, capabilities: ['OVER', 'LIST'] } :
      route === '/api/providers/save' ? { provider } : route === '/api/providers' ? { providers: [provider] } :
      route === '/api/update/status' ? { installed: !PORTABLE_EDITION, latest_version: '99.0.0',
        verified_download: true, release_notes: 'Changes in this release.\n'.repeat(20) } : {};
    return new Response(JSON.stringify(data));
  };
  const settle = async modal => {
    await frame();
    await Promise.all(modal.getAnimations({ subtree: true }).filter(a =>
      a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
  };
  if (PORTABLE_EDITION) {
    const about = $('aboutModal');
    about.querySelector('[data-installed-only]').classList.add('hidden');
    const instructions = about.querySelector('[data-portable-only]');
    instructions.classList.remove('hidden');
    await openAboutModal();
    await settle(about);
    reachable('openDataFolderBtn');
    reachable(instructions);
    pinned('aboutCloseBtn');
    return { portableAbout: true };
  }
  $('toastStack').replaceChildren();
  for (const entry of ['manageProvidersBtn', 'welcomeProviderBtn']) {
    if (entry === 'welcomeProviderBtn') showWelcomeStep('intro');
    $(entry).click();
    await settle($('providerModal'));
    reachable('providerHost');
    $('providerName').value = provider.name;
    $('providerHost').value = provider.host;
    pinned('testProviderBtn');
    pinned('saveProviderBtn');
    $('testProviderBtn').click();
    for (let i = 0; i < 60 && $('providerTestResult').textContent.startsWith('Testing'); i++) await frame();
    check($('providerTestResult').textContent.includes('12 ms'), 'Test handler response: ' + $('providerTestResult').textContent);
    pinned('providerTestResult');
    pinned('testProviderBtn');
    const after = pinned('saveProviderBtn').bottom;
    metrics.providerFooterClearance = $('providerModal').firstElementChild.getBoundingClientRect().bottom - after;

    check(metrics.providerFooterClearance > 0, 'Provider footer clearance');
    const previous = calls.length;
    $('saveProviderBtn').click();
    for (let i = 0; i < 60 && $('saveProviderBtn').disabled; i++) await frame();
    check(calls.slice(previous).some(([url, body]) => url === '/api/providers/save' && body.host === provider.host),
      'Save submitted provider form from ' + entry);
    closeProviderModal();
    closeWelcome();
    $('toastStack').replaceChildren();
  }

  openAutomationAdd();
  $('automationMetadataResults').innerHTML = '<div class="metadata-result"><div class="metadata-thumb"></div>Example title</div>'.repeat(25);
  await settle($('automationAddModal'));
  for (const id of ['automationManualTitle', 'automationManualYear', 'automationManualAddBtn']) reachable(id);
  closeAutomationAdd();

  $('groupSearchModal').classList.remove('hidden');
  for (const id of ['entireGroupSearchProgress', 'resumeEntireGroupSearchBtn']) $(id).classList.remove('hidden');
  $('entireGroupSearchStats').textContent = 'Paused after searching 240,000 headers.';
  await settle($('groupSearchModal'));
  reachable('entireGroupSearchStats');
  pinned('resumeEntireGroupSearchBtn');
  closeEntireGroupSearch();

  await openAboutModal();
  await settle($('aboutModal'));
  const files = new DataTransfer();
  files.items.add(new File(['fixture'], 'setup.exe'));
  $('updatePackageInput').files = files.files;
  $('updatePackageInput').dispatchEvent(new Event('change'));
  check($('onlineReleaseNotes').getClientRects().length, 'Release notes visible');
  for (const id of ['checkUpdatesBtn', 'installOnlineUpdateBtn', 'installUpdateBtn']) reachable(id);
  closeAboutModal();

  if (innerWidth === 910) {
    $('settingsModal').classList.remove('hidden');
    $('settingsMore').open = true;
    await settle($('settingsModal'));
    reachable(document.querySelector('[data-settings-tab="advanced"]'));
    closeSettingsModal();
  }
  state.automation.indexers = [{ id: 'fixture-indexer', name: 'Layout indexer' }];
  openIndexerModal('fixture-indexer');
  $('indexerTestResult').classList.remove('hidden');
  $('indexerTestResult').textContent = 'Connection test response. '.repeat(40);
  await settle($('indexerModal'));
  pinned('indexerDelete');
  pinned('indexerTest');
  pinned('indexerSave');
  $('indexerModalClose').click();

  if (innerWidth === 880) {
    const nzb = $('nzbImportModal');
    nzb.classList.remove('hidden');
    $('nzbArchiveReview').classList.remove('hidden');
    $('nzbArchiveReview').textContent = 'Already present in this collection. '.repeat(80);
    $('nzbReviewReplacement').classList.remove('hidden');
    await settle(nzb);
    reachable('nzbReviewReplacement');
    reachable('nzbSelectAllBtn');
    pinned('nzbImportCancelBtn');
    nzb.classList.add('hidden');

    for (const [dialog, button] of [['photoGroupDialog', 'photoGroupApply'], ['easynewsSearchDialog', 'easynewsCompareNzbBtn']]) {
      $(dialog).showModal();
      $('easynewsSearchStatus').textContent = 'Search status details. '.repeat(100);
      $('easynewsAlternateLink').classList.remove('hidden');
      $('easynewsResumeRow').classList.remove('hidden');
      await settle($(dialog));
      reachable(button);
      $(dialog).close();
    }
    const answer = askUser({ title: 'Confirm selection', message: 'A long confirmation paragraph.\n'.repeat(40) });
    const ask = document.querySelector('.ask-dialog');
    await settle(ask);
    check(document.activeElement === ask.querySelector('button'), 'Cancel receives initial focus');
    reachable(ask.querySelector('[type=submit]'));
    reachable(ask.querySelector('button'));
    ask.querySelector('button').click();
    check(await answer === false, 'Cancel dismissed the native dialog');
  }
  if (innerWidth === 1024) {
    setMainView('browse');
    state.selectedGroup = 'alt.layout';
    state.browserTabs = ['alt.layout', 'alt.second'].map(group => ({ id: group, group }));
    state.activeBrowserTabId = state.selectedGroup;
    state.continuousMode = false;
    state.groupRelatedMedia = true;
    state.viewMode = 'list';
    els.contentFilter.value = 'images';
    state.articles = Array.from({ length: 24 }, (_, i) => ({
      article: i + 1, message_id: '<layout-' + i + '@test>', subject: 'Photo ' + i,
      media: { kind: 'image', filename: i + '.jpg' }, complete: true, bytes: 123456
    }));
    renderBrowserTabs();
    renderArticles({ preserveScroll: false });
    for (const a of state.articles.slice(0, 2)) state.selectedItems.set(articleKey(a), a);
    updateSelectionBar();
    state.searchMode = true;
    state.groupSearchJob = { status: 'scanning', query: 'Photo', scanned_headers: 3000, total_headers: 10000, percent: 30 };
    state.articlePaging = { mode: 'search', page: 2, page_count: 4, result_count: 96, start: 25, end: 48, has_previous: true };
    updateArticlePaging();
    renderSearchModeSummary();
    await frame();
    for (const selector of ['.browser-tab', '.media-browser-toolbar', '#articlePagingBar', '#articleSummary',
      '#selectionBar', '.preview-pane[aria-hidden=false]', '#articlesList [data-index]'])
      check(document.querySelector(selector)?.getBoundingClientRect().height > 0, selector + ' visible');
    const list = $('articlesList').getBoundingClientRect();
    pinned('articlesList');
    metrics.articleListHeight = list.height;
    metrics.previewHeight = document.querySelector('.preview-pane').getBoundingClientRect().height;
    check(list.height >= 150, 'Article list height ' + list.height);
    state.searchMode = false;
    state.articlePaging.mode = 'browse';
    updateArticlePaging();
    pinned('browseModeSelect');
    metrics.browseArticleListHeight = pinned('articlesList').height;
    check(metrics.browseArticleListHeight >= 150, 'Article list height with browse position control');
  }
  return metrics;
}

async function designFixture(runLayout) {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const root = document.documentElement, settings = $('settingsModal'), picker = $('themePicker');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const colors = canvas.getContext('2d', { willReadFrequently: true });
  function rgba(value) {
    colors.clearRect(0, 0, 1, 1);
    colors.fillStyle = '#000';
    colors.fillStyle = value;
    colors.fillRect(0, 0, 1, 1);
    return [...colors.getImageData(0, 0, 1, 1).data];
  }
  function luminance(color) {
    return color.slice(0, 3).reduce((sum, value, i) => {
      const channel = value / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (channel <= 0.04045 ?
        channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    }, 0);
  }
  function composite(front, back) {
    const alpha = front[3] / 255;
    return front.slice(0, 3).map((c,i) => c * alpha + back[i] * (1-alpha)).concat(255);
  }
  function surface(element) {
    if (!element) return [255,255,255,255];
    const color = rgba(getComputedStyle(element).backgroundColor);
    return color[3] === 255 ? color : composite(color, surface(element.parentElement));
  }
  function contrast(first, second, backing = surface(root)) {
    const background = composite(rgba(second), backing);
    const a = luminance(composite(rgba(first), background)), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  function within(element, axis = 'both') {
    if (!element?.getClientRects().length) return false;
    const b = element.getBoundingClientRect();
    return b.left >= -1 && b.right <= innerWidth + 1 &&
      (axis === 'x' || (b.top >= -1 && b.bottom <= innerHeight + 1));
  }
  const automation = { library: [], profiles: [], indexers: [], settings: {}, health: {}, history: [], tasks: [] };
  const calls = [];
  window.fetch = async (url, request = {}) => {
    const route = new URL(url, 'http://localhost').pathname;
    const input = request.body ? JSON.parse(request.body) : {};
    calls.push([route, input]);
    const data = route === '/api/settings/save' ? { ...input, settings_revision: 'fixture:2' } :
      route === '/api/settings' ? { ui_theme: 'midnight', settings_revision: 'fixture:1' } :
      route === '/api/health' ? { ok: true, desktop_mode: true } :
      route.startsWith('/api/diagnostics') ? { ok: true, providers: [], events: [] } :
      route.startsWith('/api/automation') ? automation :
      route.startsWith('/api/downloads') ? { jobs: [], counts: {}, collections: [] } :
      route.startsWith('/api/discover') ? { items: [], sections: [], total_results: 0 } : {};
    return new Response(JSON.stringify(data));
  };
  state.automation = automation;
  state.providers = [{ id: 'design-fixture', name: 'Example News Provider', host: 'example.invalid', connections: 5 }];
  state.providerId = 'design-fixture';
  renderProviderSelect();
  state.groups = [{ name: 'alt.binaries.pictures.example', articles: 200, low: 1, high: 200 }];
  state.groupsTotal = 1;
  renderGroups();

  const options = [...picker.querySelectorAll('input[type="radio"]')];
  check(options.length === 30 && new Set(options.map(option => option.value)).size === 30, '30 unique themes');
  check([...picker.querySelectorAll('fieldset')].every(group => group.querySelectorAll('input').length === 15), '15 light and 15 dark');
  await loadUiSettings();
  await openSettingsModal();
  await frame();
  picker.open = true;
  $('theme-choice-black').click();
  check(root.dataset.theme === 'black' && savedTheme() === 'midnight', 'Selection previews immediately');
  check($('themeCurrentName').textContent === 'Black' && $('themeCurrentPalette').dataset.theme === 'black', 'Name and selected palette update');
  check(getComputedStyle(root).getPropertyValue('--nz-bg').trim().toLowerCase() === '#000000', 'Black is true black');
  const key = (element, name) => element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  $('theme-choice-black').focus();
  key($('theme-choice-black'), 'Escape');
  check(!picker.open && document.activeElement === $('themePickerTrigger') && !settings.classList.contains('hidden'), 'Escape closes the theme list first');
  closeSettingsModal();
  check(root.dataset.theme === 'midnight', 'Cancel restores the server-loaded theme with browser storage blocked');
  await openSettingsModal();
  picker.open = true;
  $('theme-choice-sea-glass').click();
  check(await saveSettingsModal(), 'Saving the theme succeeds');
  check(calls.some(([route, input]) => route === '/api/settings/save' && input.ui_theme === 'sea-glass') &&
    root.dataset.theme === 'sea-glass' && savedTheme() === 'sea-glass', 'Theme persists through the app settings API');

  if (innerWidth <= 760) {
    const trigger = $('openGroupsPane');
    check(within(trigger), 'Newsgroup navigation is reachable on narrow layouts');
    trigger.click();
    check(trigger.getAttribute('aria-expanded') === 'true' && within($('groupsPane')) &&
      document.activeElement === $('groupSearch'), 'Compact group drawer opens and focuses search');
    key($('groupSearch'), 'Escape');
    check(trigger.getAttribute('aria-expanded') === 'false' && document.activeElement === trigger,
      'Group drawer closes and restores focus');
  }
  const panels = ['browse', 'discover', 'downloads', 'automation', 'diagnostics'];
  const record = { dimensions: [innerWidth, innerHeight], themes: options.length, workspaceChecks: 0, issues: [], contrast: {} };
  const problems = new Set();
  for (const option of options) {
    applyTheme(option.value);
    const mode = THEMES.get(option.value).mode;
    check(getComputedStyle(root).colorScheme === mode, `${option.value} sets native control color scheme`);
    const current = getComputedStyle(root);
    const values = key => current.getPropertyValue(key).trim();
    const sample = [['--text','--bg',4.5],['--muted','--panel2',4.5],['--muted2','--panel2',4.5],
      ['--accent','--panel2',4.5],['--accent2','--panel2',4.5]];
    const actionColor = values('--nz-accent-contrast') || '#06131b';
    const minimum = Math.min(contrast(actionColor, values('--accent')), contrast(actionColor, values('--accent2')));
    const error = $('providerTestResult'), host = $('providerHost');
    openAppDialog($('providerModal'));
    editProvider(state.providers[0].id);
    error.className = 'test-result error';
    error.textContent = 'Connection failed';
    host.focus();
    const rendered = (element, label, property='color', threshold=4.5) => {
      const style = getComputedStyle(element);
      const ratio = contrast(style[property], style.backgroundColor, surface(element.parentElement));
      if (ratio < threshold) problems.add(option.value+' '+label+' '+ratio.toFixed(2));
    };
    rendered(error,'provider test error');
    rendered($('providerList').querySelector('.active b'),'selected provider');
    const ring = getComputedStyle(host);
    check(document.activeElement === host && ring.outlineStyle === 'solid' && parseFloat(ring.outlineWidth) >= 2,
      `Host focus indicator (${option.value}, ${innerWidth}x${innerHeight}, active=${document.activeElement.id}, outline=${ring.outline}, inert=${!!host.closest('[inert]')})`);
    rendered(host,'focus outline','outlineColor',3);
    closeProviderModal();
    openAppDialog($('mediaViewer'));
    rendered($('viewerTitle'),'viewer overlay title');
    rendered($('viewerCloseBtn'),'viewer overlay action');
    $('mediaViewer').classList.add('hidden');
    finishAppDialog($('mediaViewer'));
    const saveStyle = getComputedStyle($('settingsSaveBtn'));
    if (saveStyle.backgroundImage !== 'none' || contrast(saveStyle.color, saveStyle.backgroundColor) < 4.5)
      problems.add(`${option.value} rendered Save settings fill or contrast`);
    if (saveStyle.borderRadius !== '8px' || getComputedStyle(settings.querySelector('.modal-card')).borderRadius !== '16px')
      problems.add(`${option.value} inconsistent control or dialog corners`);
    const swatch = option.closest('label').querySelector('.theme-palette');
    check(swatch.children.length === 5 && [...swatch.children].map(item => rgba(getComputedStyle(item).backgroundColor))
      .every(value => value[3] === 255), `${option.value} shows five opaque swatches`);
    check(rgba(getComputedStyle(swatch.firstElementChild).backgroundColor).join() === rgba(values('--bg')).join(),
      `${option.value} starts with its background color`);
    check(rgba(document.querySelector('meta[name="theme-color"]').content).join() === rgba(values('--bg')).join(),
      `${option.value} aligns native tint with the background`);
    for (const [text, surface, criterion] of sample) {
      const ratio = contrast(values(text), values(surface));
      if (ratio < criterion) problems.add(`${option.value} ${text} on ${surface} ${ratio.toFixed(2)}`);
    }
    if (minimum < 4.5) problems.add(`${option.value} primary action text ${minimum.toFixed(2)}`);
    record.contrast[option.value] = Number(minimum.toFixed(2));
    for (const view of panels) {
      setMainView(view);
      const content = $(view + 'View');
      if (!within(content, 'x')) problems.add(`${view} exceeds the viewport`);
      if (!within($('settingsBtn'))) problems.add('Settings is outside the app header');
      if (root.scrollWidth > innerWidth) problems.add('The document scrolls horizontally');
      record.workspaceChecks++;
    }
  }
  clearTimeout(downloadPollTimer);
  await openSettingsModal();
  await frame();
  if (!within($('settingsSaveBtn'))) problems.add('Save Settings is outside the viewport');
  const settingsNavigation = innerWidth <= 760 ? $('settingsSectionSelect') : $('settingsNav');
  if (!within(settingsNavigation, 'x')) problems.add('Settings navigation is outside the viewport');
  check($('settingsSectionSelect').options.length === 10, 'The compact selector contains all settings categories');
  for (const nav of settings.querySelectorAll('[data-settings-tab]')) {
    // Switch without fetching or mutating native service state.
    if (innerWidth <= 760) {
      settingsNavigation.value = nav.dataset.settingsTab;
      settingsNavigation.dispatchEvent(new Event('change'));
    } else {
      switchSettingsTab(nav.dataset.settingsTab);
    }
    const section = settings.querySelector(`[data-settings-section="${nav.dataset.settingsTab}"]`);
    if (!within(section, 'x')) problems.add(`Settings ${nav.dataset.settingsTab} exceeds the viewport`);
  }
  closeSettingsModal();
  window.reviewScreen = async label => {
    const selected = label.includes('black') ? 'black' : label.includes('light') ? 'sea-glass' : 'night';
    applyTheme(selected);
    if (label.startsWith('settings')) {
      setMainView('browse');
      settings.classList.remove('hidden');
      switchSettingsTab('general');
      $('settingsMore').open = false;
      setThemeDraft(selected);
      picker.open = true;
      $('themePickerTrigger').focus();
    } else {
      settings.classList.add('hidden');
      setMainView(label.split('-')[0]);
    }
    $('toastStack').replaceChildren();
    await frame();
    await new Promise(resolve => setTimeout(resolve, 260));
  };
  if (innerWidth >= 760) record.layout = await runLayout();
  record.issues = [...problems];
  return record;
}

// Drive native keyboard activation and pointer hit-testing through Chromium.
async function checkInteractions(socket) {
  const evaluate = async expression => {
    const {result,exceptionDetails} = await browserCommand(socket,'Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert(!exceptionDetails, JSON.stringify(exceptionDetails));
    return result.value;
  };
  const verify = async expression => {
    const matched = await evaluate(`(async () => {
      const deadline = performance.now() + 2000;
      while (!(${expression}) && performance.now() < deadline)
        await new Promise(requestAnimationFrame);
      return !!(${expression});
    })()`);
    assert(matched, expression);
  };
  const key = async (name,shift=false) => {
    const code={Enter:13,Escape:27,Tab:9,End:35}[name];
    for(const type of ['keyDown','keyUp'])
      await browserCommand(socket,'Input.dispatchKeyEvent',{type,key:name,code:name,windowsVirtualKeyCode:code,modifiers:shift?8:0,
        ...(name==='Enter' && type==='keyDown' ? {text:'\r'} : {})});
  };
  const click = async selector => {
    const point=await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    for(const type of ['mousePressed','mouseReleased'])
      await browserCommand(socket,'Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  };
  await evaluate("setMainView('browse');$('settingsBtn').focus()");
  for(const step of ['intro','folder','ready']){
    await evaluate(`showWelcomeStep('${step}')`);
    await verify("activeAppDialog()===$('welcomeModal') && !!$('settingsBtn').closest('[inert]')");
    if(step==='intro'){
      await evaluate(`const clip=document.createElement('div');
        clip.style.cssText='position:relative;height:2px;overflow:hidden';
        clip.innerHTML='<button style="position:absolute;top:50px">Clipped</button>';
        $('welcomeLaterBtn').before(clip);
        document.querySelector('#welcomeModal [data-close]').focus()`);
      await key('Tab');
      await verify("document.activeElement===$('welcomeLaterBtn')");
      await evaluate("clip.remove()");
    }
    await evaluate("appDialogControls(activeAppDialog()).at(-1).focus()");
    await key('Tab');
    await verify("document.activeElement===appDialogControls(activeAppDialog())[0]");
    await key('Tab',true);
    await verify("document.activeElement===appDialogControls(activeAppDialog()).at(-1)");
    await key('Escape');
    await verify("!activeAppDialog() && document.activeElement===$('settingsBtn')");
  }
  await evaluate(`const transient=document.createElement('button'); document.body.append(transient);
    transient.focus();openProviderModal();transient.remove();$('testProviderBtn').focus();
    void askUser({title:'Continue?'});`);
  await verify("document.activeElement===document.querySelector('.ask-dialog button')");
  await key('Escape');
  await verify("activeAppDialog()===$('providerModal') && document.activeElement===$('testProviderBtn')");
  await evaluate("$('providerHost').value='';$('testProviderBtn').click()");
  await verify("$('providerHost').getAttribute('aria-invalid')==='true' && $('providerHost').getAttribute('aria-describedby')==='providerTestResult' && !!$('providerTestResult').textContent");
  await key('Escape');
  await verify("document.activeElement===$('settingsBtn')");
  await evaluate(`openAppDialog($('discoverDetailModal'));
    renderDiscoverDetail({kind:'movie',title:'Movie',cast:[{tmdb_id:7,name:'Person'}]});
    document.querySelector('[data-discover-person]').focus()`);
  await verify("document.activeElement.matches('button[data-discover-person]')");
  await key('Enter');
  await verify("document.activeElement.id==='discoverPersonBack'");
  await key('Enter');
  await verify("document.activeElement.dataset.discoverPerson==='7'");
  await key('Escape');
  await evaluate(`(async()=>{state.selectedGroup='alt.test';state.groupSearchJob=null;openEntireGroupSearch();
    window.fetch=async()=>new Response(JSON.stringify({items:[{id:'kept',name:'Saved query'}]}));
    await loadSavedSearches();
    window.fetch=async()=>new Response('{}',{status:503});await loadSavedSearches();await loadResumableSearch()})()`);
  await verify("$('savedSearchSelect').options[1].value==='kept' && $('savedSearchRetry').checkVisibility()");
  await evaluate(`window.fetch=async()=>new Response(JSON.stringify({items:[{id:'new',name:'Updated'}]}));$('savedSearchRetry').click()`);
  await verify("$('savedSearchSelect').options[1].value==='new' && !$('savedSearchRetry').checkVisibility()");
  await verify("$('resumeLookupRetry').checkVisibility()");
  await evaluate(`window.fetch=async()=>new Response(JSON.stringify({search:{id:'resume-test',can_resume:true,status:'cancelled'}}));
    $('resumeLookupRetry').click()`);
  await verify("state.groupSearchJob?.id==='resume-test' && $('resumeEntireGroupSearchBtn').checkVisibility() && !$('resumeLookupRetry').checkVisibility()");
  await key('Escape');
  await evaluate(`window.fetch=async()=>new Response('{}');state.searchMode=false;
    state.browserTabs=Array.from({length:20},(_,i)=>({id:'t'+i,group:'alt.long.tab.name.'+i,provider_id:state.providerId}));
    state.activeBrowserTabId='t0';renderBrowserTabs();`);
  const last='.browser-tab:last-of-type .browser-tab-main';
  await verify("$('tabsNext').checkVisibility() && $('browserTabs').scrollLeft===0");
  await browserCommand(socket,'Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  for(let i=0;i<30 && !await evaluate("els.browserTabs.scrollLeft+els.browserTabs.clientWidth>=els.browserTabs.scrollWidth-1");i++)
    await click('#tabsNext');
  await click(last);
  await verify("state.activeBrowserTabId==='t19'");
  await evaluate("state.activeBrowserTabId='t0';renderBrowserTabs();els.browserTabs.querySelector('button').focus()");
  await key('End');
  await key('Enter');
  await verify("state.activeBrowserTabId==='t19'");
}

(async () => {
  const executable = process.env.NEWZDECK_BENCH_BROWSER;
  const output = process.env.NEWZDECK_DESIGN_SCREENSHOTS;
  const checks = [];
  for (const viewport of [[1920, 1080], [1366, 768], [1280, 720], [1280, 640], [1024, 600], [910, 512], [880, 457], [760, 600], [768, 720], [390, 700], [320, 568]]) {
    const screenshots = output && [1366, 390].includes(viewport[0]) ? {
      directory: path.join(output, String(viewport[0])),
      labels: ['settings-black', 'settings-light', 'browse-night', 'discover-light', 'downloads-black', 'automation-light', 'diagnostics-night'],
    } : null;
    const accessibility = [1366,1280,1024,910].includes(viewport[0]) ? {
      screen: 'settings-black',
      named: [['dialog', 'Settings'], ['radio', 'Black'], ['radio', 'Sea Glass'], ['button', 'Save settings']],
      radios: 30,
    } : undefined;
    checks.push(await runBrowserFixture(executable, `(${designFixture})(${layoutFixture})`, {
      viewport, screenshots, accessibility, blockedStorage: true,
      interaction: ['1280,720','1024,600','910,512'].includes(viewport.join()) ? checkInteractions : null,
    }));
    if (viewport[0] >= 910 && viewport[1] <= 768) {
      const portable = await runBrowserFixture(executable, `(${layoutFixture})()`, { viewport, portable: true });
      checks.at(-1).layout.portableAbout = portable.portableAbout;
    }
  }
  for (const check of checks) console.log(JSON.stringify(check));
  assert(!checks.some(check => check.issues.length), 'Interface audit found contrast or layout issues');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
