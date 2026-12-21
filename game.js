(() => {
  const { PRODUCTS, generateStore, hasLineOfSight, shuffle } = window.SupermarktLogic;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayText = document.getElementById('overlay-text');
  const overlayContent = document.getElementById('overlay-content');
  const primaryButton = document.getElementById('primary-button');

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const TILE_W = 48;
  const TILE_H = 24;
  const ORIGIN_Y = 130;
  const META_KEY = 'supermarkt-dungeon-meta-v1';

  function loadMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          loyalty: Number(parsed.loyalty) || 0,
          discovered: Array.isArray(parsed.discovered) ? parsed.discovered : []
        };
      }
    } catch (error) {
      return { loyalty: 0, discovered: [] };
    }
    return { loyalty: 0, discovered: [] };
  }

  const state = {
    mode: 'start',
    store: null,
    player: null,
    enemies: [],
    projectiles: [],
    noiseEvents: [],
    keys: {},
    mouse: { x: WIDTH / 2, y: HEIGHT / 2 },
    lastTime: 0,
    noise: 0,
    message: '',
    messageTimer: 0,
    meta: loadMeta(),
    runStats: { kills: 0, items: 0 },
    checkout: null,
    collectedList: new Set(),
    correctTip: null,
    runTime: 0
  };

  function saveMeta() {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(state.meta));
    } catch (error) {
      return;
    }
  }

  function showOverlay(title, text, primaryLabel, primaryAction, extraButtons = []) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlayContent.innerHTML = '';
    primaryButton.textContent = primaryLabel || '';
    primaryButton.style.display = primaryLabel ? '' : 'none';
    primaryButton.onclick = primaryAction || null;
    for (const button of extraButtons) {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = button.label;
      element.onclick = button.action;
      overlayContent.appendChild(element);
    }
    overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  function showStart() {
    state.mode = 'start';
    const text = `3:00 Uhr. Der Laden ist zu. Deine Liste nicht.\n\nTreuepunkte: ${state.meta.loyalty} · Entdeckte Stats: ${state.meta.discovered.length}/${PRODUCTS.length}\n\nSammle drei Listenelemente und erreiche Kasse 1. Der Laden verändert sich jeden Run.`;
    showOverlay('SUPERMARKT DUNGEON', text, 'Einkauf starten', prepareRun);
  }

  function prepareRun() {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    state.store = generateStore(seed);
    state.enemies = [];
    state.projectiles = [];
    state.noiseEvents = [];
    state.checkout = null;
    state.collectedList = new Set();
    state.noise = 0;
    state.message = '';
    state.messageTimer = 0;
    state.runStats = { kills: 0, items: 0 };
    state.runTime = 0;
    state.player = {
      x: state.store.entrance.x + 0.5,
      y: state.store.entrance.y + 0.5,
      health: 5,
      maxHealth: 5,
      speed: 3.4,
      ammo: 1,
      shield: 0,
      speedTimer: 0,
      invuln: 0,
      quiet: false
    };
    if (state.meta.loyalty >= 5) state.player.shield = 1;
    spawnEnemies();
    state.correctTip = shuffle(['quiet', 'health', 'speed'], Math.random)[0];
    state.mode = 'tip';
    showTipOverlay();
  }

  function showTipOverlay() {
    const labels = {
      quiet: 'Leiser Warenkorb',
      health: 'Ein zusätzliches Herz',
      speed: 'Tempo-Boost'
    };
    showOverlay(
      'Tippspiel am Eingang',
      'Worauf tippst du? Richtig gibt einen Buff für diesen Run, falsch macht Lärm.',
      '',
      null,
      Object.keys(labels).map((key) => ({
        label: labels[key],
        action: () => chooseTip(key)
      }))
    );
  }

  function chooseTip(choice) {
    if (choice === state.correctTip) {
      if (choice === 'quiet') state.player.quiet = true;
      if (choice === 'health') {
        state.player.maxHealth += 1;
        state.player.health += 1;
      }
      if (choice === 'speed') state.player.speedTimer = 20;
      showMessage('Richtig getippt! Buff aktiviert.', 3);
    } else {
      state.noise = Math.min(100, state.noise + 35);
      makeNoise(state.player.x, state.player.y, 6);
      showMessage('Falsch getippt. Der Hausmeister hat gehört.', 3);
    }
    state.mode = 'playing';
    hideOverlay();
    state.lastTime = performance.now();
  }

  function spawnEnemies() {
    const definitions = [
      { type: 'haussmeister', name: 'Hausmeister', health: 3, speed: 1.8, damage: 1, color: '#e74c3c' },
      { type: 'putztrolley', name: 'Putztrolley', health: 5, speed: 1.1, damage: 1, color: '#e67e22' },
      { type: 'kuehlschatten', name: 'Kühlschatten', health: 2, speed: 2.4, damage: 1, color: '#9b59b6' }
    ];
    state.enemies = definitions.map((definition) => {
      const position = randomFreeTile(4);
      return {
        ...definition,
        x: position.x,
        y: position.y,
        maxHealth: definition.health,
        state: 'patrol',
        target: null,
        think: 0,
        cooldown: 0,
        dead: false
      };
    });
  }

  function randomFreeTile(minDistance = 0) {
    const store = state.store;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const x = 1 + Math.floor(Math.random() * (store.width - 2));
      const y = 1 + Math.floor(Math.random() * (store.height - 2));
      if (store.blocked[y][x]) continue;
      const center = { x: x + 0.5, y: y + 0.5 };
      if (state.player && distance(center, state.player) < minDistance) continue;
      return center;
    }
    return { x: store.checkout.x + 0.5, y: store.checkout.y + 0.5 };
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function blockedAt(x, y) {
    const store = state.store;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= store.width || ty >= store.height) return true;
    return store.blocked[ty][tx] === 1;
  }

  function canStand(x, y, radius = 0.22) {
    return (
      !blockedAt(x - radius, y - radius) &&
      !blockedAt(x + radius, y - radius) &&
      !blockedAt(x - radius, y + radius) &&
      !blockedAt(x + radius, y + radius)
    );
  }

  function moveEntity(entity, dx, dy) {
    const nextX = entity.x + dx;
    if (canStand(nextX, entity.y)) entity.x = nextX;
    const nextY = entity.y + dy;
    if (canStand(entity.x, nextY)) entity.y = nextY;
  }

  function iso(x, y) {
    const originX = 120 + (state.store.height - 1) * (TILE_W / 2);
    return {
      x: originX + (x - y) * (TILE_W / 2),
      y: ORIGIN_Y + (x + y) * (TILE_H / 2)
    };
  }

  function screenToGrid(sx, sy) {
    const originX = 120 + (state.store.height - 1) * (TILE_W / 2);
    const a = (sx - originX) / (TILE_W / 2);
    const b = (sy - ORIGIN_Y) / (TILE_H / 2);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  function showMessage(text, seconds = 2) {
    state.message = text;
    state.messageTimer = seconds;
  }

  function makeNoise(x, y, radius) {
    const amount = state.player && state.player.quiet ? 8 : 16;
    state.noise = Math.min(100, state.noise + amount);
    state.noiseEvents.push({ x, y, radius, life: 0.6, maxLife: 0.6 });
    for (const enemy of state.enemies) {
      if (distance(enemy, { x, y }) <= radius) {
        enemy.state = 'investigate';
        enemy.target = { x, y };
        enemy.think = 2;
      }
    }
  }

  function collectProduct(product) {
    product.collected = true;
    if (state.store.shoppingList.includes(product.id) && !state.collectedList.has(product.id)) {
      state.collectedList.add(product.id);
      state.runStats.items += 1;
    }
    if (product.id === 'dose') state.player.ammo += 3;
    if (product.id === 'pizza') state.player.shield += 2;
    if (product.id === 'energy') state.player.speedTimer = 8;
    if (product.id === 'tea') state.player.health = Math.min(state.player.maxHealth, state.player.health + 1);
    if (product.id === 'soap') state.noise = Math.max(0, state.noise - 30);
    showMessage(`${product.name}: ${product.description}`, 3);
  }

  function updatePlayer(dt) {
    const player = state.player;
    let dx = 0;
    let dy = 0;
    if (state.keys.w || state.keys.arrowup) {
      dx -= 1;
      dy -= 1;
    }
    if (state.keys.s || state.keys.arrowdown) {
      dx += 1;
      dy += 1;
    }
    if (state.keys.a || state.keys.arrowleft) {
      dx -= 1;
      dy += 1;
    }
    if (state.keys.d || state.keys.arrowright) {
      dx += 1;
      dy -= 1;
    }
    const length = Math.hypot(dx, dy);
    if (length > 0) {
      dx /= length;
      dy /= length;
      const speed = player.speed * (player.speedTimer > 0 ? 1.35 : 1);
      moveEntity(player, dx * speed * dt, dy * speed * dt);
    }
    for (const product of state.store.products) {
      if (!product.collected && distance(player, { x: product.x + 0.5, y: product.y + 0.5 }) < 0.55) {
        collectProduct(product);
      }
    }
  }

  function throwCan() {
    if (state.mode !== 'playing') return;
    const player = state.player;
    if (player.ammo <= 0) {
      showMessage('Keine Dosen. Such eine Konservendose.', 2);
      return;
    }
    const target = screenToGrid(state.mouse.x, state.mouse.y);
    let dx = target.x - player.x;
    let dy = target.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    player.ammo -= 1;
    state.projectiles.push({ x: player.x, y: player.y, vx: dx * 8, vy: dy * 8, life: 1.4 });
    makeNoise(player.x, player.y, 4);
  }

  function updateProjectiles(dt) {
    for (const projectile of state.projectiles) {
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      projectile.life -= dt;
      if (projectile.life <= 0 || blockedAt(projectile.x, projectile.y)) {
        makeNoise(projectile.x, projectile.y, 5);
        projectile.dead = true;
        continue;
      }
      for (const enemy of state.enemies) {
        if (enemy.dead || distance(projectile, enemy) >= 0.45) continue;
        enemy.health -= 1;
        projectile.dead = true;
        makeNoise(projectile.x, projectile.y, 4);
        if (enemy.health <= 0) {
          enemy.dead = true;
          state.runStats.kills += 1;
          showMessage(`${enemy.name} ist weg. Der Laden ist sauer.`, 2);
        }
        break;
      }
    }
    state.projectiles = state.projectiles.filter((projectile) => !projectile.dead);
    state.enemies = state.enemies.filter((enemy) => !enemy.dead);
  }

  function updateEnemies(dt) {
    const player = state.player;
    for (const enemy of state.enemies) {
      enemy.cooldown = Math.max(0, enemy.cooldown - dt);
      const d = distance(enemy, player);
      const los = hasLineOfSight(state.store.blocked, state.store.width, state.store.height, enemy, player);

      if (enemy.type === 'haussmeister') {
        if (d < 5 && los) enemy.state = 'chase';
        else if (enemy.state === 'chase' && (d > 7 || !los)) {
          enemy.state = 'patrol';
          enemy.target = null;
        }
      } else if (enemy.type === 'putztrolley' && d < 7) {
        enemy.state = 'chase';
      } else if (enemy.type === 'kuehlschatten' && d < 6) {
        enemy.state = 'chase';
      }

      if (enemy.state === 'chase' && d < 8) {
        enemy.target = { x: player.x, y: player.y };
      } else if (enemy.state === 'investigate') {
        enemy.think -= dt;
        if (enemy.think <= 0 || !enemy.target) {
          enemy.state = 'patrol';
          enemy.target = null;
        }
      } else {
        enemy.think -= dt;
        if (!enemy.target || enemy.think <= 0 || distance(enemy, enemy.target) < 0.4) {
          enemy.target = randomFreeTile();
          enemy.think = 3 + Math.random() * 3;
        }
      }

      if (enemy.target) {
        const dx = enemy.target.x - enemy.x;
        const dy = enemy.target.y - enemy.y;
        const length = Math.hypot(dx, dy);
        if (length > 0.05) {
          const speed = enemy.speed * (enemy.state === 'chase' ? 1 : 0.65);
          moveEntity(enemy, (dx / length) * speed * dt, (dy / length) * speed * dt);
        }
      }

      if (d < 0.65 && enemy.cooldown <= 0 && player.invuln <= 0) {
        damagePlayer(enemy.damage, enemy);
        enemy.cooldown = 1.2;
      }
    }
  }

  function damagePlayer(amount, source) {
    const player = state.player;
    if (player.invuln > 0) return;
    if (player.shield > 0) {
      player.shield -= 1;
      showMessage('Schild absorbiert einen Treffer.', 2);
    } else {
      player.health -= amount;
      showMessage(`${source.name} hat dich erwischt.`, 2);
    }
    player.invuln = 0.9;
    state.noise = Math.min(100, state.noise + 10);
    const dx = player.x - source.x;
    const dy = player.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    moveEntity(player, (dx / length) * 0.5, (dy / length) * 0.5);
    if (player.health <= 0) endRun(false);
  }

  function updateNoiseEvents(dt) {
    for (const event of state.noiseEvents) event.life -= dt;
    state.noiseEvents = state.noiseEvents.filter((event) => event.life > 0);
  }

  function allListCollected() {
    return state.store.shoppingList.every((id) => state.collectedList.has(id));
  }

  function missingListNames() {
    return state.store.shoppingList
      .filter((id) => !state.collectedList.has(id))
      .map((id) => PRODUCTS.find((product) => product.id === id).name);
  }

  function interact() {
    if (state.mode !== 'playing') return;
    const checkout = { x: state.store.checkout.x + 0.5, y: state.store.checkout.y + 0.5 };
    if (distance(state.player, checkout) > 1.1) {
      showMessage('Du bist nicht an Kasse 1.', 2);
      return;
    }
    if (state.checkout && state.checkout.active) return;
    if (!allListCollected()) {
      showMessage(`Liste nicht vollständig: ${missingListNames().join(', ')}`, 3);
      return;
    }
    state.checkout = {
      active: true,
      timer: 0,
      scanned: 0,
      duration: state.store.shoppingList.length * 1.2
    };
    showMessage('Kasse 1: Nur Barzahlung. Scannen läuft ...', 3);
  }

  function updateCheckout(dt) {
    if (!state.checkout || !state.checkout.active) return;
    const checkout = { x: state.store.checkout.x + 0.5, y: state.store.checkout.y + 0.5 };
    if (distance(state.player, checkout) > 1.25) {
      state.checkout.active = false;
      showMessage('Kasse abgebrochen: Du hast den Scanbereich verlassen.', 2);
      return;
    }
    state.checkout.timer += dt;
    const scanned = Math.min(state.store.shoppingList.length, Math.floor(state.checkout.timer / 1.2));
    if (scanned > state.checkout.scanned) {
      state.checkout.scanned = scanned;
      state.noise = Math.min(100, state.noise + 18);
      makeNoise(checkout.x, checkout.y, 6);
      showMessage(`Scan ${state.checkout.scanned}/${state.store.shoppingList.length} ...`, 1.5);
      if (state.checkout.scanned >= state.store.shoppingList.length) endRun(true);
    }
  }

  function endRun(success) {
    if (state.mode !== 'playing') return;
    state.mode = success ? 'victory' : 'gameover';
    const gained = state.runStats.items + state.runStats.kills * 2 + (success ? 3 : 0);
    state.meta.loyalty += gained;
    for (const product of state.store.products) {
      if (product.collected && !state.meta.discovered.includes(product.id)) {
        state.meta.discovered.push(product.id);
      }
    }
    saveMeta();
    const title = success ? 'Einkauf erledigt!' : 'Du wachst auf dem Parkplatz auf.';
    const text = success
      ? `Kasse 1 hat bezahlt. Der Wagen rollt von allein weiter.\n\nTreuepunkte +${gained} · Gesamt: ${state.meta.loyalty}\nEntdeckte Stats: ${state.meta.discovered.length}/${PRODUCTS.length}`
      : `Der Laden bleibt geöffnet. Deine Liste bleibt unvollständig.\n\nTreuepunkte +${gained} · Gesamt: ${state.meta.loyalty}\nEntdeckte Stats: ${state.meta.discovered.length}/${PRODUCTS.length}`;
    showOverlay(title, text, 'Nochn Run', prepareRun);
  }

  function update(dt) {
    state.runTime += dt;
    state.noise = Math.max(0, state.noise - dt * 4);
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (state.player.invuln > 0) state.player.invuln -= dt;
    if (state.player.speedTimer > 0) state.player.speedTimer -= dt;
    updatePlayer(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateNoiseEvents(dt);
    updateCheckout(dt);
  }

  function drawTile(x, y, fill) {
    const p0 = iso(x, y);
    const p1 = iso(x + 1, y);
    const p2 = iso(x + 1, y + 1);
    const p3 = iso(x, y + 1);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.stroke();
  }

  function drawShelf(x, y) {
    const base = iso(x + 0.5, y + 0.5);
    const topY = base.y - 20;
    const w = TILE_W / 2;
    const h = TILE_H / 2;
    const top = { x: base.x, y: topY - h };
    const right = { x: base.x + w, y: topY };
    const bottom = { x: base.x, y: topY + h };
    const left = { x: base.x - w, y: topY };
    const baseBottom = { x: base.x, y: base.y + h };
    const baseRight = { x: base.x + w, y: base.y };
    const baseLeft = { x: base.x - w, y: base.y };

    ctx.fillStyle = '#253447';
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(baseBottom.x, baseBottom.y);
    ctx.lineTo(baseLeft.x, baseLeft.y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1b2838';
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(baseRight.x, baseRight.y);
    ctx.lineTo(baseBottom.x, baseBottom.y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#526579';
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(left.x, left.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#718096';
    ctx.stroke();
  }

  function drawProduct(product) {
    if (product.collected) return;
    const position = iso(product.x + 0.5, product.y + 0.5);
    const onList = state.store.shoppingList.includes(product.id);
    if (onList) {
      ctx.strokeStyle = '#f1c40f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(position.x, position.y - 10, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = product.color;
    ctx.fillRect(position.x - 7, position.y - 18, 14, 14);
    ctx.strokeStyle = '#f8fafc';
    ctx.strokeRect(position.x - 7, position.y - 18, 14, 14);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(product.name[0], position.x - 3, position.y - 8);
  }

  function drawPlayer() {
    const player = state.player;
    const position = iso(player.x, player.y);
    ctx.save();
    if (player.invuln > 0 && Math.floor(state.runTime * 10) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(position.x - 8, position.y - 16);
    ctx.lineTo(position.x - 15, position.y - 25);
    ctx.stroke();
    ctx.fillStyle = '#f1c40f';
    ctx.beginPath();
    ctx.arc(position.x, position.y - 8, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(enemy) {
    const position = iso(enemy.x, enemy.y);
    ctx.fillStyle = enemy.color;
    if (enemy.type === 'putztrolley') {
      ctx.fillRect(position.x - 12, position.y - 21, 24, 18);
      ctx.strokeStyle = '#111827';
      ctx.strokeRect(position.x - 12, position.y - 21, 24, 18);
    } else {
      ctx.beginPath();
      ctx.arc(position.x, position.y - 8, enemy.type === 'kuehlschatten' ? 9 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.stroke();
    }
    if (enemy.state === 'chase') {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('!', position.x - 3, position.y - 28);
    }
    if (enemy.health < enemy.maxHealth) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(position.x - 12, position.y - 34, 24, 4);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(position.x - 12, position.y - 34, (24 * enemy.health) / enemy.maxHealth, 4);
    }
  }

  function drawProjectiles() {
    for (const projectile of state.projectiles) {
      const position = iso(projectile.x, projectile.y);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(position.x, position.y - 8, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawNoiseEvents() {
    for (const event of state.noiseEvents) {
      const position = iso(event.x, event.y);
      const progress = 1 - event.life / event.maxLife;
      ctx.strokeStyle = `rgba(241,196,15,${event.life / event.maxLife})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(position.x, position.y, 20 + progress * event.radius * 24, 10 + progress * event.radius * 12, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawMarkers() {
    const entrance = iso(state.store.entrance.x + 0.5, state.store.entrance.y + 0.5);
    const checkout = iso(state.store.checkout.x + 0.5, state.store.checkout.y + 0.5);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#60a5fa';
    ctx.fillText('EINGANG', entrance.x - 28, entrance.y + 24);
    ctx.fillStyle = '#4ade80';
    ctx.fillText('KASSE 1', checkout.x - 28, checkout.y + 24);
  }

  function drawLighting() {
    if (!state.player) return;
    const position = iso(state.player.x, state.player.y);
    const flicker = 0.38 + Math.sin(state.runTime * 17) * 0.04 + (Math.random() < 0.02 ? 0.08 : 0);
    const gradient = ctx.createRadialGradient(position.x, position.y - 8, 60, position.x, position.y - 8, 320);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(0,0,0,${flicker})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function drawHUD() {
    if (!state.player) return;
    const player = state.player;
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(0, 0, WIDTH, 70);
    ctx.fillRect(0, HEIGHT - 70, WIDTH, 70);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '16px monospace';
    ctx.fillText(`Herzen: ${'♥'.repeat(Math.max(0, player.health))}${'♡'.repeat(Math.max(0, player.maxHealth - player.health))}`, 20, 28);
    ctx.fillText(`Dosen: ${player.ammo}  Schild: ${player.shield}`, 20, 52);
    ctx.fillText(`Rauschen: ${Math.round(state.noise)}%`, 330, 28);
    ctx.fillStyle = '#334155';
    ctx.fillRect(330, 38, 200, 10);
    ctx.fillStyle = state.noise > 70 ? '#e74c3c' : '#f1c40f';
    ctx.fillRect(330, 38, state.noise * 2, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`Seed: ${state.store.seed}  Treue: ${state.meta.loyalty}`, WIDTH - 350, 28);
    if (player.speedTimer > 0) ctx.fillText(`Tempo: ${Math.ceil(player.speedTimer)}s`, 560, 28);

    const listText = state.store.shoppingList
      .map((id) => {
        const product = PRODUCTS.find((item) => item.id === id);
        return `${state.collectedList.has(id) ? '✓' : '•'} ${product.name}`;
      })
      .join('  ·  ');
    ctx.fillStyle = '#f8fafc';
    ctx.font = '14px monospace';
    ctx.fillText(`Liste: ${listText}`, 20, HEIGHT - 42);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('WASD bewegen · Klick Dose · E Kasse · Esc Pause', 20, HEIGHT - 18);

    if (state.checkout && state.checkout.active) {
      const progress = state.checkout.timer / state.checkout.duration;
      ctx.fillStyle = '#111827';
      ctx.fillRect(WIDTH / 2 - 120, 82, 240, 14);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(WIDTH / 2 - 120, 82, 240 * Math.min(1, progress), 14);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '12px monospace';
      ctx.fillText('Kasse scannt ...', WIDTH / 2 - 55, 112);
    }
  }

  function drawMessage() {
    if (state.messageTimer <= 0 || !state.message) return;
    ctx.font = '16px sans-serif';
    const width = ctx.measureText(state.message).width + 28;
    ctx.fillStyle = 'rgba(0,0,0,0.78)';
    ctx.fillRect(WIDTH / 2 - width / 2, HEIGHT - 112, width, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(state.message, WIDTH / 2 - width / 2 + 14, HEIGHT - 90);
  }

  function draw() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (!state.store) return;

    for (let y = 0; y < state.store.height; y += 1) {
      for (let x = 0; x < state.store.width; x += 1) {
        drawTile(x, y, (x + y) % 2 === 0 ? '#172234' : '#141e2e');
      }
    }

    drawMarkers();
    const shelves = [];
    for (let y = 0; y < state.store.height; y += 1) {
      for (let x = 0; x < state.store.width; x += 1) {
        if (state.store.blocked[y][x]) shelves.push({ x, y });
      }
    }
    shelves.sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const shelf of shelves) drawShelf(shelf.x, shelf.y);
    for (const product of state.store.products) drawProduct(product);

    const entities = state.enemies.map((enemy) => ({ kind: 'enemy', entity: enemy }));
    if (state.player) entities.push({ kind: 'player', entity: state.player });
    entities.sort((a, b) => a.entity.x + a.entity.y - (b.entity.x + b.entity.y));
    for (const entry of entities) {
      if (entry.kind === 'enemy') drawEnemy(entry.entity);
      else drawPlayer();
    }

    drawProjectiles();
    drawNoiseEvents();
    drawLighting();
    drawHUD();
    drawMessage();
  }

  function pause() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    showOverlay('Pause', 'Der Laden wartet. Er mag das.', 'Weiter', resume);
  }

  function resume() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    hideOverlay();
    state.lastTime = performance.now();
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    state.keys[key] = true;
    if (key === 'e') interact();
    if (key === 'escape') {
      if (state.mode === 'playing') pause();
      else if (state.mode === 'paused') resume();
    }
  });

  window.addEventListener('keyup', (event) => {
    state.keys[event.key.toLowerCase()] = false;
  });

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    state.mouse.y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) throwCan();
  });

  function loop(timestamp) {
    const dt = Math.min((timestamp - state.lastTime) / 1000 || 0, 0.05);
    state.lastTime = timestamp;
    if (state.mode === 'playing') update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  state.store = generateStore(12345);
  showStart();
  state.lastTime = performance.now();
  requestAnimationFrame(loop);
})();
