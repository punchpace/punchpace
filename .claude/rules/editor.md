---
paths:
  - 'ui/outline.js'
  - 'ui/editor.js'
  - 'ui/sheets.js'
  - 'ui/preview.js'
  - 'core/preview.js'
  - 'core/timeline.js'
  - 'core/about.js'
  - 'core/notes.js'
  - 'test/e2e/editor.test.js'
---

# The editor

The editor is `ui/outline.js` (#152; the only one since #191, the Focus layout since #151).

- A header: Back, the name with its steps and length, Test and Done.
  Edits autosave, so Back and Done both keep them.
- A preview (`ui/preview.js`; what it shows comes from `core/preview.js`): the step at the playhead as the run screen would show it, with play and a clock.
  It is silent unless its Sound switch is on (#242, remembered on the device in `S.pvSound`): then it plays the run screen's beeps and voice at the same moments (`cuesBetween` in `core/engine.js`, played by the shared `enterSound`, `secondSound`, `countSound` and `doneSound` in `ui/sound.js`), with the routine's own sound settings.
  Boxing calls come in order at the preview's moments (`previewCalls`), as the run screen draws them at random.
  Pausing, moving the playhead or closing the editor stops what is being said.
- The timeline from `core/timeline.js` as tiles, roughly to scale (or exactly, To scale).
  A short part is at least 4rem wide so its time shows and a tap finds it (#240: `layout` in `core/preview.js`); the preview still plays it at its real pace (`rate`).
  It has Get ready, the rounds (their own sheet, `rounds`; with two or more each round is marked above its tiles, `#e2Bands`) and chips to add a step in its heading.
  A tap on a tile moves the preview to its start and opens the part, and never closes it.
  Pressing and dragging on the ruler or the rounds above the tiles scrubs the preview (`tlScrub`, at least 24px tall for WCAG 2.5.8), as Shift and an arrow do from the keyboard.
  The playhead is a head on the ruler with the preview's time and a line through the tiles (`#e2Head`).
  It opens readable (#270: `layout`'s `zoom` 1): fitted to the width however long the routine, and scrolling sideways only when it has too many parts for each to keep its minimum.
  − Fit + under the tiles, at the end of the legend's line (`tlZoom`, one `.seg`: the heading only holds what changes the routine) draw it half or twice as wide, up to 8px a second (`canZoomIn`), keeping the playhead where it was on screen.
  Fit, and − all the way, show the whole routine (#284: `zoomFit`, below 1 when the readable size scrolls): parts get thinner than 4rem, never under 24px (`FLOOR`), so a phone with very many parts still scrolls a little.
  Each routine opens at the readable size, not at Fit; + from Fit goes back to it.
  The zoom box is hidden (`#e2Zoom`) when − and + would both do nothing: a routine that fits and is too short to zoom into.
  Before it, Readable / To scale (#288: `tlScale`, `#e2Scale`, remembered on the device in `S.tlScale`): to scale, `layout` gives no part a minimum, so every second is the same width, the whole routine fits the width at zoom 1 (`zoomFit` is 1) and + still zooms in.
  A part narrower than a tile's padding is a strip (`.tls.tiny`); the timeline's arrows and the step list still reach it.
  The switch is hidden when both would look the same (`scaleDiffers`); switching goes back to zoom 1.
- Routine settings, plain on the page (`#e2About`; its text from `core/about.js`) and the steps as rows in the routine's colour, only the steps numbered (new steps from `newBlock` in `core/routine.js`).
  Its notes are a group of their own under a Notes heading, hidden without notes; they are styled (`ui/notes.js`, #136) and cut at three lines; `notesFit` measures the cut from the rendered notes, and a link reached past the cut opens them.
- A test run stopped returns to the editor (`afterTest`).

It writes the routine through fields that `ui/editor.js` reads (`readHead`, autosave).
Their listeners in `ui/main.js` do nothing while no routine is open: Firefox fires input on them when it fills them back in on a reload (#305).
Routine settings (`#e2Set`, opened by Edit beside its summary) holds colour, days, part of day, sound, logging, seconds per count and notes.
Get ready, rounds, rest between rounds and Continue sit in a hidden holder (`#edFields`), set from the outline and its sheets.

A step opens in its own sheet (`#edSheet`; on a phone a full, plain screen since #336, its title and × staying in view; `ui/sheets.js`: one per kind of step, writing through `setB`, so the routine format doesn't change).
Its basics are in view, everything else under one More settings fold whose title, like the line under the name, names what's changed (`changes`).
Its title is the step's number, its name the first field; Delete shows Undo for a few seconds.
Combos, count words and a sequence's moves are plain text with the old syntax (Type, the default) or rows (List; the device remembers a switch to List per kind of list in `S.typeIn`).
A sequence's move that waits for a tap has an optional About how long field (#248): it writes `Move @6 @tap`; empty, the line counts as `TAP_EST`.
Reps counted by tapping have one too (#249, the block's `est`; empty, they count as long as guided: `repsLen`), and so does Continue in the Rounds and Rest between rounds sheets once it waits (the routine's `holdEst`; empty, each wait counts as `TAP_EST`).
A text box writes through `setB` without drawing the sheet again, so typing keeps its place.

From 48em wide (#156; the Focus board since #151) the editor fills the screen and the side bar makes way:

- the preview large on the left;
- on the right a panel with what you open (the same `#edSheet`, opened with `show()` instead of `showModal()`, or Routine settings), or else the settings summary and the steps as rows (`#e2Panel`, #245: a row opens its step in the panel and closing it brings focus back to the row; the row at the preview's playhead is marked, `markNow`);
- the timeline across the bottom, framed by lines rather than boxes.

The Position line in a step's panel (‹ Move earlier, › Move later) changes the order, and is the keyboard way.
Press and hold a step's row to move it (#162), its Rest after with it (one `.olitem`); a mouse drags it right away (its row shows the pointer, as a click opens it, and the grabbing hand while it moves).
The drag is `sortable` in `ui/drag.js`, shared with the Routines page; each place it would land is said in `#e2MoveSay`.
Held and let go without dragging, it stays lifted (`MOVING` in `ui/outline.js`, `.held`) with a bar under the steps (`.e2move`): ↑ ↓ and Done (or Esc).
A hint under the steps says how, for touch or a mouse.
A step's panel starts with its name, a timed step's then with its cue (Name, Cue, Length), and Duplicate and Delete sit at the bottom of every step's panel.

Sets (issue 158): the Sets chip in the timeline's heading puts the step list in pick mode (`PICK` in `ui/outline.js`: a checkbox per row, a bar with Cancel and Done); Done calls `group` in `core/routine.js`, which moves ticked steps that weren't next to each other under the first one, and opens the set's sheet (`setSheet` in `ui/sheets.js`: Sets, Rest between sets, Runs in, Rest after these sets, Position, Ungroup), with a one-time note when steps moved.
In the list a set is one `.olitem.olset`: its row (see folding below), then its steps, a Rest between sets row and a quiet Step in these sets row (`e2AddIn`) in `.olsetin`, its steps indented under its row beside a line that hangs from the fold button's chevron (`.olsetin::before`, as thick as the steps' bars and in their colour), 8px clear of the rows' hover fill.
A set folds down to its row (issue 324): its row is two buttons side by side, the fold button (`.olfold`, a chevron where a step has its number, `e2Fold`) and the row itself (the Sets sheet, the repeat icon where a step has its bar), and the line beside its steps hangs from the chevron.
Folded, the row lists its steps and the rest between sets, and the steps after it keep their numbers; this device remembers it (`S.fold`, set ids in `rf2_set`, not synced and not in the routine).
Playing through a folded set marks its row (`rowKey`) and leaves it folded; a tap on one of its tiles opens it (`openPart`).
A step in a set has no Runs in (it follows the set) and its last step no Rest after (the rest between sets comes there).
Each pass of a set is marked above its tiles (`#e2SetBands`), and the preview says _Set j/n_.
A Timed step's sheet has It is: Work / Rest (`kind`); a rest is an unnumbered rest row, as Rest blocks were before v5.

Routines have no icon on screen (#188); the `icon` field stays in the format and sync.

`test/e2e/editor.test.js` covers the editor: it passes tasks 1 to 7 of the editor test (#150; task 2, sets, on a phone and as task 7 on a computer, with 4px between every row of the list; a set folds and opens by tap and keyboard, is remembered, and a tile tap opens it) and matches the Focus board (name, settings and notes, numbered rows in the routine's colour, chips).
A step moves by press and hold and drag (a quick swipe doesn't lift it), by a mouse drag on a computer, and with ↑ ↓ and Done once held; reduce motion and 44px taps are checked.
The preview plays with sound only once Sound is on, and pausing or moving the playhead stops the voice.
Each kind of step's sheet and Routine settings save what they change; a routine the old editor saved opens with its rows and is stored as v5 (its Rest block a timed rest), playing the same; it works with only the keyboard.
On a computer and a phone turned sideways it checks the Focus board: a step (opened from the timeline, in the Name, Cue, Length order) and Routine settings in the panel beside the preview, the timeline across the bottom, and with nothing open the settings summary and the step rows in the panel, a row opening its step there.
