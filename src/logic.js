export const EPOCHS = [
  {
    id: 'stone-age',
    name: 'Steinzeit',
    rule: 'Lärm lockt Raubtiere an.',
    ground: 0x5b4636,
    fog: 0x2b1d14,
    accent: 0xf59e0b,
    enemy: 'Raubtier'
  },
  {
    id: 'rome',
    name: 'Altes Rom',
    rule: 'Bobo wird für einen Gott gehalten. Der Kult will ihn behalten.',
    ground: 0x6b6257,
    fog: 0x1c1a17,
    accent: 0xfbbf24,
    enemy: 'Kultist'
  },
  {
    id: 'moon',
    name: 'Mondlandung',
    rule: 'Jedes Schreien hört man im gesamten Mondlandungsdeck.',
    ground: 0x374151,
    fog: 0x020617,
    accent: 0x67e8f9,
    enemy: 'Astronaut'
  }
];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function nextEpoch(index) {
  return (index + 1) % EPOCHS.length;
}

export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getUpgrades(photos) {
  return {
    extraHeart: photos.length >= 2,
    extraPacifier: photos.length >= 1
  };
}

export function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60)
    .toString()
    .padStart(2, '0');
  const rest = (safe % 60).toString().padStart(2, '0');
  return `${minutes}:${rest}`;
}
