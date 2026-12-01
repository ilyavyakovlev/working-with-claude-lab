const fs = require('fs');
const path = require('path');
const { loadApp, requireApp, APP_PATH } = require('./setup/loadApp');

const CSS_PATH = path.join(path.dirname(APP_PATH), 'style.css');
const STORAGE_KEY = 'ops-dashboard-theme';

function theme(document) {
  return document.documentElement.getAttribute('data-theme');
}

function clickToggle(document) {
  document.getElementById('theme-toggle').dispatchEvent(new window.Event('click', { bubbles: true }));
}

/** The variable blocks for each theme in style.css: { light: {name: '#hex'}, dark: {...} }. */
function themeBlocks(css) {
  const blocks = {};
  const re = /:root(\[data-theme="dark"\])?\s*\{([^}]*)\}/g;
  let match;
  while ((match = re.exec(css)) !== null) {
    const vars = {};
    match[2].replace(/(--[\w-]+)\s*:\s*([^;]+);/g, (_, name, value) => {
      vars[name] = value.trim();
    });
    blocks[match[1] ? 'dark' : 'light'] = vars;
  }
  return blocks;
}

/** WCAG 2 contrast ratio between two #rrggbb colours. */
function contrast(a, b) {
  function luminance(hex) {
    const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
  delete window.matchMedia;
});

describe('AC-1 theme toggle', () => {
  test('the toggle button is in the header', async () => {
    const { document } = await loadApp();
    const button = document.getElementById('theme-toggle');
    expect(button).not.toBeNull();
    expect(document.getElementById('app-header').contains(button)).toBe(true);
  });

  test('clicking switches between dark and light, and the label names the theme you will get', async () => {
    const { document } = await loadApp();
    const button = document.getElementById('theme-toggle');
    expect(theme(document)).toBe('dark');
    expect(button.textContent).toMatch(/light/i);

    clickToggle(document);
    expect(theme(document)).toBe('light');
    expect(button.textContent).toMatch(/dark/i);

    clickToggle(document);
    expect(theme(document)).toBe('dark');
    expect(button.textContent).toMatch(/light/i);
  });

  test('the theme is applied even when the API is down', async () => {
    const { document } = await loadApp({ failing: ['/api/health'] });
    expect(theme(document)).toBe('dark');
  });
});

describe('AC-2 colours live in CSS variables only', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  const colourLiteral = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b|rgba?\(|hsla?\(/;

  test('app.js contains no colour values', () => {
    expect(fs.readFileSync(APP_PATH, 'utf8')).not.toMatch(colourLiteral);
  });

  test('style.css has no colour literals outside the two theme blocks', () => {
    const outside = css.replace(/:root(\[data-theme="dark"\])?\s*\{[^}]*\}/g, '');
    expect(outside).not.toMatch(colourLiteral);
  });

  test('the light and dark themes define the same variables', () => {
    const { light, dark } = themeBlocks(css);
    expect(Object.keys(light).length).toBeGreaterThan(0);
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });
});

describe('AC-3 the choice is persisted', () => {
  test('clicking stores the new theme', async () => {
    const { document } = await loadApp();
    clickToggle(document);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
    clickToggle(document);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  test('a stored light theme is restored on load', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'light');
    const { document } = await loadApp();
    expect(theme(document)).toBe('light');
    expect(document.getElementById('theme-toggle').textContent).toMatch(/dark/i);
  });

  test('a stored dark theme is restored on load', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'dark');
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
  });
});

describe('AC-4 default theme', () => {
  test('with nothing stored the page starts dark', async () => {
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    expect(document.getElementById('theme-toggle').textContent).toMatch(/light/i);
  });

  test('the OS setting is ignored', async () => {
    window.matchMedia = jest.fn(() => ({ matches: false, media: '(prefers-color-scheme: dark)' }));
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    expect(window.matchMedia).not.toHaveBeenCalled();
  });

  test('an invalid stored value falls back to dark', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'blue');
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
  });

  test('unreadable storage falls back to dark without an error', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
  });

  test('resolveTheme keeps light or dark and defaults everything else to dark', () => {
    const { resolveTheme } = requireApp();
    expect(resolveTheme(null)).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme('blue')).toBe('dark');
  });
});

describe('AC-5 charts are readable in both themes', () => {
  const blocks = themeBlocks(fs.readFileSync(CSS_PATH, 'utf8'));

  for (const name of ['light', 'dark']) {
    test(`${name}: chart text at least 4.5:1 and bars at least 3:1 against the panel`, () => {
      const vars = blocks[name];
      expect(vars).toBeDefined();
      const surface = vars['--surface'];
      expect(contrast(vars['--chart-label'], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--chart-value'], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars['--chart-bar'], surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(vars['--chart-bar-warn'], surface)).toBeGreaterThanOrEqual(3);
    });
  }
});
