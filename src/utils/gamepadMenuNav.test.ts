import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findNextFocusableIndex,
  pickInitialFocusableIndex,
  type FocusCandidate,
} from './gamepadMenuNav.ts';

const GRID: FocusCandidate[] = [
  { id: 'top-left', rect: { left: 20, top: 20, width: 100, height: 40 } },
  { id: 'top-right', rect: { left: 160, top: 20, width: 100, height: 40 } },
  {
    id: 'bottom-left',
    rect: { left: 20, top: 100, width: 100, height: 40 },
    isPrimary: true,
  },
  { id: 'bottom-right', rect: { left: 160, top: 100, width: 100, height: 40 } },
];

test('pickInitialFocusableIndex prefers primary action button when present', () => {
  assert.equal(pickInitialFocusableIndex(GRID), 2);
  assert.equal(
    pickInitialFocusableIndex([
      { id: 'a', rect: { left: 0, top: 0, width: 50, height: 30 } },
      { id: 'b', rect: { left: 60, top: 0, width: 50, height: 30 } },
    ]),
    0
  );
  assert.equal(pickInitialFocusableIndex([]), -1);
});

test('findNextFocusableIndex moves spatially in all 4 directions and selects initial when unfocused', () => {
  // Unfocused -> initial primary button (index 2: bottom-left)
  assert.equal(findNextFocusableIndex(GRID, -1, 'down'), 2);
  // bottom-left -> up -> top-left
  assert.equal(findNextFocusableIndex(GRID, 2, 'up'), 0);
  // top-left -> right -> top-right
  assert.equal(findNextFocusableIndex(GRID, 0, 'right'), 1);
  // top-right -> down -> bottom-right
  assert.equal(findNextFocusableIndex(GRID, 1, 'down'), 3);
  // bottom-right -> left -> bottom-left
  assert.equal(findNextFocusableIndex(GRID, 3, 'left'), 2);
  // Edge keeps current focus stable rather than jumping unpredictably
  assert.equal(findNextFocusableIndex(GRID, 3, 'down'), 3);
});

test('findNextFocusableIndex navigates cleanly across Workshop clusters and wide modal controls', () => {
  const workshopLayout: FocusCandidate[] = [
    { id: 'garage', rect: { left: 24, top: 20, width: 96, height: 36 } },
    { id: 'map', rect: { left: 128, top: 20, width: 72, height: 36 } },
    { id: 'multiplayer', rect: { left: 208, top: 20, width: 122, height: 36 } },
    { id: 'settings', rect: { left: 382, top: 20, width: 36, height: 36 } },
    { id: 'signin', rect: { left: 1120, top: 20, width: 160, height: 36 } },
    { id: 'prev-car', rect: { left: 342, top: 388, width: 44, height: 44 } },
    { id: 'next-car', rect: { left: 1070, top: 388, width: 44, height: 44 } },
    { id: 'map-card', rect: { left: 1126, top: 240, width: 290, height: 90 } },
    { id: 'diff-easy', rect: { left: 1138, top: 365, width: 86, height: 28 } },
    { id: 'diff-med', rect: { left: 1228, top: 365, width: 86, height: 28 } },
    { id: 'diff-hard', rect: { left: 1318, top: 365, width: 86, height: 28 } },
    { id: 'race', rect: { left: 1126, top: 410, width: 290, height: 50 }, isPrimary: true },
    { id: 'freeroam', rect: { left: 1126, top: 468, width: 290, height: 44 } },
    { id: 'car-1', rect: { left: 160, top: 730, width: 150, height: 100 } },
    { id: 'car-7', rect: { left: 1125, top: 730, width: 150, height: 100 } },
  ];

  const byId = (idx: number) => workshopLayout[idx]?.id;

  // Start at RACE -> Up -> Med -> Up -> Map Card -> Up -> Sign In
  const r = pickInitialFocusableIndex(workshopLayout);
  assert.equal(byId(r), 'race');
  const med = findNextFocusableIndex(workshopLayout, r, 'up');
  assert.equal(byId(med), 'diff-med');
  const card = findNextFocusableIndex(workshopLayout, med, 'up');
  assert.equal(byId(card), 'map-card');
  const signin = findNextFocusableIndex(workshopLayout, card, 'up');
  assert.equal(byId(signin), 'signin');

  // RACE -> Down -> Free Roam -> Down -> Car 7
  const fr = findNextFocusableIndex(workshopLayout, r, 'down');
  assert.equal(byId(fr), 'freeroam');
  const c7 = findNextFocusableIndex(workshopLayout, fr, 'down');
  assert.equal(byId(c7), 'car-7');

  // RACE -> Left -> Next Car -> Left -> Prev Car
  const nc = findNextFocusableIndex(workshopLayout, r, 'left');
  assert.equal(byId(nc), 'next-car');
  const pc = findNextFocusableIndex(workshopLayout, nc, 'left');
  assert.equal(byId(pc), 'prev-car');

  // Wide full-width Reset button returns to centered control row above on Up, then Left -> Sound -> Down -> Reset
  const settingsLayout: FocusCandidate[] = [
    { id: 'sound', rect: { left: 410, top: 370, width: 90, height: 36 } },
    { id: 'volume', rect: { left: 590, top: 378, width: 96, height: 20 } },
    { id: 'cam-chase', rect: { left: 720, top: 295, width: 90, height: 36 } },
    { id: 'reset', rect: { left: 400, top: 475, width: 620, height: 40 } },
  ];
  const upFromReset = findNextFocusableIndex(settingsLayout, 3, 'up');
  assert.equal(settingsLayout[upFromReset].id, 'volume');
  const leftToSound = findNextFocusableIndex(settingsLayout, upFromReset, 'left');
  assert.equal(settingsLayout[leftToSound].id, 'sound');
  assert.equal(
    settingsLayout[findNextFocusableIndex(settingsLayout, leftToSound, 'down')].id,
    'reset'
  );
});

