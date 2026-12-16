/* Design tokens: resolves design/tokens.json and writes tokens.css (npm run tokens). The app's CSS and JS use the theme
   tokens as CSS custom properties: colours by name (--text-muted, --routine-blue, --tone-jab), the scales with a prefix
   (--space-2, --fs-sm, --size-target, --radius-md, --duration-fast, --font-display). Primitives are not written: only the theme uses them.
   Colours come in two modes: a token's $value is the dark one, its $extensions.light the light one. tokens.css holds the dark
   mode on :root and the light mode for a phone set to light (unless the app is set to dark) or the app set to light
   (data-mode on <html>, ui/theme.js). */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PREFIX = {
  color: '',
  space: 'space',
  fontSize: 'fs',
  radius: 'radius',
  size: 'size',
  button: 'button',
  duration: 'duration',
  font: 'font',
};

const tokens = () => JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url), 'utf8'));
const get = (t, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), t);
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

const MODES = ['dark', 'light'];

// a token's value with references followed; colours with an alpha come back as rgba(). In the light mode a token with
// a light value ($extensions.light: its own $value and alpha) uses that instead.
function value(t, tok, mode = 'dark') {
  const light = mode === 'light' && tok.$extensions && tok.$extensions.light;
  if (light) tok = { $value: light.$value, $extensions: { alpha: light.alpha } };
  let v = tok.$value;
  const ref = typeof v === 'string' && v.match(/^\{(.+)\}$/);
  if (ref) {
    const to = get(t, ref[1]);
    if (!to || !('$value' in to)) throw new Error(`token reference ${v} not found`);
    v = value(t, to, mode);
  }
  const a = tok.$extensions && tok.$extensions.alpha;
  return a != null ? `rgba(${hexRgb(v).join(', ')}, ${a})` : v;
}

// every theme token: [css name, css value, path], in file order, for one mode
function themeVars(t = tokens(), mode = 'dark') {
  const out = [];
  const walk = (o, path, group) => {
    for (const [k, x] of Object.entries(o)) {
      if (k.startsWith('$')) continue;
      const p = [...path, k];
      if (x && typeof x === 'object' && '$value' in x) {
        const name = [PREFIX[group], ...p.slice(1)].filter(Boolean).join('-');
        const v = value(t, x, mode);
        out.push([
          `--${name}`,
          Array.isArray(v) ? v.map((f) => (/\s/.test(f) ? `'${f}'` : f)).join(', ') : v,
          p.join('.'),
        ]);
      } else if (x && typeof x === 'object') walk(x, p, group);
    }
  };
  for (const [group, o] of Object.entries(t.theme)) {
    if (!(group in PREFIX)) throw new Error(`no CSS prefix for token group ${group}`);
    walk(o, [group], group);
  }
  return out;
}

function css(t = tokens()) {
  const lines = (vars, pad) => vars.map(([n, v]) => `${pad}${n}: ${v};`).join('\n');
  const dark = themeVars(t, 'dark');
  // only what differs in the light mode: the colours
  const light = themeVars(t, 'light').filter(([, v], i) => v !== dark[i][1]);
  return `/* Generated from design/tokens.json by npm run tokens: edit that file, not this one. */
:root {
  color-scheme: dark;
${lines(dark, '  ')}
}
/* light: the phone is set to light and the app follows it, or the app is set to light (Settings → Mode) */
@media (prefers-color-scheme: light) {
  :root:not([data-mode='dark']) {
    color-scheme: light;
${lines(light, '    ')}
  }
}
:root[data-mode='light'] {
  color-scheme: light;
${lines(light, '  ')}
}
`;
}

/* WCAG contrast of a colour (hex or rgba, composited over what is under it) on a background, itself composited over
   base: the rules in design/README.md (checked in test/tokens.test.js) and the numbers on the style guide (design.html) */
const rgba = (c) => {
  const m = c.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
  return m ? [+m[1], +m[2], +m[3], +m[4]] : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1);
};
const over = (top, under) => {
  const [r, g, b, a] = rgba(top),
    u = rgba(under);
  return [r, g, b].map((x, i) => x * a + u[i] * (1 - a));
};
const hex = (rgb) => `#${rgb.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
const lum = (rgb) => {
  const [r, g, b] = rgb.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastOn = (fg, bg, base) => {
  const b = over(bg, base),
    f = over(fg, hex(b));
  const [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('../tokens.css', import.meta.url), css());

export { MODES, tokens, value, themeVars, css, rgba, over, hex, contrastOn };
