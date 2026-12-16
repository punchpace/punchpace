/* The style guide (#291): writes design.html from design/tokens.json (npm run tokens), so anyone can see the design system
   on the live site (punchpace.app/design.html): every theme token with what it's for, its values in both modes and
   its contrast, and the app's real components, styled by tokens.css and styles.css. test/tokens.test.js fails when the
   page is out of date, and checks every token is on it once. The page's own script, design.js, runs the mode switch
   and paints each sample from its data-* attribute (the security policy blocks style="…"). */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MODES, contrastOn, themeVars, tokens } from './tokens.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const get = (t, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), t);

// the colours by role; any colour token not named here lands in Other, so a new token still shows up
const COLOUR_GROUPS = [
  ['Surfaces', ['bg', 'surface', 'surface-raised', 'tint-1', 'tint-2', 'tint-3', 'selection', 'shadow', 'scrim']],
  ['Lines', ['border', 'border-control', 'focus']],
  ['Text', ['text', 'text-muted', 'accent-text', 'danger-text', 'on-accent']],
  ['Accent', ['accent', 'accent-hover', 'accent-soft', 'accent-line']],
  ['States', ['success', 'warning', 'notice', 'danger', 'danger-surface', 'danger-border']],
  ['Logo', ['logo-word', 'logo-mark']],
];

// the five vertical gaps and what each means (design/README.md, Spacing)
const GAPS = [
  ['1', 'Parts of one thing: an icon and its text, a field and the hint under it'],
  ['2', 'A label and its field, a heading and what it heads, items in a list'],
  ['3', 'Fields and controls in one group, rows of a form'],
  ['5', 'Groups within a card or a section'],
  ['6', 'Cards and sections on a screen'],
];

const GROUNDS = ['--bg', '--surface', '--surface-raised'];
// tokens used as text, and marks that need 3:1, are measured on the page, cards and raised cards (the lowest is
// shown); fills are measured with --on-accent on them, as the rules in design/README.md say
const TEXT = ['--text', '--text-muted', '--accent-text', '--success', '--warning', '--danger-text', '--notice'];
const MARKS = ['--focus', '--border-control'];
const isFill = (n) => /^--(routine-|step-)/.test(n) || n === '--accent';

const ratio = (x) => `${(Math.floor(x * 10) / 10).toFixed(1)}:1`;

