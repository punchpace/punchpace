/* Templates (issue 303): routines to start from. A new install starts with no routines; every New offers these after a blank routine, by group, and
   picking one adds a copy you own (a new id), so it never comes back or changes on its own.
   Shadow boxing, Morning stretch and Desk break are also the guides' examples (docs/guides/examples): test/templates.test.js
   keeps them the same. A template's name is never a preset's (core/routine.js PRESETS), or canon would give the copy the
   preset's id. */
import { CV } from './routine.js';

/**
 * @typedef {object} Template
 * @property {string} key stable name for tests and the action that adds it
 * @property {string} group the heading it is listed under on New routine
 * @property {string} desc one short line under its name
 * @property {any} r the routine, without id and cv
 */
/** @type {Template[]} */
const TEMPLATES = [
  {
    key: 'kettlebell',
    group: 'Workouts',
    desc: 'Swings, goblet squats, rows and halos',
    r: {
      name: 'Kettlebell basics',
      icon: 'flame',
      color: 'orange',
      rounds: 4,
      rest: 60,
      prep: 10,
      sec: 1,
      notes: 'Pick a weight you can still use with good form in the last round.',
      blocks: [
        {
          id: 'b-warmup',
          type: 'timed',
          name: 'Warm-up',
          work: 60,
          cue: 'Light swings and hip hinges, no rush',
          firstOnly: true,
        },
        { id: 'b-swings', type: 'reps', name: 'Swings', reps: 15, counts: 2, mode: 'guided', cues: 'Hinge, Snap' },
        {
          id: 'b-squats',
          type: 'reps',
          name: 'Goblet squats',
          reps: 10,
          counts: 2,
          tempo: 1.5,
          mode: 'guided',
          cues: 'Down, Up',
        },
        {
          id: 'b-row-l',
          type: 'reps',
          name: 'Rows, left arm',
          reps: 8,
          counts: 2,
          tempo: 1.5,
          mode: 'guided',
          cues: 'Pull, Lower',
        },
        {
          id: 'b-row-r',
          type: 'reps',
          name: 'Rows, right arm',
          reps: 8,
          counts: 2,
          tempo: 1.5,
          mode: 'guided',
          cues: 'Pull, Lower',
        },
        {
          id: 'b-halo',
          type: 'seq',
          name: 'Halo',
          work: 15,
          steps: 'Around your head, slowly\nNow the other way',
        },
      ],
    },
  },
  {
    key: 'dumbbell',
    group: 'Workouts',
    desc: 'Deadlifts, thrusters, rows and lunges',
    r: {
      name: 'Dumbbell full body',
      icon: 'dumbbell',
      color: 'red',
      rounds: 3,
      rest: 90,
      prep: 10,
      sec: 1,
      notes: 'Pick a weight you can still use with good form in the last round.',
      blocks: [
        {
          id: 'b-rdl',
          type: 'reps',
          name: 'Romanian deadlift',
          reps: 10,
          counts: 2,
          tempo: 1.5,
          mode: 'guided',
          cues: 'Hips back, Stand tall',
        },
        {
          id: 'b-thrusters',
          type: 'reps',
          name: 'Thrusters',
          reps: 8,
          counts: 2,
          mode: 'guided',
          cues: 'Squat, Press',
        },
        {
          id: 'b-renegade',
          type: 'reps',
          name: 'Renegade rows',
          reps: 6,
          counts: 2,
          tempo: 2,
          mode: 'guided',
          cues: 'Left, Right',
          display: 'cue',
        },
        {
          id: 'b-lunges',
          type: 'reps',
          name: 'Reverse lunges',
          reps: 8,
          counts: 2,
          tempo: 2,
          mode: 'guided',
          cues: 'Left, Right',
          display: 'cue',
        },
      ],
    },
  },
  {
    key: 'band',
    group: 'Workouts',
    desc: 'Chest press, rows, overhead press and face pulls',
    r: {
      name: 'Band upper body',
      icon: 'activity',
      color: 'green',
      rounds: 3,
      rest: 45,
      prep: 10,
      sec: 1,
      notes:
        'Loop the band around a post or a closed door: behind you for the chest press, in front for the rows and face pulls. Stand on it for the overhead press.',
      blocks: [
        {
          id: 'b-chest',
          type: 'reps',
          name: 'Chest press',
          reps: 12,
          counts: 2,
          mode: 'guided',
          cues: 'Press, Return',
        },
        {
          id: 'b-rows',
          type: 'reps',
          name: 'Rows',
          reps: 12,
          counts: 3,
          mode: 'guided',
          cues: 'Pull, Squeeze, Release',
        },
        {
          id: 'b-press',
          type: 'reps',
          name: 'Overhead press',
          reps: 10,
          counts: 2,
          mode: 'guided',
          cues: 'Press, Down',
        },
        {
          id: 'b-face',
          type: 'reps',
          name: 'Face pulls',
          reps: 12,
          counts: 2,
          mode: 'guided',
          cues: 'Pull to your face, Return',
        },
      ],
    },
  },
  {
    key: 'boxing',
    group: 'Workouts',
    desc: 'Combos called out, three rounds of three minutes',
    r: {
      name: 'Shadow boxing',
      icon: 'glove',
      color: 'blue',
      rounds: 3,
      rest: 60,
      prep: 10,
      sec: 0.5,
      notes: '1 jab · 2 cross · 3 lead hook · 4 rear hook · 5 lead uppercut · 6 rear uppercut',
      blocks: [
        {
          id: 'b-warmup',
          type: 'timed',
          name: 'Warm-up',
          work: 60,
          cue: 'Light on your feet, hands up',
          firstOnly: true,
        },
        {
          id: 'b-combos',
          type: 'boxing',
          name: 'Combos',
          work: 180,
          combos: '1-2\n1-1-2\n1-2-3\n1-2-3-2\n1-2 slip slip\n3-2-3\n1-6-3-2',
          order: 'random',
          minGap: 1,
          maxGap: 2,
        },
        {
          id: 'b-finisher',
          type: 'boxing',
          name: 'Finisher: fast straights',
          work: 30,
          combos: '1-2',
          tempo: 0.3,
          minGap: 0,
          maxGap: 0.5,
          vfit: 'pace',
          lastOnly: true,
        },
      ],
    },
  },
  {
    key: 'stretch',
    group: 'Stretch and breaks',
    desc: 'Standing, then on the floor, one step at a time',
    r: {
      name: 'Morning stretch',
      icon: 'wind',
      color: 'purple',
      rounds: 1,
      rest: 0,
      prep: 5,
      days: [0, 1, 2, 3, 4, 5, 6],
      when: 'am',
      blocks: [
        {
          id: 'b-standing',
          type: 'seq',
          name: 'Standing',
          work: 10,
          steps:
            'Neck: slowly left and right\nShoulders: roll back\nArms: big circles forward\nReach up, then fold forward @20',
        },
        {
          id: 'b-floor',
          type: 'seq',
          name: 'On the floor',
          work: 30,
          steps:
            'Lie down on the mat @tap\nKnees to chest\nBoth knees to the left\nBoth knees to the right\nArms wide, breathe @15',
        },
      ],
    },
  },
  {
    key: 'desk',
    group: 'Stretch and breaks',
    desc: 'A few minutes away from the screen',
    r: {
      name: 'Desk break',
      icon: 'timer',
      color: 'teal',
      rounds: 1,
      rest: 0,
      prep: 5,
      days: [1, 2, 3, 4, 5],
      when: 'mid',
      blocks: [
        { id: 'b-walk', type: 'timed', name: 'Walk', work: 60, cue: 'Stand up and walk around' },
        { id: 'b-shoulders', type: 'timed', name: 'Shoulders', work: 30, cue: 'Roll your shoulders back, slowly' },
        { id: 'b-eyes', type: 'timed', name: 'Eyes', work: 20, cue: 'Look out of the window, far away' },
        { id: 'b-breathe', type: 'timed', name: 'Breathe', work: 30, cue: 'Breathe in for four, out for six' },
      ],
    },
  },
  {
    key: 'study',
    group: 'Focus and chores',
    desc: '25 minutes of focus, 5 off, four times',
    r: {
      name: 'Study block',
      icon: 'target',
      color: 'yellow',
      rounds: 4,
      rest: 300,
      prep: 5,
      notes: 'The 5-minute break comes between the focus blocks, so the last one ends the routine.',
      blocks: [{ id: 'b-focus', type: 'timed', name: 'Focus', work: 1500, cue: 'Phone away, one task' }],
    },
  },
  {
    key: 'cleanup',
    group: 'Focus and chores',
    desc: 'Chores one by one, each with its own time',
    r: {
      name: 'Quick clean-up',
      icon: 'star',
      color: 'pink',
      rounds: 1,
      rest: 0,
      prep: 5,
      blocks: [
        {
          id: 'b-chores',
          type: 'seq',
          name: 'Chores',
          work: 120,
          steps:
            'Clear the table @2:00\nDishes in the dishwasher @3:00\nWipe the counters @2:00\nQuick sweep @3:00\nTake out the bin @tap',
        },
      ],
    },
  },
];

/**
 * A copy of a template as a routine you own: its own id, the current format, nothing shared with the template.
 * @param {Template} t
 * @param {string} id
 * @returns {any}
 */
const fromTemplate = (t, id) => ({ id, cv: CV, ...JSON.parse(JSON.stringify(t.r)) });

export { TEMPLATES, fromTemplate };
