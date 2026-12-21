const assert = require('assert');
const logic = require('../logic.js');

for (let seed = 1; seed <= 150; seed += 1) {
  const store = logic.generateStore(seed);
  const reachable = logic.bfsReachable(store.blocked, store.width, store.height, store.entrance);

  assert(
    reachable[store.checkout.y][store.checkout.x],
    `Checkout ist für Seed ${seed} nicht erreichbar`
  );

  assert.strictEqual(store.shoppingList.length, 3, `Einkaufsliste für Seed ${seed}`);

  for (const product of store.products) {
    assert(!store.blocked[product.y][product.x], `Produkt ${product.id} liegt in einem Regal`);
    assert(reachable[product.y][product.x], `Produkt ${product.id} ist für Seed ${seed} unerreichbar`);
    assert(
      store.shoppingList.includes(product.id) || store.products.some((item) => item.id === product.id),
      `Produkt ${product.id} fehlt`
    );
  }

  for (const id of store.shoppingList) {
    assert(store.products.some((product) => product.id === id), `Listeneintrag ${id} fehlt im Laden`);
  }
}

const first = logic.generateStore(42);
const second = logic.generateStore(43);
assert.notDeepStrictEqual(first.products, second.products, 'Verschiedene Seeds sollten verschiedene Läden erzeugen');

const blocked = [
  [1, 1, 1],
  [1, 0, 1],
  [1, 1, 1]
];
assert.strictEqual(logic.bfsReachable(blocked, 3, 3, { x: 1, y: 1 })[1][1], true);
assert.strictEqual(logic.hasLineOfSight(blocked, 3, 3, { x: 1.5, y: 1.5 }, { x: 1.5, y: 1.5 }), true);

console.log('Logiktests bestanden: 150 prozedurale Läden sind lösbar.');
