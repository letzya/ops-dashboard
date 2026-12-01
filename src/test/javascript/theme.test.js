/*
 * TODO-231: light/dark theme toggle in the header.
 */
const fs = require('fs');
const path = require('path');
const { loadApp, requireApp, readIndexHtml, APP_PATH } = require('./setup/loadApp');

const CSS_PATH = path.join(path.dirname(APP_PATH), 'style.css');
const KEY = 'ops-theme';

function html() {
  return document.documentElement;
}

function toggle(document) {
  return document.getElementById('theme-toggle');
}

function fakeStorage(values) {
  const store = Object.assign({}, values);
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
}

const throwingStorage = {
  getItem: () => { throw new Error('denied'); },
  setItem: () => { throw new Error('denied'); }
};

beforeEach(() => {
  localStorage.clear();
  html().removeAttribute('data-theme');
  delete window.matchMedia;
});

describe('theme helpers', () => {
  test('readStoredTheme returns a valid stored theme', () => {
    const { readStoredTheme, THEME_KEY } = requireApp();
    expect(THEME_KEY).toBe(KEY);
    expect(readStoredTheme(fakeStorage({ [KEY]: 'light' }))).toBe('light');
    expect(readStoredTheme(fakeStorage({ [KEY]: 'dark' }))).toBe('dark');
  });

  test('readStoredTheme returns null when missing, invalid, or storage throws', () => {
    const { readStoredTheme } = requireApp();
    expect(readStoredTheme(fakeStorage({}))).toBeNull();
    expect(readStoredTheme(fakeStorage({ [KEY]: 'blue' }))).toBeNull();
    expect(readStoredTheme(throwingStorage)).toBeNull();
    expect(readStoredTheme(null)).toBeNull();
  });

  test('initialTheme is the stored theme, else dark', () => {
    const { initialTheme, DEFAULT_THEME } = requireApp();
    expect(DEFAULT_THEME).toBe('dark');
    expect(initialTheme(fakeStorage({ [KEY]: 'light' }))).toBe('light');
    expect(initialTheme(fakeStorage({}))).toBe('dark');
    expect(initialTheme(throwingStorage)).toBe('dark');
  });
});

describe('AC-1: toggle button in the header', () => {
  test('#theme-toggle is a plain button inside the header', async () => {
    const { document } = await loadApp();
    const button = toggle(document);
    expect(button).not.toBeNull();
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(document.getElementById('app-header').contains(button)).toBe(true);
  });

  test('clicking switches themes and the label names the theme you will get', async () => {
    const { document } = await loadApp();
    const button = toggle(document);
    expect(html().getAttribute('data-theme')).toBe('dark');
    expect(button.textContent).toBe('Switch to light theme');

    button.click();
    expect(html().getAttribute('data-theme')).toBe('light');
    expect(button.textContent).toBe('Switch to dark theme');

    button.click();
    expect(html().getAttribute('data-theme')).toBe('dark');
    expect(button.textContent).toBe('Switch to light theme');
  });

  test('the static label in index.html names no theme; app.js sets it', () => {
    const source = readIndexHtml();
    const tag = source.match(/<button id="theme-toggle"[^>]*>([^<]*)<\/button>/);
    expect(tag).not.toBeNull();
    expect(tag[1]).not.toMatch(/light|dark/i);
  });

  test('toggling does not refetch the API', async () => {
    const { document, api } = await loadApp();
    const before = api.calls.length;
    toggle(document).click();
    toggle(document).click();
    expect(api.calls.length).toBe(before);
  });

  test('the toggle still works when the API is down', async () => {
    const { document } = await loadApp({ failing: ['/api/health'] });
    toggle(document).click();
    expect(html().getAttribute('data-theme')).toBe('light');
  });
});