function page(t = tokens()) {
  const vars = Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(themeVars(t, m).map(([n, v]) => [n, v]))]));
  const paths = Object.fromEntries(themeVars(t).map(([n, , p]) => [n, p]));
  const tok = (n) => get(t, `theme.${paths[n]}`);
  const desc = (n) => tok(n).$description || '';
  const both = (f) => MODES.map((m) => `${f(m)} ${m}`).join(' · ');

  const contrast = (n) => {
    const on = (m, fg, bg) => contrastOn(vars[m][fg], vars[m][bg], vars[m]['--bg']);
    const low = (m) => Math.min(...GROUNDS.map((g) => on(m, n, g)));
    if (TEXT.includes(n)) return `As text: ${both((m) => ratio(low(m)))} (needs 4.5:1)`;
    if (MARKS.includes(n)) return `Against the page and cards: ${both((m) => ratio(low(m)))} (needs 3:1)`;
    if (isFill(n)) return `Text on it: ${both((m) => ratio(on(m, '--on-accent', n)))} (needs 4.5:1)`;
    return '';
  };

  const colour = (n) => {
    const values = MODES.map((m) => vars[m][n]);
    const lines = [
      values[0] === values[1] ? `${values[0]} in both modes` : both((m) => vars[m][n]),
      desc(n),
      contrast(n),
    ].filter(Boolean);
    return `          <li class="sgrow" data-token="${n}">
            <span class="sgsw" data-bg="${n}"></span>
            <span class="sgtx"><code>${n}</code>${lines.map((l) => `<span class="muted">${esc(l)}</span>`).join('')}</span>
          </li>`;
  };
  const group = (title, about, items) => `      <div class="sgg">
        <h3 class="sech">${esc(title)}</h3>${about ? `\n        <p class="muted">${esc(about)}</p>` : ''}
        <ul class="sgl">
${items.join('\n')}
        </ul>
      </div>`;
  const section = (id, title, groups) => `    <section class="sgsec" aria-labelledby="${id}">
      <h2 id="${id}">${esc(title)}</h2>
      <div class="sggs">
${groups.join('\n')}
      </div>
    </section>`;
  // a row for a token that isn't a colour: a sample (or nothing), its name, value and what it's for
  const row = (n, sample = '') => `          <li class="sgrow" data-token="${n}">
${sample ? `            ${sample}\n` : ''}            <span class="sgtx"><code>${n}</code><span class="muted">${esc(
    [vars.dark[n], desc(n)].filter(Boolean).join(' · '),
  )}</span></span>
          </li>`;

  const names = Object.keys(vars.dark);
  const of = (prefix) => names.filter((n) => n.startsWith(prefix));
  const colours = names.filter((n) => paths[n].startsWith('color.'));
  const named = new Set(COLOUR_GROUPS.flatMap(([, ns]) => ns.map((x) => `--${x}`)));
  const nested = ['heat', 'step', 'routine', 'tone'];
  const other = colours.filter((n) => !named.has(n) && !nested.some((g) => n.startsWith(`--${g}-`)));

  const colourGroups = [
    ...COLOUR_GROUPS.map(([title, ns]) =>
      group(
        title,
        '',
        ns.filter((x) => `--${x}` in vars.dark).map((x) => colour(`--${x}`)),
      ),
    ),
    ...nested.map((g) => {
      const o = t.theme.color[g];
      const title = { heat: 'History heatmap', step: 'Steps', routine: 'Routine colours', tone: 'Boxing tones' }[g];
      return group(title, o.$description, of(`--${g}-`).map(colour));
    }),
    ...(other.length ? [group('Other', '', other.map(colour))] : []),
  ];

  const sample = 'Right knee: lift forward, swing out, down';
  const typeGroups = [
    group(
      'Fonts',
      '',
      of('--font-').map((n) => row(n, `<span class="sgfont" data-font="${n}" aria-hidden="true">Aa</span>`)),
    ),
    group(
      'Sizes',
      t.theme.fontSize.$description,
      of('--fs-').map(
        (n) => `          <li class="sgtype" data-token="${n}">
            <span class="muted"><code>${n}</code> · ${vars.dark[n]}</span>
            <span data-fs="${n}">${sample}</span>
          </li>`,
      ),
    ),
  ];

  const spaceGroups = [
    group(
      'Vertical gaps',
      'The closer two things belong together, the smaller the gap between them. 16px is not a vertical gap.',
      GAPS.map(
        ([k, meaning]) => `          <li class="sggap">
            <span class="sgbar" data-h="--space-${k}" aria-hidden="true"></span>
            <span class="sgtx"><code>--space-${k}</code><span class="muted">${vars.dark[`--space-${k}`]} · ${esc(meaning)}</span></span>
          </li>`,
      ),
    ),
    group(
      'Scale',
      t.theme.space.$description,
      of('--space-').map((n) => row(n, `<span class="sgbar sgw" data-w="${n}" aria-hidden="true"></span>`)),
    ),
  ];

  const shapeGroups = [
    group(
      'Radius',
      '',
      of('--radius-').map((n) => row(n, `<span class="sgbox" data-radius="${n}" aria-hidden="true"></span>`)),
    ),
    group(
      'Tap areas',
      t.theme.size.$description,
      of('--size-').map((n) => row(n, `<span class="sgbox" data-w="${n}" data-h="${n}" aria-hidden="true"></span>`)),
    ),
    group(
      'Button',
      t.theme.button.$description,
      of('--button-').map((n) => row(n)),
    ),
    group(
      'Motion',
      '',
      of('--duration-').map((n) => row(n)),
    ),
  ];

  const routineDots = Object.keys(t.theme.color.routine)
    .filter((k) => !k.startsWith('$'))
    .map((k) => `<span class="sgdot rc-${k}"><span class="dot" aria-hidden="true"></span>${k}</span>`)
    .join('');
  const component = (title, about, body) => `      <div class="sgg">
        <h3 class="sech">${esc(title)}</h3>
        <p class="muted">${esc(about)}</p>
        <div class="card">
          ${body}
        </div>
      </div>`;
  const componentGroups = [
    component(
      'Buttons',
      'One size for every kind. Quiet is the default; one Main per screen, for its main action. Each sample sits on a card, as in the app.',
      `<div class="sgrowbtn">
          <button type="button">Quiet</button>
          <button type="button" class="primary">Main</button>
          <button type="button" class="strong">Strong</button>
          <button type="button" class="ghost">Ghost</button>
          <button type="button" class="danger">Danger</button>
        </div>`,
    ),
    component(
      'A choice of two or three',
      'One track, the chosen one lifted out of it.',
      `<div class="seg" role="radiogroup" aria-label="Sample choice">
          <button type="button" role="radio" aria-checked="true" class="on">Reps</button
          ><button type="button" role="radio" aria-checked="false">Timed</button
          ><button type="button" role="radio" aria-checked="false">Boxing</button>
        </div>`,
    ),
    component(
      'Switch',
      'A real checkbox, drawn as a switch; the label around it takes the taps.',
      `<label class="chk"><input type="checkbox" checked /> Count down the last three seconds</label>`,
    ),
    component(
      'Section heading',
      'Small capitals after the brand slash, in the muted text colour.',
      `<p class="sech">Sound and voice</p>`,
    ),
    component(
      'Routine dots',
      'Which routine it is, never its state: always a filled dot in the routine’s colour.',
      `<div class="sgdots">${routineDots}</div>`,
    ),
  ];

  return `<!doctype html>
<!-- Generated from design/tokens.json by npm run tokens (design/guide.js): edit those, not this file. -->
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"
    />
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <link rel="icon" href="icon.svg" type="image/svg+xml" />
    <title>Design system · PunchPace</title>
    <link rel="stylesheet" href="tokens.css" />
    <link rel="stylesheet" href="styles.css" />
    <script type="module" src="design.js"></script>
  </head>
  <body>
    <main class="sg">
    <div class="sghead">
      <p class="links"><a href="./">← PunchPace</a></p>
      <h1>Design system</h1>
      <p class="muted">The colours, type, spacing and components PunchPace is built from, drawn with the app’s own styles.</p>
      <p class="links"><a href="https://github.com/punchpace/punchpace/blob/main/design/README.md">The rules for using them: design/README.md</a></p>
      <div id="sgMode" class="seg" role="radiogroup" aria-label="Mode">
        <button type="button" role="radio" data-mode="">Device</button
        ><button type="button" role="radio" data-mode="light">Light</button
        ><button type="button" role="radio" data-mode="dark">Dark</button>
      </div>
    </div>
${section('sgColour', 'Colour', colourGroups)}
${section('sgType', 'Type', typeGroups)}
${section('sgSpace', 'Spacing', spaceGroups)}
${section('sgShape', 'Shape, size and motion', shapeGroups)}
${section('sgParts', 'Components', componentGroups)}
    </main>
  </body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(new URL('../design.html', import.meta.url), page());

export { page };
