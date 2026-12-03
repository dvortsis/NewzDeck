'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { runBrowserFixture } = require('./validate-browse-stability.js');

async function designFixture() {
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
    return rgba(color).slice(0, 3).reduce((sum, value, i) => {
      const channel = value / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (channel <= 0.04045 ?
        channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    }, 0);
  }
  function contrast(first, second) {
    const a = luminance(first), b = luminance(second);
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
  state.groups = [{ name: 'alt.binaries.pictures.movie-posters', articles: 200, low: 1, high: 200 }];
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
  record.issues = [...problems];
  return record;
}

(async () => {
  const executable = process.env.NEWZDECK_BENCH_BROWSER;
  const output = process.env.NEWZDECK_DESIGN_SCREENSHOTS;
  const checks = [];
  for (const viewport of [[1920, 1080], [1366, 768], [768, 720], [390, 700], [320, 568]]) {
    const screenshots = output && [1366, 390].includes(viewport[0]) ? {
      directory: path.join(output, String(viewport[0])),
      labels: ['settings-black', 'settings-light', 'browse-night', 'discover-light', 'downloads-black', 'automation-light', 'diagnostics-night'],
    } : null;
    const accessibility = viewport[0] === 1366 ? {
      screen: 'settings-black',
      named: [['dialog', 'Settings'], ['radio', 'Black'], ['radio', 'Sea Glass'], ['button', 'Save settings']],
      radios: 30,
    } : undefined;
    checks.push(await runBrowserFixture(executable, `(${designFixture})()`, {
      viewport, screenshots, accessibility, blockedStorage: true,
    }));
  }
  for (const check of checks) console.log(JSON.stringify(check));
  assert(!checks.some(check => check.issues.length), 'Interface audit found contrast or layout issues');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