describe('AC-3: the choice persists in localStorage', () => {
  test('a click stores the new theme', async () => {
    const { document } = await loadApp();
    toggle(document).click();
    expect(localStorage.getItem(KEY)).toBe('light');
    toggle(document).click();
    expect(localStorage.getItem(KEY)).toBe('dark');
  });

  test('a stored light theme is restored on load', async () => {
    localStorage.setItem(KEY, 'light');
    const { document } = await loadApp();
    expect(html().getAttribute('data-theme')).toBe('light');
    expect(toggle(document).textContent).toBe('Switch to dark theme');
  });

  test('a change saved in another tab is applied here', async () => {
    const { document } = await loadApp();
    localStorage.setItem(KEY, 'light');
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: 'light' }));
    expect(html().getAttribute('data-theme')).toBe('light');
    expect(toggle(document).textContent).toBe('Switch to dark theme');

    toggle(document).click();
    expect(html().getAttribute('data-theme')).toBe('dark');
  });

  test('storage cleared in another tab goes back to the dark default', async () => {
    localStorage.setItem(KEY, 'light');
    await loadApp();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(html().getAttribute('data-theme')).toBe('dark');
  });

  test('changes to other storage keys are ignored', async () => {
    await loadApp();
    toggle(document).click();
    window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: 'x' }));
    expect(html().getAttribute('data-theme')).toBe('light');
  });
});

describe('browser start-up: theme set while app.js loads in <head>', () => {
  // Evaluate app.js as a browser would: no CommonJS `module`, window as root.
  function runAsBrowserScript() {
    const source = fs.readFileSync(APP_PATH, 'utf8');
    new Function('window', 'module', source)(window, undefined);
  }

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    delete window.OpsDashboard;
  });

  test('sets data-theme before the body exists (stored theme)', () => {
    localStorage.setItem(KEY, 'light');
    runAsBrowserScript();
    expect(html().getAttribute('data-theme')).toBe('light');
    expect(window.OpsDashboard).toBeDefined();
  });

  test('sets the dark default before the body exists', () => {
    runAsBrowserScript();
    expect(html().getAttribute('data-theme')).toBe('dark');
  });
});

describe('AC-4: dark by default, OS setting ignored', () => {
  test('with nothing stored the page opens dark', async () => {
    await loadApp();
    expect(html().getAttribute('data-theme')).toBe('dark');
  });

  test('an OS preference for light is ignored', async () => {
    const matchMedia = jest.fn(() => ({ matches: true, media: '(prefers-color-scheme: light)' }));
    window.matchMedia = matchMedia;
    await loadApp();
    expect(html().getAttribute('data-theme')).toBe('dark');
    expect(matchMedia).not.toHaveBeenCalled();
  });

  test('an invalid stored value falls back to dark', async () => {
    localStorage.setItem(KEY, 'blue');
    await loadApp();
    expect(html().getAttribute('data-theme')).toBe('dark');
  });
});

describe('AC-2: theme through CSS variables, no colours in JavaScript', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const js = fs.readFileSync(APP_PATH, 'utf8');
  const COLOUR = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi;

  function rule(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp('(^|\\n)' + escaped + '\\s*\\{([^}]*)\\}'));
    return match ? match[2] : null;
  }

  test('style.css has a dark theme block', () => {
    expect(rule('[data-theme="dark"]')).not.toBeNull();
  });

  test.each([
    '.chart-svg .bar',
    '.chart-svg .bar.warn',
    '.chart-svg .bar-label',
    '.chart-svg .bar-value'
  ])('%s takes its fill from a CSS variable', (selector) => {
    const body = rule(selector);
    expect(body).not.toBeNull();
    expect(body).toMatch(/fill:\s*var\(--[\w-]+\)/);
  });

  test('colour literals in style.css live only in the theme variable blocks', () => {
    const withoutThemeBlocks = css
      .replace(/(^|\n):root\s*\{[^}]*\}/, '')
      .replace(/(^|\n)\[data-theme="dark"\]\s*\{[^}]*\}/, '');
    expect(withoutThemeBlocks.match(COLOUR)).toBeNull();
  });

  test('app.js contains no colour literals', () => {
    expect(js.match(COLOUR)).toBeNull();
  });
});
