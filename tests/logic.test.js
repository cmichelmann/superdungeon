import assert from 'node:assert/strict';
import { EPOCHS, clamp, distance2D, nextEpoch, makeRng, getUpgrades, formatTime } from '../src/logic.js';

assert.equal(EPOCHS.length, 3);
assert.equal(nextEpoch(0), 1);
assert.equal(nextEpoch(2), 0);
assert.equal(clamp(120, 0, 100), 100);
assert.equal(clamp(-10, 0, 100), 0);
assert.equal(distance2D({ x: 0, z: 0 }, { x: 3, z: 4 }), 5);
assert.equal(formatTime(65), '01:05');
assert.deepEqual(getUpgrades([]), { extraHeart: false, extraPacifier: false });
assert.deepEqual(getUpgrades(['rome']), { extraHeart: false, extraPacifier: true });
assert.deepEqual(getUpgrades(['rome', 'moon']), { extraHeart: true, extraPacifier: true });

const rngA = makeRng(42);
const rngB = makeRng(42);
assert.equal(rngA(), rngB());
assert.equal(rngA(), rngB());

console.log('Logiktests bestanden.');
