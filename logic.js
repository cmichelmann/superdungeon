(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SupermarktLogic = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const PRODUCTS = [
    { id: 'dose', name: 'Konservendose', color: '#e74c3c', description: 'Waffe: Linksklick wirft eine Dose.' },
    { id: 'pizza', name: 'Tiefkühlpizza', color: '#f1c40f', description: 'Schild: absorbiert zwei Treffer.' },
    { id: 'energy', name: 'Energydrink', color: '#2ecc71', description: 'Tempo für acht Sekunden.' },
    { id: 'milk', name: 'Milch', color: '#ecf0f1', description: 'Kalter Blick. Keine Stats.' },
    { id: 'soap', name: 'Seife', color: '#9b59b6', description: 'Reduziert den Lärm.' },
    { id: 'tea', name: 'Tee', color: '#d35400', description: 'Heilt ein Herz.' }
  ];

  const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(array, rng) {
    const copy = array.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function bfsReachable(blocked, width, height, start) {
    const seen = Array.from({ length: height }, () => Array(width).fill(false));
    const queue = [{ x: start.x, y: start.y }];
    seen[start.y][start.x] = true;
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      for (const [dx, dy] of DIRECTIONS) {
        const x = current.x + dx;
        const y = current.y + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if (seen[y][x] || blocked[y][x]) continue;
        seen[y][x] = true;
        queue.push({ x, y });
      }
    }
    return seen;
  }

  function hasLineOfSight(blocked, width, height, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 4));
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const x = Math.floor(a.x + dx * t);
      const y = Math.floor(a.y + dy * t);
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      if (blocked[y][x]) return false;
    }
    return true;
  }

  function makeFallback(seed) {
    const width = 18;
    const height = 14;
    const blocked = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => (x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 1 : 0))
    );
    const entrance = { x: 1, y: 12 };
    const checkout = { x: 16, y: 1 };
    const positions = [
      { x: 3, y: 2 },
      { x: 6, y: 2 },
      { x: 9, y: 2 },
      { x: 12, y: 2 },
      { x: 15, y: 2 },
      { x: 3, y: 6 }
    ];
    const products = PRODUCTS.map((product, index) => ({
      ...product,
      x: positions[index].x,
      y: positions[index].y,
      collected: false
    }));
    const rng = makeRng(seed);
    const shoppingList = shuffle(PRODUCTS.map((product) => product.id), rng).slice(0, 3);
    return { width, height, blocked, entrance, checkout, products, shoppingList, seed };
  }

  function generateStore(seed) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const runSeed = (seed + attempt * 997) >>> 0;
      const rng = makeRng(runSeed);
      const width = 18;
      const height = 14;
      const blocked = Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) => (x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 1 : 0))
      );
      const entrance = { x: 1, y: 12 };
      const checkout = { x: 16, y: 1 };

      for (const x of [4, 8, 12]) {
        let y = 2;
        while (y < height - 2) {
          if (rng() < 0.22) {
            y += 1;
            continue;
          }
          const length = 2 + Math.floor(rng() * 3);
          for (let i = 0; i < length && y < height - 2; i += 1, y += 1) {
            blocked[y][x] = 1;
          }
          y += 1 + Math.floor(rng() * 2);
        }
      }

      for (const y of [5, 9]) {
        for (let x = 2; x < width - 2; x += 1) {
          if (rng() < 0.32) blocked[y][x] = 1;
        }
      }

      blocked[entrance.y][entrance.x] = 0;
      blocked[entrance.y][entrance.x + 1] = 0;
      blocked[entrance.y - 1][entrance.x] = 0;
      blocked[checkout.y][checkout.x] = 0;
      blocked[checkout.y][checkout.x - 1] = 0;
      blocked[checkout.y + 1][checkout.x] = 0;

      const reachable = bfsReachable(blocked, width, height, entrance);
      if (!reachable[checkout.y][checkout.x]) continue;

      const free = [];
      for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
          if (!reachable[y][x] || blocked[y][x]) continue;
          if (x === entrance.x && y === entrance.y) continue;
          if (x === checkout.x && y === checkout.y) continue;
          free.push({ x, y });
        }
      }
      if (free.length < PRODUCTS.length + 6) continue;

      const positions = shuffle(free, rng).slice(0, PRODUCTS.length);
      const products = PRODUCTS.map((product, index) => ({
        ...product,
        x: positions[index].x,
        y: positions[index].y,
        collected: false
      }));
      const shoppingList = shuffle(PRODUCTS.map((product) => product.id), rng).slice(0, 3);
      return { width, height, blocked, entrance, checkout, products, shoppingList, seed: runSeed };
    }

    return makeFallback(seed);
  }

  return { PRODUCTS, makeRng, shuffle, bfsReachable, hasLineOfSight, generateStore };
});
