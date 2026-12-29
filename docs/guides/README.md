# Guides

How routines work in PunchPace, which step to use when, and how to set them up so you can follow them without looking.

## How a routine works

A routine is a list of **steps**, played in order.
The steps together make one **round**; a routine can repeat them for as many rounds as you like.
Before the first step there's **Get ready**, and between rounds there can be a **rest**.

PunchPace turns the steps into what you hear: counts, cues, combos and beeps.
The editor's timeline shows them to scale, and its preview shows what each moment will look like; with its speaker on, you also hear it as a workout would sound on that device.

## Which step?

```mermaid
flowchart TD
  A{Do you count<br>repetitions?} -->|Yes| B{Same pace<br>every rep?}
  B -->|Yes| R1[Reps / counts<br>App counts]
  B -->|No| R2[Reps / counts<br>Tap to count]
  A -->|No| C{A list of different<br>moves, one after another?}
  C -->|Yes| S[Sequence]
  C -->|No| D{Punches called<br>out at random?}
  D -->|Yes| X[Boxing combos]
  D -->|No| E{A break?}
  E -->|Yes| Z[Timed, set to Rest]
  E -->|No| T[Timed]
```

| Step                       | Use it for                                  | It ends                              | You hear                           | Example                                   |
| -------------------------- | ------------------------------------------- | ------------------------------------ | ---------------------------------- | ----------------------------------------- |
| [Reps / counts](reps.md)   | Squats, push-ups: anything you repeat       | After the last rep, or your last tap | The count, or your own count words | [Strength basics](examples/reps.json)     |
| [Timed](timed.md)          | One thing for a set time: a plank, a walk   | When the time is up                  | Its cue, then the countdown        | [Desk break](examples/timed.json)         |
| [Sequence](sequence.md)    | A list of moves: a stretch, a mobility flow | After its last move                  | Each move by name                  | [Morning stretch](examples/sequence.json) |
| [Boxing combos](boxing.md) | Shadow boxing, bag or pad rounds            | When the time is up                  | Combos called out, or their tones  | [Shadow boxing](examples/boxing.json)     |
| [Rest](rest.md)            | A break with a name of its own: _Walk_      | When the time is up                  | The rest and what comes next       | [Run and walk](examples/rest.json)        |
| [Sets](sets.md)            | A few steps several times in a row          | After the last set                   | Which set it is, then its steps    | [Strength sets](examples/sets.json)       |

### Which kind of rest?

| You want                                 | Use                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| A short breather after one step          | That step's **Rest after** (under More settings)                       |
| A break that is part of the plan: _Walk_ | A Timed step set to [Rest](rest.md) (in every round, the last one too) |
| A break between sets of a few steps      | **Rest between sets**, in the [Sets](sets.md)                          |
| A break between rounds, none at the end  | **Rest between rounds**, on the timeline                               |
| To start the next part yourself          | Rest between rounds → **Wait for a tap** or **Tap before every step**  |
| A pause between the reps of one step     | **Breather between reps**, in a [Reps](reps.md) step                   |

## Settings for the whole routine

- **Rounds**, in the timeline's heading: how often the steps repeat.
- **Get ready** and **Rest between rounds**: tap them on the timeline to set their length.
- **Then** (with Rest between rounds): _Go on_, _Wait for a tap_ before each next round, or _Tap before every step_.
  A wait counts as 10 seconds in the routine's length, or as long as **About how long each wait** says.
- **Sets**: a few steps several times in a row inside a round, with a rest between them ([Sets](sets.md)).
- **Runs in** (a step's More settings): _Round 1_ for a warm-up, _Last round_ for a finisher, _Every round_ for the rest.
- **Seconds per count** (routine settings, _Logging and timing_): how long one count lasts in Reps and in combos. A step can set its own.
- **Days** and **Part of day** (routine settings, _When_): when the routine shows up on Home.
  It's a suggestion: you can start any routine any time.
- **Sound and voice**: _From Settings_, or the routine's own voice, language and speed.

## Try an example

Each guide has an example routine.
Shadow boxing, Desk break and Morning stretch are also templates in the app: **New routine** offers a blank routine or one of the templates.
To add any example to the app:

1. Open the example's file on GitHub and choose **Download raw file**.
2. In PunchPace: **Settings → Data → Import**, then pick the file.
3. You see what's in it. Choose **Import** to add the routine; your own routines stay as they are.

## Export and import

Under **Settings → Data**:

- **Export** saves a file with your routines, history and settings, or only the ones you pick.
  With only History picked you can choose CSV, which opens in a spreadsheet.
- **Import** shows what's in a file first and adds only what you pick.
  A routine you already have is skipped unless you choose _Replace_ (yours becomes the one in the file) or _Add a copy_.
  Your settings change only if you switch that on.

To share one routine, open it and choose **Export** at the end of its routine settings.

## More

- [Best practices](best-practices.md): what makes a routine easy to follow.
