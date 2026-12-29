---
paths:
  - 'index.html'
  - 'styles.css'
  - 'manifest.webmanifest'
  - 'ui/main.js'
  - 'ui/views.js'
  - 'ui/week.js'
  - 'ui/runner.js'
  - 'ui/transfer.js'
  - 'test/e2e/a11y.test.js'
---

# Screens: wide layouts and the run screen

Wider screens (#193) use em widths, so larger text keeps the phone layout.

- From 48em a side bar (`#side`, before `<main>`) replaces Home's header buttons and the views' Back (`.navback`).
  It holds Today, This week, History, Routines, Settings and New routine, each opening its view through `goTo` in `ui/main.js`, which first saves an open editor; `show()` marks the current one.
  Up to 64em it is a rail of icons.
- From 72em Home gets a second column (`#homeSide`, filled by `homeSide` in `ui/week.js`): this week and History's heatmap, each opening its view.
- The run screen on its side puts the timer beside the step from 48em wide (or under 32em high), and with room shows the next four steps as Coming up (`#coming`, from `stepUI` in `ui/runner.js`) instead of Up next.
- The run screen's timer is a bar (the default, the Focus design: the kind of step over a big number, then a bar with the workout so far, what's next and how long is left: `#kindL`, `#prog`) or the countdown circle.
  It's chosen in Settings → Timer, a device setting (`S.timer`, not synced), shown as `data-timer` on `#run`.
- A routine's notes open from the run screen (`#runNotesB`, `#runNotes`; #331): `notesUI` in `ui/runner.js` shows the button only in Get ready and while paused, and keeps its room otherwise (`.off`), so every layout's grid has a `notes` row.
  They open in the step's place, not over it (`#run.reading`, whose grid follows the other layouts in `styles.css`): upright in place of the timer and the step, on its side beside the timer.
- Export and Import (`#exp`, `#imp`, `ui/transfer.js`; #330) are screens opened from Settings → Data, with Settings' sections (`.xfer .sset`); the side bar marks Settings.
  Import opens once a file is picked, and nothing is saved before its Import button.
- The installed app isn't locked to portrait (`orientation: any` in `manifest.webmanifest`).

Before changing `ui/runner.js` or the run parts of `ui/sync.js`, read `docs/multi-device.md` (the model of a running workout across devices and windows) and update it with them.
