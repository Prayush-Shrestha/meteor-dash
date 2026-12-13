(() => {
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.querySelector('#score');
  const bestEl = document.querySelector('#best');
  const flightHud = document.querySelector('.flight-hud');
  const zoneName = document.querySelector('#zoneName');
  const zoneMarkers = document.querySelectorAll('.zone-track i');
  const shieldStatus = document.querySelector('#shieldStatus');
  const startScreen = document.querySelector('#startScreen');
  const gameOverScreen = document.querySelector('#gameOverScreen');
  const resultTitle = document.querySelector('#resultTitle');
  const playButton = document.querySelector('#playButton');
  const againButton = document.querySelector('#againButton');
  const muteButton = document.querySelector('#muteButton');
  const soundLabel = document.querySelector('#soundLabel');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const WIDTH = 360;
  const LANES = [30, 90, 150, 210, 270, 330];
  const SHIP_SPEED = 365;
  const SHIP_MARGIN = 26;
  const METEOR_RADIUS = 22;
  const CRASH_TIME = .52;
  const SHIELD_NOTICE_TIME = 1.4;
  const STEP = 1 / 120;
  const TAU = 2 * Math.PI;
  const ZONES = [
    { name: 'Earth Orbit', starts: 0, colors: ['#080f27', '#132855', '#17446b'] },
    { name: 'Asteroid Belt', starts: 20, colors: ['#150e29', '#362041', '#47283d'] },
    { name: 'Deep Space', starts: 45, colors: ['#070c24', '#190f3d', '#252258'] },
  ];
  // The same outline is used for rendering and collision, including the fins.
  const HULL = [
    [0, -28], [5, -23], [10, -14], [13, -4], [14, 4], [20, 13],
    [20, 20], [11, 17], [8, 21], [-8, 21], [-11, 17], [-20, 20],
    [-20, 13], [-14, 4], [-13, -4], [-10, -14], [-5, -23],
  ];
  const tones = {
    launch: [[330, 0, .12], [495, .09, .16]],
    star: [[660, 0, .10], [990, .07, .15]],
    shield: [[440, 0, .12], [660, .08, .13], [880, .16, .20]],
    break: [[250, 0, .15, 'triangle', 120], [135, .07, .18, 'triangle', 65]],
    crash: [[155, 0, .34, 'triangle', 33], [92, .02, .29, 'sawtooth', 30]],
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const random = (min, max) => mix(min, max, Math.random());
  const ship = { x: WIDTH / 2, y: 0, velocity: 0, angle: 0, shield: false };
  const keys = new Set();
  const buttons = new Map();
  let drag = null;
  let audio;
  let soundOutput;
  let height = 0;
  let scale = 1;
  let backgrounds = [];
  let state = 'ready';
  let frameId = null;
  let lastFrame = 0;
  let accumulator = 0;
  let elapsed = 0;
  let zone = 0;
  let zoneFade = 1;
  let score = 0;
  const savedBest = Number(read('meteorDashBest'));
  let best = Number.isFinite(savedBest) ? Math.max(0, savedBest) : 0;
  let muted = read('meteorDashMuted') === '1';
  let objects = [];
  let particles = [];
  let popups = [];
  let travel = 0;
  let nextWave = 22;
  let nextShield = 10;
  let wave = 0;
  let routeLane = 2;
  let trailTimer = 0;
  let shieldBreakTimer = 0;
  let crashTimer = 0;

  function read(key) {
    try { return window.localStorage.getItem(key); }
    catch { return null; }
  }

  function save(key, value) {
    try { window.localStorage.setItem(key, value); }
    catch { /* Keep the session playable when storage is unavailable. */ }
  }

  function unlockAudio() {
    if (muted) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!audio) {
        audio = new Audio();
        soundOutput = audio.createGain();
        soundOutput.connect(audio.destination);
      }
      soundOutput.gain.value = 1;
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* Sound is optional. */ }
  }

  function playSound(name) {
    if (muted || !audio || audio.state === 'closed') return;
    for (const [frequency, delay, duration, type = 'sine', endFrequency = frequency] of tones[name]) {
      const start = audio.currentTime + delay;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
      gain.gain.setValueAtTime(.001, start);
      gain.gain.linearRampToValueAtTime(.095, start + .016);
      gain.gain.exponentialRampToValueAtTime(.001, start + duration);
      oscillator.connect(gain);
      gain.connect(soundOutput);
      oscillator.start(start);
      oscillator.stop(start + duration);
    }
  }

  function updateSoundButton() {
    muteButton.setAttribute('aria-pressed', String(muted));
    muteButton.title = muted ? 'Unmute sound' : 'Mute sound';
    soundLabel.textContent = muted ? 'Off' : 'On';
  }

  function setZone(index) {
    zone = index;
    flightHud.dataset.zone = zone;
    zoneName.textContent = ZONES[zone].name;
    zoneMarkers.forEach((marker, i) => marker.classList.toggle('active', i <= zone));
  }

  function showShield(message = '', broken = false) {
    shieldStatus.textContent = message;
    shieldStatus.classList.toggle('broken', broken);
  }

  function addScore(points) {
    score += points;
    scoreEl.textContent = score;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!rect.width || !rect.height) return;
    const pixelWidth = Math.round(rect.width * dpr);
    const pixelHeight = Math.round(rect.height * dpr);
    const nextScale = rect.width / WIDTH;
    const nextHeight = rect.height / nextScale;
    if (nextHeight === height && nextScale === scale && canvas.width === pixelWidth && canvas.height === pixelHeight) return;
    const previousHeight = height;
    scale = nextScale;
    height = nextHeight;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / height, 0, 0);
    const shipY = height - clamp(height * .135, 44, 71);
    if (state === 'running' && previousHeight) {
      const shift = shipY - ship.y;
      for (const item of [...objects, ...particles, ...popups]) item.y += shift;
      nextWave -= shift;
    }
    ship.y = shipY;
    backgrounds = ZONES.map((_, index) => makeBackground(index));
    draw();
  }

  function start() {
    if (state !== 'ready' && state !== 'over') return;
    unlockAudio();
    playSound('launch');
    clearInput();
    Object.assign(ship, { x: WIDTH / 2, velocity: 0, angle: 0, shield: false });
    objects = [];
    particles = [];
    popups = [];
    elapsed = 0;
    travel = 0;
    nextWave = 22;
    nextShield = 10;
    wave = 0;
    routeLane = 2;
    trailTimer = 0;
    shieldBreakTimer = 0;
    zoneFade = 1;
    accumulator = 0;
    score = 0;
    scoreEl.textContent = score;
    setZone(0);
    showShield();
    startScreen.hidden = true;
    gameOverScreen.hidden = true;
    state = 'running';
    canvas.focus({ preventScroll: true });
    lastFrame = performance.now();
    if (frameId === null) frameId = requestAnimationFrame(loop);
  }

  function spawnWave() {
    // Each row leaves the route and one neighboring lane open. The route moves
    // at most 60 units from the previous row, including at zone transitions.
    if (wave) routeLane = clamp(routeLane + Math.floor(random(-1, 2)), 1, 4);
    const gap = Math.min(routeLane, routeLane + (wave % 2 ? -1 : 1));
    const left = LANES.slice(0, gap);
    const right = LANES.slice(gap + 2);
    const available = [...left, ...right];
    let pattern;
    if (zone === 0) {
      const first = Math.floor(random(0, available.length));
      pattern = elapsed > 7 && wave % 3 === 2
        ? [available[first], available[(first + 2) % available.length]]
        : [available[first]];
    } else if (zone === 1) {
      const bank = wave % 2 ? left : right;
      const oppositeBank = wave % 2 ? right : left;
      pattern = (bank.length >= 2 ? bank : oppositeBank).slice(0, elapsed < 32 ? 2 : 3);
    } else {
      pattern = wave % 3 === 0 ? available : available.filter((_, i) => i % 2 === wave % 2);
    }
    for (const x of pattern) {
      objects.push({ kind: 'meteor', x, y: -27, radius: random(16, METEOR_RADIUS), spin: random(0, TAU) });
    }
    if (elapsed >= nextShield && !ship.shield) {
      objects.push({ kind: 'shield', x: LANES[routeLane], y: -27, radius: 13, spin: 0 });
      nextShield = elapsed + random(13, 20);
    } else if (wave % 3 !== 1) {
      const x = wave ? LANES[routeLane] : WIDTH / 2;
      objects.push({ kind: 'star', x, y: -27, radius: 12, spin: 0 });
    }
    wave++;
  }

  function moveShip(dt) {
    const direction = Number(keys.has('ArrowRight') || buttons.has(1)) - Number(keys.has('ArrowLeft') || buttons.has(-1));
    if (drag) {
      const distance = drag.target - ship.x;
      ship.velocity = clamp(distance * 23, -SHIP_SPEED * 1.4, SHIP_SPEED * 1.4);
    } else {
      ship.velocity = mix(ship.velocity, direction * SHIP_SPEED, 1 - Math.exp(-27 * dt));
    }
    const target = ship.x + ship.velocity * dt;
    ship.x = clamp(target, SHIP_MARGIN, WIDTH - SHIP_MARGIN);
    if (ship.x !== target) ship.velocity = 0;
    ship.angle = mix(ship.angle, .18 * ship.velocity / SHIP_SPEED, 1 - Math.exp(-16 * dt));
  }

  function touchesShip(item) {
    const dx = item.x - ship.x;
    const dy = item.y - ship.y;
    const radius = item.radius;
    if (Math.abs(dx) > 29 + radius || Math.abs(dy) > 30 + radius) return false;
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    const x = dx * cos + dy * sin;
    const y = dy * cos - dx * sin;
    let inside = false;
    for (let i = 0; i < HULL.length; i++) {
      const [ax, ay] = HULL[i];
      const [bx, by] = HULL[(i + 1) % HULL.length];
      const vx = bx - ax;
      const vy = by - ay;
      const t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1);
      if ((x - ax - t * vx) ** 2 + (y - ay - t * vy) ** 2 <= radius ** 2) return true;
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * vx / vy) inside = !inside;
    }
    return inside;
  }

  function burst(x, y, palette, count, speed, sparkle = false) {
    const total = reducedMotion.matches ? Math.ceil(count / 3) : count;
    for (let i = 0; i < total; i++) {
      const angle = random(0, TAU);
      const magnitude = random(.3, 1) * speed;
      const life = random(.22, .52);
      particles.push({
        x, y, dx: Math.cos(angle) * magnitude, dy: Math.sin(angle) * magnitude,
        size: random(1, 3.4), life, max: life, color: palette[i % palette.length], sparkle,
      });
    }
  }

  function finishFlight() {
    state = 'crashing';
    crashTimer = CRASH_TIME;
    clearInput();
    showShield();
    burst(ship.x, ship.y, ['#fff4cb', '#ffbf67', '#ff885d', '#90ddff'], 36, 165);
    playSound('crash');
    const newRecord = score > best;
    if (newRecord) {
      best = score;
      save('meteorDashBest', best);
      bestEl.textContent = best;
    }
    resultTitle.textContent = newRecord ? 'New personal best' : 'Flight complete';
    gameOverScreen.classList.toggle('record', newRecord);
    document.querySelector('#finalScore').textContent = score;
    document.querySelector('#finalBest').textContent = best;
    document.querySelector('#finalZone').textContent = ZONES[zone].name;
  }

  function updateFlight(dt) {
    elapsed += dt;
    if (zone < ZONES.length - 1 && elapsed >= ZONES[zone + 1].starts) {
      setZone(zone + 1);
      zoneFade = reducedMotion.matches ? 1 : 0;
    }
    zoneFade = Math.min(1, zoneFade + dt * .85);

    const progress = clamp(elapsed / 78, 0, 1);
    const speed = mix(152, 316, progress) * clamp(height / 410, .56, 1);
    travel += speed * dt;
    moveShip(dt);
    if (travel >= nextWave) {
      spawnWave();
      // The ship and meteor can overlap at most 52 units on either side of a row.
      // Even at 316 units/s, 216 units between rows leaves 0.35s to move 60 units.
      nextWave = travel + mix(252, 216, progress);
    }

    if (shieldBreakTimer > 0) {
      shieldBreakTimer = Math.max(0, shieldBreakTimer - dt);
      if (!shieldBreakTimer) showShield();
    }

    trailTimer -= dt;
    if (trailTimer <= 0) {
      trailTimer = reducedMotion.matches ? .065 : .023;
      const life = random(.17, .28);
      particles.push({
        x: ship.x - 27 * Math.sin(ship.angle) + random(-2, 2), y: ship.y + 27 * Math.cos(ship.angle),
        dx: random(-12, 12) - ship.velocity * .12, dy: random(53, 94),
        size: random(1.2, 3), life, max: life, color: Math.random() < .6 ? '#ffc06b' : '#77d9ff',
      });
    }

    for (const item of objects) {
      item.y += speed * dt;
      item.spin += (item.kind === 'meteor' ? .54 : 1.7) * dt;
    }

    // Resolve impacts before scoring. A lethal hit ends this simulation step.
    for (const item of objects) {
      if (item.kind !== 'meteor' || !touchesShip(item)) continue;
      if (!ship.shield) {
        finishFlight();
        return;
      }
      ship.shield = false;
      item.removed = true;
      shieldBreakTimer = SHIELD_NOTICE_TIME;
      nextShield = Math.max(nextShield, elapsed + 7);
      showShield('Shield broken', true);
      burst(item.x, item.y, ['#aafff3', '#49ebde', '#fff0bc'], 23, 118);
      playSound('break');
    }
    for (const item of objects) {
      if (item.removed) continue;
      if (item.kind !== 'meteor' && touchesShip(item)) {
        item.removed = true;
        if (item.kind === 'star') {
          addScore(10);
          burst(item.x, item.y, ['#fff7c9', '#ffd45d', '#fff'], 13, 89, true);
          popups.push({ x: clamp(item.x, 22, WIDTH - 22), y: item.y - 15, life: .74 });
          playSound('star');
        } else {
          ship.shield = true;
          shieldBreakTimer = 0;
          showShield('Shield ready');
          burst(item.x, item.y, ['#aafff3', '#49ebde', '#fff'], 14, 80);
          playSound('shield');
        }
      } else if (item.y - item.radius > height) {
        item.removed = true;
        if (item.kind === 'meteor') addScore(1);
      }
    }
    objects = objects.filter(item => !item.removed);
  }

  function updateEffects(dt) {
    for (const particle of particles) {
      particle.x += particle.dx * dt;
      particle.y += particle.dy * dt;
      particle.life -= dt;
    }
    for (const popup of popups) {
      popup.y -= (reducedMotion.matches ? 6 : 27) * dt;
      popup.life -= dt;
    }
    particles = particles.filter(particle => particle.life > 0);
    popups = popups.filter(popup => popup.life > 0);
  }

  function loop(now) {
    frameId = null;
    accumulator += clamp((now - lastFrame) / 1000, 0, .08);
    lastFrame = now;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (state === 'running') updateFlight(STEP);
      if (state === 'crashing') {
        crashTimer -= STEP;
        if (crashTimer <= 0) {
          state = 'over';
          gameOverScreen.hidden = false;
          againButton.focus({ preventScroll: true });
          break;
        }
      }
      updateEffects(STEP);
    }
    draw();
    if (state === 'running' || state === 'crashing') frameId = requestAnimationFrame(loop);
  }

  function path(context, points) {
    context.beginPath();
    context.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) context.lineTo(...points[i]);
    context.closePath();
  }

  function glow(context, x, y, radius, color) {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'transparent');
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function makeBackground(index) {
    const layer = document.createElement('canvas');
    layer.width = WIDTH * 2;
    layer.height = Math.ceil(height * 2);
    const c = layer.getContext('2d');
    c.scale(2, 2);
    const gradient = c.createLinearGradient(0, 0, WIDTH * .3, height);
    ZONES[index].colors.forEach((color, i) => gradient.addColorStop(i / 2, color));
    c.fillStyle = gradient;
    c.fillRect(0, 0, WIDTH, height);

    glow(c, 67, height * .31, 172, ['#2158a68a', '#86395e6e', '#493bb689'][index]);
    glow(c, 294, height * .66, 158, ['#287ba275', '#a2594148', '#294eb57b'][index]);
    let seed = 135 + index * 43;
    const skyRandom = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 138; i++) {
      const x = skyRandom() * WIDTH;
      const y = skyRandom() * height;
      const brightness = skyRandom();
      c.fillStyle = brightness > .91 ? '#d1e8ffae' : '#91b4ed62';
      const size = brightness > .91 ? 1.9 : .55 + brightness * .68;
      c.fillRect(x, y, size, size);
      if (brightness > .98) {
        c.fillStyle = '#bed7f660';
        c.fillRect(x - 2, y + .55, size + 4, .6);
        c.fillRect(x + .55, y - 2, .6, size + 4);
      }
    }
    if (index === 0) {
      drawEarth(c);
    } else if (index === 1) {
      c.save();
      c.translate(268, height * .65);
      c.rotate(-.44);
      for (let i = 0; i < 115; i++) {
        const x = mix(-280, 140, skyRandom());
        const y = (skyRandom() - .5) * (18 + Math.abs(x) * .54);
        const size = mix(.6, 4, skyRandom() ** 3);
        c.fillStyle = ['#c88c8b5f', '#96698566', '#e8a89c75'][i % 3];
        path(c, [[x - size, y], [x, y - size], [x + size, y - size * .3], [x + size * .6, y + size]]);
        c.fill();
      }
      c.restore();
    } else {
      c.save();
      c.translate(260, height * .35);
      c.rotate(-.42);
      c.scale(1.7, .46);
      glow(c, 0, 0, 100, '#a488ff76');
      glow(c, -19, 9, 72, '#3d73ee68');
      c.restore();
    }
    return layer;
  }

  function drawEarth(c) {
    const x = 284;
    const y = height + 91;
    const radius = 221;
    glow(c, x, y, radius * 1.22, '#56c9ffbd');
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.arc(0, 0, radius, 0, TAU);
    const ocean = c.createLinearGradient(-140, -radius, 40, 0);
    ocean.addColorStop(0, '#96eaff');
    ocean.addColorStop(.12, '#438dc7');
    ocean.addColorStop(.46, '#225788');
    ocean.addColorStop(1, '#13234c');
    c.fillStyle = ocean;
    c.fill();
    c.strokeStyle = '#90e2ffbd';
    c.lineWidth = 1.4;
    c.stroke();
    c.clip();

    for (const outline of [
      [[-201, -156], [-158, -193], [-115, -198], [-84, -181], [-62, -181], [-46, -170], [-51, -158], [-83, -152], [-96, -139], [-79, -126], [-95, -124], [-117, -137], [-136, -139], [-155, -127], [-182, -131]],
      [[-89, -118], [-68, -121], [-42, -107], [-27, -101], [-29, -88], [-48, -68], [-52, -49], [-66, -25], [-75, -53], [-78, -82], [-92, -98]],
      [[28, -226], [77, -222], [92, -204], [114, -205], [142, -193], [149, -171], [132, -158], [108, -165], [84, -151], [73, -159], [61, -185], [44, -198]],
      [[84, -142], [110, -147], [129, -139], [143, -125], [135, -112], [132, -92], [113, -73], [104, -76], [103, -99], [81, -117]],
    ]) {
      c.fillStyle = '#78d7bc60';
      path(c, outline);
      c.fill();
    }
    c.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const row = -211 + i * 20;
      const offset = i % 2 ? 76 : 0;
      c.beginPath();
      c.moveTo(-195 + offset, row + 22);
      c.bezierCurveTo(-131 + offset, row - 15, -104 + offset, row + 8, -27 + offset, row - 12);
      c.strokeStyle = i % 2 ? '#bef3ff3e' : '#d3f7ff58';
      c.lineWidth = 1 + (i % 3) * 1.25;
      c.stroke();
    }
    c.restore();
  }

  function drawShip(x, y, angle, size = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    if (ship.shield && state === 'running') {
      ctx.save();
      ctx.shadowColor = '#5effe6';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#7cffee';
      ctx.fillStyle = '#36e9de28';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, -2, 27, 35, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    glow(ctx, 0, 28, 23, '#ff9b555e');
    ctx.fillStyle = '#ff965b';
    path(ctx, [[-6, 20], [6, 20], [4, 29], [0, 35], [-4, 29]]);
    ctx.fill();
    ctx.fillStyle = '#fff2ad';
    path(ctx, [[-2.5, 21], [2.5, 21], [0, 29]]);
    ctx.fill();

    const metal = ctx.createLinearGradient(-17, -12, 18, 12);
    metal.addColorStop(0, '#92acd7');
    metal.addColorStop(.42, '#f6fbff');
    metal.addColorStop(1, '#a7c1e7');
    path(ctx, HULL);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.strokeStyle = '#e2f2ff';
    ctx.lineWidth = .65;
    ctx.stroke();
    ctx.fillStyle = '#ef776b';
    for (const side of [-1, 1]) {
      path(ctx, [[side * 14, 5], [side * 19.6, 13.2], [side * 19.6, 19.5], [side * 11, 16.7]]);
      ctx.fill();
    }
    ctx.fillStyle = '#213757';
    ctx.beginPath();
    ctx.ellipse(0, -7, 7.6, 9, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#63d8ef';
    ctx.beginPath();
    ctx.ellipse(0, -7.5, 5.4, 6.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#d2faff';
    ctx.beginPath();
    ctx.ellipse(-1.8, -10, 2.1, 2.8, -.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#63799f';
    ctx.fillRect(-6, 15, 12, 2);
    ctx.restore();
  }

  function drawObject(item) {
    const { kind, x, y, radius, spin } = item;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'meteor') {
      ctx.rotate(spin);
      const rock = ctx.createRadialGradient(-radius * .38, -radius * .47, 1, 0, 0, radius);
      rock.addColorStop(0, '#d09286');
      rock.addColorStop(.63, '#a45b66');
      rock.addColorStop(1, '#613950');
      ctx.fillStyle = rock;
      ctx.strokeStyle = '#de9385';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.fill();
      ctx.stroke();
      for (const [ox, oy, size] of [[-.33, -.17, .25], [.33, .27, .19], [.28, -.45, .14]]) {
        ctx.fillStyle = '#643b5644';
        ctx.strokeStyle = '#60354978';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(radius * ox, radius * oy, radius * size, radius * size * .87, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 'star') {
      glow(ctx, 0, 0, 26, '#ffc65583');
      ctx.rotate(Math.sin(spin) * .24);
      const points = Array.from({ length: 10 }, (_, index) => {
        const angle = -Math.PI / 2 + index * Math.PI / 5;
        const length = index % 2 ? radius * .48 : radius;
        return [Math.cos(angle) * length, Math.sin(angle) * length];
      });
      path(ctx, points);
      ctx.fillStyle = '#ffdd70';
      ctx.fill();
      ctx.strokeStyle = '#fff3b7';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else {
      glow(ctx, 0, 0, 29, '#4fffe2ab');
      path(ctx, [[0, -12], [11, -7], [8, 5], [0, 12], [-8, 5], [-11, -7]]);
      ctx.fillStyle = '#178c91';
      ctx.fill();
      ctx.strokeStyle = '#aafff2';
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.fillStyle = '#cafff5';
      path(ctx, [[0, -6], [1.5, -1.5], [6, 0], [1.5, 1.5], [0, 6], [-1.5, 1.5], [-6, 0], [-1.5, -1.5]]);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEffects() {
    for (const particle of particles) {
      ctx.globalAlpha = particle.life / particle.max;
      ctx.fillStyle = particle.color;
      const size = particle.size * ctx.globalAlpha;
      if (particle.sparkle) {
        ctx.fillRect(particle.x - size, particle.y - .5, size * 2, 1);
        ctx.fillRect(particle.x - .5, particle.y - size, 1, size * 2);
      } else {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size, 0, TAU);
        ctx.fill();
      }
    }
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const popup of popups) {
      ctx.globalAlpha = Math.min(1, popup.life * 3);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#33223b';
      ctx.fillStyle = '#ffedaf';
      ctx.strokeText('+10', popup.x, popup.y);
      ctx.fillText('+10', popup.x, popup.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawImpactRing(progress, startRadius, color) {
    if (progress >= 1 || reducedMotion.matches) return;
    ctx.save();
    ctx.globalAlpha = (1 - progress) * .8;
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, startRadius + 32 * progress, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    if (!height || !backgrounds.length) return;
    if (zoneFade < 1) {
      ctx.drawImage(backgrounds[zone - 1], 0, 0, WIDTH, height);
      ctx.globalAlpha = zoneFade;
    }
    ctx.drawImage(backgrounds[zone], 0, 0, WIDTH, height);
    ctx.globalAlpha = 1;
    if (state === 'ready') {
      const y = height * (height < 280 ? .32 : .36);
      glow(ctx, WIDTH / 2, y, 84, '#5ebdff56');
      drawShip(WIDTH / 2, y, .24, clamp(height / 320, .65, 1.68));
    } else {
      objects.forEach(drawObject);
      drawEffects();
      if (state === 'running') {
        drawShip(ship.x, ship.y, ship.angle);
        if (shieldBreakTimer > 0) drawImpactRing((SHIELD_NOTICE_TIME - shieldBreakTimer) / .32, 29, '#8affe8');
      } else if (state === 'crashing') {
        drawImpactRing((CRASH_TIME - crashTimer) / .28, 14, '#ffdd9d');
      }
    }
  }

  function clearInput() {
    keys.clear();
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
    drag = null;
    for (const { element, pointerId } of buttons.values()) {
      element.classList.remove('pressed');
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    }
    buttons.clear();
  }

  canvas.addEventListener('pointerdown', event => {
    if (state !== 'running' || drag || event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, clientX: event.clientX, target: ship.x };
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const delta = (event.clientX - drag.clientX) / scale;
    drag.target = clamp(drag.target + delta, SHIP_MARGIN, WIDTH - SHIP_MARGIN);
    drag.clientX = event.clientX;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (drag?.id === event.pointerId) {
        drag = null;
        ship.velocity = 0;
      }
    });
  }

  function bindButton(id, direction) {
    const button = document.querySelector(id);
    button.addEventListener('pointerdown', event => {
      if (state !== 'running' || event.button !== 0 || buttons.has(direction)) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      buttons.set(direction, { element: button, pointerId: event.pointerId });
      button.classList.add('pressed');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => {
        if (buttons.get(direction)?.pointerId === event.pointerId) {
          buttons.delete(direction);
          button.classList.remove('pressed');
        }
      });
    }
    // Keyboard activation of a focused on-screen button provides a short nudge.
    button.addEventListener('click', event => {
      if (state === 'running' && event.detail === 0 && !drag) ship.velocity = direction * SHIP_SPEED;
    });
  }

  bindButton('#leftButton', -1);
  bindButton('#rightButton', 1);
  document.addEventListener('keydown', event => {
    if (state !== 'running' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    keys.add(event.key);
  });
  document.addEventListener('keyup', event => keys.delete(event.key));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInput();
  });
  playButton.addEventListener('click', start);
  againButton.addEventListener('click', start);
  muteButton.addEventListener('click', () => {
    muted = !muted;
    save('meteorDashMuted', muted ? 1 : 0);
    updateSoundButton();
    if (muted) {
      if (soundOutput) soundOutput.gain.value = 0;
    } else {
      unlockAudio();
      playSound('launch');
    }
  });
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  bestEl.textContent = best;
  updateSoundButton();
  setZone(0);
  resize();
})();
