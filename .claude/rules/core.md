---
paths:
  - 'core/**'
  - 'test/*.test.js'
  - 'schema/**'
  - 'types/**'
  - 'tsconfig.json'
---

# core/: modules and types

What each module holds:

- `routine.js`: the routine model and migrations (`MIGRATIONS`, `CV`), `newBlock`.
  Since v5 (issue 158) a `type:'set'` block holds steps (`blocks`, never another set) played `count` times with `rest` between; `allSteps`, `findB`, `listOf` and `setOf` reach steps inside sets, `group` and `ungroup` make and undo one.
  Rest blocks are gone: v5's migration (`restsBetween`) turns each into a step's Rest after, Get ready or rest between rounds where that plays the same, and else into a timed step with `kind:'rest'`; the total stays the same (`test/v4.js` is v4's total, for the tests).
  `PRESETS` are the 5 routines a new install got before #303: no longer added, but still how `canon` gives an old copy of one its preset id.
- `templates.js`: the routines to start from (#303): a new install has none, and a template adds a copy with its own id.
  Shadow boxing, Morning stretch and Desk break are also guide examples; `test/templates.test.js` keeps them the same, and a template never takes a preset's name.
- `schedule.js`: days, parts of the day, up next, the week view's days (`weekDays`) and streaks.
- `steps.js`: the step list, boxing moves (stable ids) and combo tones.
- `engine.js`: the timer engine.
- `voice.js`: voice timing.
- `merge.js`: sync merge and the items the account stores.
- `move.js`: moving data from the old addresses.
- `time.js`: durations and dates.
- `timeline.js`: the editor's timeline, a routine as the parts it runs, each with its block.
- `preview.js`: what the editor's preview shows, and the timeline's `layout`.
- `about.js`: what the editor's settings and notes card says.
- `transfer.js`: export and import (#330): what goes in a file, reading one (old, single-routine and hand-made ones too; what can't be read or is too big for the database is left out and counted), and the history as CSV.
  A routine is here already when its id matches, or else its name; an added one keeps its id from the file, so importing twice adds nothing.
  A copy always gets a name of its own: `merge` folds identical routines into one.
- `notes.js`: a routine's notes read as a small piece of Markdown (#136): headings, lists, bold, italics and `https://` or `http://` links; anything else stays as typed.
  It never makes HTML: `ui/notes.js` builds the elements with text only, so a tag or script in a note shows as text.
- `windows.js`: what another open window's storage change means, and which window of this device plays a running workout (`playsHere`, `restoreAs`, `isCopy`, `runWhere`; #79, `docs/multi-device.md`).
  Anything that clears this device's data writes `WIPE_KEY` so the other windows reload.
  A sync's answer is merged into what's stored now, read again first if another window wrote meanwhile (`staleData` in `ui/storage.js`, #260).
  The browser passes writes between windows with a delay, so a window can still save over a write on its way; when that write's storage event comes, its value is merged back in (`lostKeys`, `storedDoc`; `lostWrites` and `keepLost` in `ui/`; #309).
- `stats.js`: usage counts (#129): the events that can be counted, the queue, the write that adds them, and `npm run stats`'s table.
  Only event names and the day are ever sent; `database.rules.json` accepts exactly `EVENTS` (`test/stats.test.js` checks).
- `report.js`: problem reports from Settings → About: the text and the email and issue links; never routines or account details.
  `ui/errors.js` keeps the last errors in memory for it.

## Types

`npm run typecheck` checks `core/` with `tsconfig.json`; `ui/` isn't checked.
The files stay plain JS: types are JSDoc comments (`/** @param {Routine} r */`), and TypeScript only checks them, it never builds anything.
The data shapes are typedefs next to their code: `Routine`, `Block`, `Sound` in `core/routine.js` (keep them in step with `schema/routine.schema.json`), `Step` in `core/steps.js`, `Doc`, `Item`, `Workout` in `core/merge.js`.
It isn't strict (no null checks, parameters without a type are allowed), so it can tighten as types are added.
Only the ES library is loaded, plus `types/web.d.ts` for the few Web APIs that Node has too: using the DOM in `core/` fails the check.

## Tests

One test file per module (`test/<module>.test.js`).
Tests run in the `Europe/Amsterdam` time zone (`vitest.config.js`) because dates are local time.
`test/schema.test.js` checks that routines, and the demo routines in `docs/screenshots/demo.json`, are valid; `test/guides.test.js` does the same for the guides' examples (`docs/guides/examples/`).

## The routine format

A device on an older version leaves a routine with a higher `cv` exactly as it is (`isNewer`: `norm` and `canon` pass it through; it opens read-only and can't be started, archived or skipped; #155).
That's why a format change ships only once every device that syncs has the guard: while PunchPace has one user, once each of their devices has opened the app since the guard went live (28 Nov 2026); once others use it, after the guard has been live for at least a month.
Sync merges across devices (`core/merge.js`), so new fields need a sensible merge.
