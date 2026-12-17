# Boxing combos

A round of shadow boxing, bag or pad work, with combos called out during the round.

## Fields

| Field                                              | What it does                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------- |
| **Length**                                         | How long the round lasts.                                                   |
| **Combos**                                         | One combo per row, moves split by spaces or dashes: `1-2`, `1-2 slip slip`. |
| **Order**                                          | _Random_, _Each once, shuffled_, or _In order_.                             |
| **Seconds per count** (More settings)              | The time per move; empty uses the routine's.                                |
| **Extra time, at least / at most** (More settings) | A random extra after each call, so the rhythm isn't predictable.            |
| **Say each call** (More settings)                  | Say a combo more than once in a row.                                        |
| **Calls** (More settings)                          | _Voice_, _Voice, tones when too fast_, or _Tones only_.                     |

Each call gets _its moves × seconds per count_, plus the random extra.
**Hear one** plays a combo as it will sound.

## Moves

Numbers are the usual punch numbers: 1 jab, 2 cross, 3 lead hook, 4 rear hook, 5 lead uppercut, 6 rear uppercut.
Words work too: _jab_, _hook_, _slip_, _duck_, _roll_.
Known moves get a tone of their own, so with _Tones only_ you can learn to hear a combo without words.

## Tips

- Seconds per count sets the speed: about 0.5 for a steady round, 0.3 for fast straights.
- If the voice can't keep up, choose _Voice, tones when too fast_.
- Use a [Timed](timed.md) step set to _Round 1_ as a warm-up, and a short fast combo step set to _Last round_ as a finisher.

## Example

[Shadow boxing](examples/boxing.json): three 3-minute rounds, a warm-up in round 1 only and a fast finisher in the last round.
See [Try an example](README.md#try-an-example) to import it.
