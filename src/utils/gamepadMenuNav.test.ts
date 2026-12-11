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
