'use strict';
// ================= setup =================
const cvs = document.getElementById('game'), ctx = cvs.getContext('2d'), stage = document.getElementById('stage');
const VW = 1280, VH = 720, TAU = Math.PI * 2;
const LANES = [452, 512, 572], ROAD_TOP = 410, ROAD_BOT = 612, PX = 300;
const RACE_LEN = 22000, BASE_SPEED = 360, BOOST_SPEED = 640, GRAV = 1500, JUMP_V = 600;
const RAINBOW = ['#ff5e7e', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa'];

function resize() {
  const s = Math.min(innerWidth / VW, innerHeight / VH);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  stage.style.width = VW * s + 'px';
  stage.style.height = VH * s + 'px';
  stage.style.fontSize = Math.max(16 * s, 9) + 'px';
  cvs.width = Math.round(VW * s * dpr);
  cvs.height = Math.round(VH * s * dpr);
  ctx.setTransform(cvs.width / VW, 0, 0, cvs.height / VH, 0, 0);
}
addEventListener('resize', resize);
resize();

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mod = (a, n) => ((a % n) + n) % n;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ord = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

// ================= audio =================
let AC = null, muted = false;
function initAudio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
}
function tone(f, d, type, v, f2, delay) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(v || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  o.connect(g); g.connect(AC.destination);
  o.start(t0); o.stop(t0 + d + 0.03);
}
function noise(d, v, freq) {
  if (!AC || muted) return;
  const len = Math.floor(AC.sampleRate * d), buf = AC.createBuffer(1, len, AC.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq || 1000; g.gain.value = v || 0.2;
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start();
}
const SFX = {
  shoot() { tone(880, 0.09, 'sine', 0.1, 330); },
  splat() { noise(0.18, 0.3, 1400); tone(220, 0.12, 'triangle', 0.1, 90); },
  crack() { noise(0.08, 0.25, 2500); },
  bump() { tone(140, 0.3, 'square', 0.08, 55); noise(0.2, 0.2, 500); },
  baa() { tone(520, 0.14, 'sawtooth', 0.05, 470); tone(500, 0.35, 'sawtooth', 0.05, 420, 0.12); },
  jump() { tone(380, 0.18, 'sine', 0.1, 820); },
  boost() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'triangle', 0.1, null, i * 0.06)); },
  beep() { tone(620, 0.15, 'square', 0.06); },
  go() { tone(940, 0.45, 'square', 0.07); },
  sneeze() { tone(700, 0.08, 'sawtooth', 0.07, 900); noise(0.35, 0.3, 3000); },
  gold() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.16, 'sine', 0.1, null, i * 0.05)); },
  splash() { noise(0.25, 0.2, 2000); },
  bonus() { tone(660, 0.1, 'triangle', 0.08); tone(990, 0.15, 'triangle', 0.08, null, 0.08); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.1, null, i * 0.13)); }
};

// ================= game data =================
const FRUIT = {
  apple:      { pts: 10,  r: 22, hp: 1, life: 3.2, w: 30, color: '#ff4747' },
  banana:     { pts: 15,  r: 22, hp: 1, life: 1.5, w: 18, color: '#ffd43b' },
  strawberry: { pts: 20,  r: 18, hp: 1, life: 3.0, w: 16, color: '#ff3b5c' },
  melon:      { pts: 30,  r: 30, hp: 2, life: 3.8, w: 12, color: '#ff6b7a' },
  golden:     { pts: 100, r: 24, hp: 1, life: 2.4, w: 4,  color: '#ffd43b' },
  chili:      { pts: -20, r: 20, hp: 1, life: 3.0, w: 12, color: '#e0221b' }
};
const FRUIT_TOTAL = Object.values(FRUIT).reduce((a, f) => a + f.w, 0);
function pickFruit() {
  let r = Math.random() * FRUIT_TOTAL;
  for (const k in FRUIT) { r -= FRUIT[k].w; if (r <= 0) return k; }
  return 'apple';
}

let state = 'menu';
let player, rivals, fruits, balls, obstacles, particles, floaters;
let camX = 0, t = 0, score = 0, combo = 0, bestCombo = 0, meter = 0, boostT = 0, fruitsHit = 0;
let countdown = 0, lastBeep = 0, goT = 0, raceTime = 0, shootCd = 0, shake = 0;
let nextFruitX = 0, nextObsX = 0, sheepSince = 0, finalPlace = 1, resultsT = 0;
let banner = null, sheepWarned = false, isTouch = false;
let aim = { x: 900, y: 330 };
const shootPointers = new Set();
const keys = { f: false };

function newHorse(o) {
  return Object.assign({ x: 0, lane: 1, y: LANES[1], speed: 0, z: 0, vz: 0, phase: Math.random() * 6 }, o);
}
function reset() {
  player = newHorse({ stumble: 0, inv: 0, mouth: 0, sneeze: 0 });
  rivals = [
    newHorse({ name: 'Piggy', rider: 'pig', body: '#ffffff', mane: '#222222', stripes: true, color: '#495057', lane: 0, y: LANES[0], x: 10, base: 346, seed: 1, laneT: rand(3, 6) }),
    newHorse({ name: 'Froggo', rider: 'frog', body: '#b9824f', mane: '#5a3a1e', color: '#2f9e44', lane: 2, y: LANES[2], x: 0, base: 354, seed: 2, laneT: rand(3, 6) }),
    newHorse({ name: 'Ducky', rider: 'duck', body: '#8cc0ff', mane: '#2b4f9e', color: '#1c7ed6', lane: 1, y: LANES[1], x: -110, base: 362, seed: 3, laneT: rand(3, 6) })
  ];
  fruits = []; balls = []; obstacles = []; particles = []; floaters = [];
  score = 0; combo = 0; bestCombo = 0; meter = 0; boostT = 0; fruitsHit = 0;
  raceTime = 0; shootCd = 0; shake = 0; goT = 0;
  nextFruitX = 700; nextObsX = 1500; sheepSince = 1; banner = null; sheepWarned = false;
  camX = player.x - PX;
}
reset();

// ================= helpers =================
function horseBodyY(h) { const bob = h.z > 2 ? 0 : Math.abs(Math.sin(h.phase)) * 4; return h.y - 60 - h.z - bob; }
function capyPos() { const by = horseBodyY(player); return { x: PX - 6, y: by - 34 }; }
function capyHeadAngle() {
  const c = capyPos();
  const a = Math.atan2(aim.y - (c.y - 8), aim.x - (c.x + 14));
  return clamp(a, -0.9, 0.7) * 0.6;
}
function capyMouth() {
  const c = capyPos(), ang = capyHeadAngle();
  const px = c.x + 14, py = c.y - 8, lx = 30, ly = 2, co = Math.cos(ang), si = Math.sin(ang);
  return { x: px + lx * co - ly * si, y: py + lx * si + ly * co };
}
function fruitCenter(f) { return { x: f.x, y: f.y - 6 - 30 * f.s }; }
function floater(x, y, text, color, size) { floaters.push({ x, y, text, color: color || '#fff', size: size || 30, life: 1.2 }); }
function showBanner(text, dur) { banner = { text, t: dur || 2 }; }
function burst(x, y, color, n, spd, grav, size) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spd * 0.3, g: grav, life: rand(0.4, 0.8), max: 0.8, size: rand(size * 0.5, size), color });
  }
}
function breakCombo() {
  if (combo >= 3) floater(player.x + 60, horseBodyY(player) - 110, 'Combo lost', '#ffe3ec', 22);
  combo = 0;
}

// ================= actions =================
function changeLane(d) { if (state !== 'race') return; player.lane = clamp(player.lane + d, 0, 2); }
function jump() {
  if (state !== 'race' || player.z > 0) return;
  player.vz = JUMP_V; player.z = 0.01; SFX.jump();
}
function shoot() {
  shootCd = 0.17;
  const m = capyMouth();
  let dx = aim.x - m.x, dy = aim.y - m.y;
  const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  if (L < 30) { dx = 1; dy = 0; }
  balls.push({ x: camX + m.x, y: m.y, vx: dx * 950 + player.speed, vy: dy * 950, life: 1.5 });
  player.mouth = 0.12; SFX.shoot();
}
function stumble(msg) {
  player.stumble = 0.9; player.inv = 1.6; player.speed *= 0.5; shake = 12;
  breakCombo(); SFX.bump();
  floater(player.x + 40, horseBodyY(player) - 100, msg, '#ff6b6b', 34);
}
function scatterSheep(o) {
  for (const s of o.sheep) { s.scared = 1.4; s.vx = rand(80, 220) * (Math.random() < 0.5 ? -1 : 1); s.vy = rand(-110, 110); s.dir = Math.sign(s.vx); }
  SFX.baa();
}
function hitFruit(f, c) {
  const def = FRUIT[f.type];
  f.hp--;
  if (f.hp > 0) { f.crack = true; burst(c.x, c.y, '#2f9e44', 6, 200, 600, 6); SFX.crack(); floater(c.x - 30, c.y - 10, 'Crack!', '#fff', 22); floaters[floaters.length - 1].life = 0.5; return; }
  f.hit = true; f.state = 'gone';
  burst(c.x, c.y, def.color, 16, 320, 700, 9);
  burst(c.x, c.y, '#ff8fd0', 6, 200, 500, 6);
  particles.push({ x: c.x, y: c.y, vx: 0, vy: 0, g: 0, life: 0.3, max: 0.3, size: 40, color: '#ffffff', ring: true });
  if (f.type === 'chili') {
    score = Math.max(0, score - 20); combo = 0; meter = Math.max(0, meter - 0.15);
    player.speed *= 0.55; player.sneeze = 0.7; shake = 6;
    SFX.sneeze(); floater(c.x, c.y - 30, 'ACHOO! -20', '#ff4d4d', 34);
    return;
  }
  combo++; bestCombo = Math.max(bestCombo, combo); fruitsHit++;
  const mult = Math.min(5, 1 + Math.floor((combo - 1) / 4));
  const pts = def.pts * mult; score += pts;
  floater(c.x, c.y - 30, '+' + pts + (mult > 1 ? '  x' + mult : ''), f.type === 'golden' ? '#ffe066' : '#ffffff', f.type === 'golden' ? 40 : 30);
  if (f.type === 'golden') SFX.gold(); else SFX.splat();
  meter += f.type === 'golden' ? 0.4 : 0.085;
  if (meter >= 1) {
    meter = 0; boostT = 4; SFX.boost(); shake = 5;
    showBanner('🌈 RAINBOW DASH! 🌈', 1.6);
  }
}

// ================= spawning =================
function spawn() {
  while (nextFruitX < camX + VW + 250 && nextFruitX < RACE_LEN - 200) {
    const type = pickFruit();
    const up = Math.random() < 0.62;
    const y = up ? rand(322, 378) : rand(662, 700);
    const n = type === 'strawberry' ? 3 : 1;
    for (let i = 0; i < n; i++) {
      fruits.push({ type, x: nextFruitX + i * 60, y, up, hp: FRUIT[type].hp, state: 'wait', s: 0, tt: 0, life: FRUIT[type].life * rand(0.9, 1.15), hit: false, crack: false });
    }
    nextFruitX += rand(240, 440) + (n - 1) * 60;
  }
  while (nextObsX < camX + VW + 300 && nextObsX < RACE_LEN - 600) {
    const prog = nextObsX / RACE_LEN, r = Math.random();
    if (sheepSince >= 2 || r < 0.35) {
      const sheep = [];
      const n = 6 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        sheep.push({ dx: rand(-48, 48), y: ROAD_TOP + 18 + (i / (n - 1)) * (ROAD_BOT - ROAD_TOP - 26) + rand(-8, 8), ph: rand(0, 6), dir: Math.random() < 0.5 ? -1 : 1, scared: 0, vx: 0, vy: 0, hop: 0 });
      }
      obstacles.push({ type: 'sheep', x: nextObsX, w: 120, sheep });
      sheepSince = 0;
    } else if (r < 0.78) {
      const lane = Math.floor(Math.random() * 3);
      obstacles.push({ type: 'rock', x: nextObsX, lane, w: 46 });
      if (prog > 0.35 && Math.random() < 0.45) obstacles.push({ type: 'rock', x: nextObsX + rand(-20, 20), lane: (lane + 1 + Math.floor(Math.random() * 2)) % 3, w: 46 });
      sheepSince++;
    } else {
      obstacles.push({ type: 'puddle', x: nextObsX, lane: Math.floor(Math.random() * 3), w: 100 });
      sheepSince++;
    }
    nextObsX += rand(700, 1150) * (1 - 0.3 * prog);
  }
}

// ================= update =================
function updatePlayer(dt) {
  const p = player, ctrl = state === 'race';
  let target = BASE_SPEED;
  if (boostT > 0) { boostT -= dt; target = BOOST_SPEED; }
  if (p.stumble > 0) { p.stumble -= dt; target = 150; }
  if (!ctrl) target = 0;
  const rate = target < p.speed ? (ctrl ? 4 : 1.2) : 1.6;
  p.speed += (target - p.speed) * Math.min(1, dt * rate);
  p.x += p.speed * dt;
  p.phase += dt * (p.speed / 26 + 1.5);
  p.y += (LANES[p.lane] - p.y) * Math.min(1, dt * 10);
  if (p.z > 0) {
    p.vz -= GRAV * dt; p.z += p.vz * dt;
    if (p.z <= 0) { p.z = 0; p.vz = 0; burst(p.x, p.y, '#d9b98a', 6, 120, 200, 7); }
  }
  p.inv = Math.max(0, p.inv - dt);
  p.mouth = Math.max(0, p.mouth - dt);
  p.sneeze = Math.max(0, p.sneeze - dt);
  shootCd -= dt;
  if (ctrl && (shootPointers.size > 0 || keys.f) && shootCd <= 0) shoot();
  if (boostT > 0) {
    const by = horseBodyY(p);
    for (let i = 0; i < 2; i++) particles.push({ x: p.x - 50, y: by + rand(-18, 18), vx: 0, vy: 0, g: 0, life: 0.6, max: 0.6, size: 11, color: RAINBOW[Math.floor(Math.random() * 6)] });
  } else if (p.z === 0 && p.speed > 100 && Math.random() < dt * 14) {
    particles.push({ x: p.x - 25, y: p.y - 4, vx: -30, vy: -25, g: 0, life: 0.5, max: 0.5, size: 8, color: 'rgba(200,170,120,0.7)' });
  }
  if (ctrl && p.x >= RACE_LEN) finish();
}
function updateRivals(dt) {
  for (const r of rivals) {
    if (state === 'countdown') continue;
    const d = player.x - r.x;
    let target = r.base + Math.sin(t * 0.7 + r.seed * 2) * 25 + clamp(d * 0.04, -60, 80);
    r.speed += (target - r.speed) * Math.min(1, dt * 1.5);
    r.x += r.speed * dt;
    r.phase += dt * (r.speed / 26 + 1.5);
    r.laneT -= dt;
    if (r.laneT <= 0) { r.laneT = rand(3, 7); r.lane = clamp(r.lane + (Math.random() < 0.5 ? -1 : 1), 0, 2); }
    r.y += (LANES[r.lane] - r.y) * Math.min(1, dt * 6);
    if (r.z > 0) { r.vz -= GRAV * dt; r.z += r.vz * dt; if (r.z <= 0) { r.z = 0; r.vz = 0; } }
    else {
      for (const o of obstacles) {
        if (o.dead) continue;
        const ahead = (o.x - o.w / 2) - r.x;
        if (ahead > 10 && ahead < 55 && (o.type === 'sheep' || o.lane === r.lane)) { r.vz = JUMP_V; r.z = 0.01; break; }
      }
    }
    if (!r.done && r.x >= RACE_LEN) { r.done = true; }
  }
}
function updateFruits(dt) {
  for (const f of fruits) {
    const sx = f.x - camX;
    if (f.state === 'wait' && sx < VW - 110) { f.state = 'up'; f.tt = 0; }
    else if (f.state === 'up') {
      f.s = Math.min(1, f.s + dt * 5); f.tt += dt;
      if (f.tt > f.life) f.state = 'down';
    } else if (f.state === 'down') {
      f.s -= dt * 4;
      if (f.s <= 0) { f.s = 0; f.state = 'gone'; if (!f.hit && f.type !== 'chili' && state === 'race') breakCombo(); }
    }
    if ((f.state === 'up' || f.state === 'down') && sx < -40) {
      f.state = 'gone'; if (!f.hit && f.type !== 'chili' && state === 'race') breakCombo();
    }
  }
  fruits = fruits.filter(f => f.x - camX > -120);
}
function updateBalls(dt) {
  for (const b of balls) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    for (const f of fruits) {
      if (f.hit || (f.state !== 'up' && f.state !== 'down') || f.s < 0.4) continue;
      const c = fruitCenter(f);
      if (Math.hypot(b.x - c.x, b.y - c.y) < FRUIT[f.type].r * f.s + 10) { b.dead = true; hitFruit(f, c); break; }
    }
    const sx = b.x - camX;
    if (sx < -40 || sx > VW + 40 || b.y < -40 || b.y > VH + 40 || b.life <= 0) b.dead = true;
  }
  balls = balls.filter(b => !b.dead);
}
function updateObstacles(dt) {
  const p = player;
  for (const o of obstacles) {
    if (o.type === 'sheep') {
      for (const s of o.sheep) {
        s.ph += dt * (s.scared > 0 ? 14 : 2);
        if (s.scared > 0) {
          s.scared -= dt; s.dx += s.vx * dt; s.y = clamp(s.y + s.vy * dt, ROAD_TOP + 6, ROAD_BOT + 30);
          s.hop = Math.abs(Math.sin(s.scared * 11)) * 16;
        } else { s.hop = 0; s.dx += Math.sin(t * 0.8 + s.ph) * dt * 6; }
      }
      if (!sheepWarned && state === 'race' && o.x - camX < 1050) {
        sheepWarned = true;
        showBanner(isTouch ? '🐑 SHEEP! Tap JUMP!' : '🐑 SHEEP! Press SPACE to jump!', 2.2);
      }
    }
    if (state !== 'race' || o.dead) continue;
    const overlap = Math.abs(p.x - o.x) < o.w / 2 + 25;
    const laneHit = o.type === 'sheep' || Math.abs(p.y - LANES[o.lane]) < 30;
    if (overlap && laneHit && !o.hit) {
      if (o.type === 'puddle') {
        if (p.z < 5) {
          o.hit = true; p.speed *= 0.6; SFX.splash();
          burst(o.x, LANES[o.lane], '#74c0fc', 14, 260, 700, 7);
          floater(p.x + 40, horseBodyY(p) - 100, 'Splash!', '#74c0fc', 30);
        }
      } else if (p.z < 20) {
        if (boostT > 0) {
          o.hit = true;
          if (o.type === 'rock') { o.dead = true; burst(o.x, LANES[o.lane] - 15, '#8a8f98', 14, 300, 800, 8); SFX.bump(); }
          else { scatterSheep(o); floater(o.x, ROAD_TOP - 20, 'BAA!', '#ffffff', 34); }
        } else if (p.inv <= 0) {
          o.hit = true;
          if (o.type === 'rock') stumble('Ouch!');
          else { stumble('BAA!'); scatterSheep(o); }
        }
      }
    }
    if (o.type === 'sheep' && !o.hit && !o.cleared && p.x - 25 > o.x + o.w / 2) {
      o.cleared = true; score += 25; meter = Math.min(0.99, meter + 0.05); SFX.bonus();
      floater(p.x + 40, horseBodyY(p) - 110, 'Nice jump! +25', '#ffe066', 30);
    }
  }
  obstacles = obstacles.filter(o => o.x - camX > -250);
}
function updateParticles(dt) {
  for (const q of particles) { q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  particles = particles.filter(q => q.life > 0);
  for (const fl of floaters) { fl.y -= 50 * dt; fl.life -= dt; }
  floaters = floaters.filter(fl => fl.life > 0);
  shake = Math.max(0, shake - dt * 35);
  if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
}
function finish() {
  state = 'finished';
  finalPlace = 1 + rivals.filter(r => r.done).length;
  resultsT = 2.6;
  SFX.fanfare();
  showBanner(finalPlace === 1 ? '🏆 YOU WIN! 🏆' : 'FINISH!', 2.6);
  for (let i = 0; i < 80; i++) particles.push({ x: camX + rand(0, VW), y: rand(-60, 0), vx: rand(-60, 60) + player.speed * 0.5, vy: rand(50, 200), g: 120, life: rand(1.6, 2.6), max: 2.6, size: rand(5, 9), color: RAINBOW[i % 6] });
}
function showResults() {
  state = 'results';
  const stars = finalPlace === 1 ? 3 : finalPlace === 2 ? 2 : 1;
  document.getElementById('resTitle').textContent = finalPlace === 1 ? 'You finished 1st! 🏆' : 'You finished ' + ord(finalPlace) + '!';
  document.getElementById('resStars').innerHTML = '★'.repeat(stars) + '<span class="off">' + '★'.repeat(3 - stars) + '</span>';
  document.getElementById('resScore').textContent = score;
  document.getElementById('resFruits').textContent = fruitsHit;
  document.getElementById('resCombo').textContent = bestCombo;
  document.getElementById('resTime').textContent = raceTime.toFixed(1) + 's';
  let best = 0;
  try { best = +localStorage.getItem('unicornRallyBest') || 0; if (score > best) { localStorage.setItem('unicornRallyBest', score); } } catch (e) {}
  document.getElementById('resBest').textContent = score > best ? '🎉 New high score!' : 'High score: ' + best;
  document.getElementById('results').classList.remove('hidden');
  document.getElementById('touch').classList.add('hidden');
  showHighScoreEntry();
}

// ================= high score list (logic in highscores.js) =================
const PLACE_MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉', 4: '4th' };
function hsStorage() { try { return localStorage; } catch (e) { return null; } }
function renderHighScores(listId, boxId, highlight) {
  const list = HighScores.load(hsStorage());
  const ol = document.getElementById(listId);
  ol.replaceChildren();
  list.forEach((e, i) => {
    const li = document.createElement('li');
    if (i === highlight) li.className = 'me';
    // textContent only: player names are never parsed as HTML
    for (const [cls, text] of [['rk', i + 1 + '.'], ['nm', e.name], ['sc', e.score], ['pl', PLACE_MEDAL[e.place] || '']]) {
      const span = document.createElement('span'); span.className = cls; span.textContent = text; li.appendChild(span);
    }
    ol.appendChild(li);
  });
  document.getElementById(boxId).classList.toggle('hidden', list.length === 0);
}
let pendingScore = null;
function showHighScoreEntry() {
  const form = document.getElementById('hsForm');
  pendingScore = HighScores.qualifies(HighScores.load(hsStorage()), score)
    ? { score, place: finalPlace, date: new Date().toISOString().slice(0, 10) } : null;
  form.classList.toggle('hidden', !pendingScore);
  renderHighScores('resHsList', 'resHs', -1);
  if (pendingScore) {
    const input = document.getElementById('hsName');
    let lastName = ''; try { lastName = localStorage.getItem('unicornRallyLastName') || ''; } catch (err) {}
    input.value = lastName; // remember the last name used, so repeat players just press Enter
    setTimeout(() => { input.focus(); input.select(); }, 50);
  }
}
document.getElementById('hsForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!pendingScore) return;
  const input = document.getElementById('hsName');
  const name = HighScores.sanitizeName(input.value);
  const res = HighScores.add(hsStorage(), { ...pendingScore, name });
  try { localStorage.setItem('unicornRallyLastName', name); } catch (err) {}
  pendingScore = null;
  input.blur();
  document.getElementById('hsForm').classList.add('hidden');
  renderHighScores('resHsList', 'resHs', res.rank);
  renderHighScores('menuHsList', 'menuHs', -1);
  SFX.bonus();
});
renderHighScores('menuHsList', 'menuHs', -1);

function update(dt) {
  t += dt;
  if (state === 'menu') {
    player.speed = 220; player.x += player.speed * dt; player.phase += dt * (player.speed / 26 + 1.5);
    camX = player.x - PX; updateParticles(dt); return;
  }
  if (state === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n !== lastBeep && n > 0) { lastBeep = n; SFX.beep(); }
    if (countdown <= 0) { state = 'race'; SFX.go(); goT = 0.9; showBanner(isTouch ? 'Tap the fruit to shoot!' : 'Click the fruit to shoot!', 2.4); }
    camX = player.x - PX; updateParticles(dt); return;
  }
  if (state === 'race') raceTime += dt;
  goT = Math.max(0, goT - dt);
  updatePlayer(dt);
  updateRivals(dt);
  camX = player.x - PX;
  spawn();
  updateFruits(dt);
  updateBalls(dt);
  updateObstacles(dt);
  updateParticles(dt);
  if (state === 'finished') { resultsT -= dt; if (resultsT <= 0) showResults(); }
}

// ================= drawing: scenery =================
function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, 22 * s, 0, TAU); ctx.arc(x + 26 * s, y - 10 * s, 26 * s, 0, TAU);
  ctx.arc(x + 54 * s, y, 20 * s, 0, TAU); ctx.arc(x + 26 * s, y + 8 * s, 22 * s, 0, TAU);
  ctx.fill();
}
function hillLayer(par, base, amp, col, seed) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 270);
  const off = camX * par;
  for (let x = 0; x <= VW; x += 16) {
    const wx = x + off;
    ctx.lineTo(x, base - (Math.sin(wx * 0.004 + seed) * amp + Math.sin(wx * 0.011 + seed * 2) * amp * 0.4));
  }
  ctx.lineTo(VW, 270); ctx.closePath(); ctx.fill();
}
function drawTuft(x, y, col) {
  ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x - 8, y - 9); ctx.moveTo(x, y); ctx.lineTo(x, y - 12); ctx.moveTo(x + 5, y); ctx.lineTo(x + 8, y - 9); ctx.stroke();
}
function drawFlower(x, y, col) {
  ctx.fillStyle = col;
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3.5, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#fff3bf'; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
}
const FLOWER_COLS = ['#ff8cc6', '#ffffff', '#ffd43b', '#b197fc', '#ff8787'];
function drawScatter(y0, y1, step, seed, grass) {
  const k0 = Math.floor((camX - 40) / step), k1 = Math.floor((camX + VW + 40) / step);
  for (let k = k0; k <= k1; k++) {
    const x = k * step - camX + hash(k + seed) * step * 0.8, y = y0 + hash(k * 1.7 + seed) * (y1 - y0);
    const h = hash(k * 3.1 + seed);
    if (h < 0.28) drawFlower(x, y, FLOWER_COLS[Math.floor(hash(k + 9 + seed) * 5)]);
    else drawTuft(x, y, grass);
  }
}
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, 270);
  sky.addColorStop(0, '#7fd0ff'); sky.addColorStop(1, '#ffe1f0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, 270);
  const sun = ctx.createRadialGradient(1090, 95, 10, 1090, 95, 110);
  sun.addColorStop(0, 'rgba(255,245,170,1)'); sun.addColorStop(0.35, 'rgba(255,230,120,0.9)'); sun.addColorStop(1, 'rgba(255,230,120,0)');
  ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(1090, 95, 110, 0, TAU); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const cx = mod(i * 290 + 60 - camX * 0.06 - t * 8, VW + 320) - 160;
    drawCloud(cx, 45 + (i % 3) * 38, 0.8 + (i % 2) * 0.45);
  }
  hillLayer(0.1, 205, 30, '#bdebab', 1);
  hillLayer(0.22, 238, 22, '#9fdc8a', 3);
  // upper field
  const fg = ctx.createLinearGradient(0, 258, 0, ROAD_TOP);
  fg.addColorStop(0, '#8fd870'); fg.addColorStop(1, '#78c95b');
  ctx.fillStyle = fg; ctx.fillRect(0, 258, VW, ROAD_TOP - 258);
  // fence
  ctx.fillStyle = '#c99462';
  ctx.fillRect(0, 270, VW, 6); ctx.fillRect(0, 288, VW, 6);
  for (let k = Math.floor(camX / 110); k <= Math.floor((camX + VW) / 110) + 1; k++) {
    const x = k * 110 - camX; ctx.fillStyle = '#b07a48'; ctx.fillRect(x, 262, 9, 42);
    ctx.fillStyle = '#d9a874'; ctx.fillRect(x + 1, 262, 3, 42);
  }
  drawScatter(312, 400, 46, 0, '#5fb84a');
}
function drawRoad() {
  ctx.fillStyle = '#e9cf9f'; ctx.fillRect(0, ROAD_TOP, VW, ROAD_BOT - ROAD_TOP);
  ctx.fillStyle = '#d6b47c'; ctx.fillRect(0, ROAD_TOP, VW, 7);
  ctx.fillStyle = '#d9bd8c'; ctx.fillRect(0, ROAD_BOT - 6, VW, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  const off = mod(camX, 90);
  for (const y of [482, 542]) for (let x = -off; x < VW; x += 90) ctx.fillRect(x, y - 2, 44, 4);
  // pebbles
  const k0 = Math.floor(camX / 37), k1 = Math.floor((camX + VW) / 37);
  ctx.fillStyle = 'rgba(160,120,70,0.35)';
  for (let k = k0; k <= k1; k++) {
    const x = k * 37 - camX + hash(k + 50) * 30, y = ROAD_TOP + 12 + hash(k * 2.3 + 50) * (ROAD_BOT - ROAD_TOP - 20);
    ctx.beginPath(); ctx.ellipse(x, y, 3 + hash(k) * 2, 2, 0, 0, TAU); ctx.fill();
  }
  // start & finish lines
  for (const lx of [0, RACE_LEN]) {
    const sx = lx - camX; if (sx < -40 || sx > VW + 40) continue;
    for (let row = 0; row < 13; row++) for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#222' : '#fff';
      ctx.fillRect(sx - 14 + col * 14, ROAD_TOP + row * 15.6, 14, 15.6);
    }
  }
}
function drawFinishArch() {
  const sx = RACE_LEN - camX; if (sx < -120 || sx > VW + 120) return;
  ctx.fillStyle = '#9c6ade';
  ctx.fillRect(sx - 82, 286, 10, ROAD_TOP - 280); ctx.fillRect(sx + 72, 286, 10, ROAD_TOP - 280);
  rrect(sx - 96, 262, 192, 46, 12);
  const g = ctx.createLinearGradient(sx - 96, 0, sx + 96, 0);
  RAINBOW.forEach((c, i) => g.addColorStop(i / 5, c));
  ctx.fillStyle = g; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px "Arial Rounded MT Bold","Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', sx, 286);
}
function drawLowerField() {
  const g = ctx.createLinearGradient(0, ROAD_BOT, 0, VH);
  g.addColorStop(0, '#7fd060'); g.addColorStop(1, '#68bd4b');
  ctx.fillStyle = g; ctx.fillRect(0, ROAD_BOT, VW, VH - ROAD_BOT);
  drawScatter(626, 716, 40, 100, '#4fa83c');
}

// ================= drawing: fruit & bushes =================
function drawBush(x, y) {
  ctx.fillStyle = '#3f9e3f';
  ctx.beginPath(); ctx.arc(x - 16, y - 4, 14, 0, TAU); ctx.arc(x + 16, y - 4, 14, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4cb84c';
  ctx.beginPath(); ctx.arc(x, y - 12, 17, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y, 30, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(x - 5, y - 18, 6, 0, TAU); ctx.fill();
}
const DRAW = {
  apple(f, gold) {
    if (gold) { ctx.shadowColor = '#fff3a0'; ctx.shadowBlur = 24; }
    ctx.fillStyle = gold ? '#ffd43b' : '#ff4747';
    ctx.beginPath(); ctx.ellipse(0, 2, 20, 18, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = gold ? '#f59f00' : '#d62f2f';
    ctx.beginPath(); ctx.ellipse(0, -14, 6, 3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-8, -4, 4, 7, -0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#7a4a1e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(3, -23); ctx.stroke();
    ctx.fillStyle = '#40c057'; ctx.beginPath(); ctx.ellipse(10, -20, 8, 3.5, -0.5, 0, TAU); ctx.fill();
    if (gold) {
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 3; i++) {
        const a = t * 2 + i * 2.1, r = 30;
        star(Math.cos(a) * r, Math.sin(a) * r, 4 + Math.sin(t * 8 + i) * 2);
      }
    }
  },
  golden(f) { DRAW.apple(f, true); },
  banana() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#e6a800'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(0, -16, 24, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(0, -17, 24, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    ctx.fillStyle = '#6b4a1e';
    for (const a of [0.18 * Math.PI, 0.82 * Math.PI]) { ctx.beginPath(); ctx.arc(Math.cos(a) * 24, -16 + Math.sin(a) * 24, 3.5, 0, TAU); ctx.fill(); }
  },
  strawberry() {
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath(); ctx.moveTo(0, 18);
    ctx.bezierCurveTo(-22, 4, -18, -14, 0, -12); ctx.bezierCurveTo(18, -14, 22, 4, 0, 18); ctx.fill();
    ctx.fillStyle = '#fff1a8';
    for (const [x, y] of [[-7, -4], [0, -3], [7, -4], [-4, 5], [4, 5], [0, 11], [-10, 2], [10, 2]]) { ctx.beginPath(); ctx.ellipse(x, y, 1.4, 2, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#37b24d';
    for (let i = 0; i < 5; i++) { const a = -Math.PI + i * Math.PI / 4; ctx.beginPath(); ctx.ellipse(Math.cos(a) * 6, -13 + Math.sin(a) * 2, 6, 2.5, a, 0, TAU); ctx.fill(); }
  },
  melon(f) {
    ctx.fillStyle = '#2f9e44'; ctx.beginPath(); ctx.ellipse(0, 0, 30, 23, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8ce99a'; ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 10, -22 + Math.abs(i) * 3); ctx.quadraticCurveTo(i * 15, 0, i * 10, 22 - Math.abs(i) * 3); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(-12, -9, 7, 4, -0.5, 0, TAU); ctx.fill();
    if (f.crack) {
      ctx.strokeStyle = '#ff6b7a'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-18, -12); ctx.lineTo(-8, -2); ctx.lineTo(-12, 6); ctx.lineTo(2, 10); ctx.lineTo(4, 20); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
  },
  chili() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#e0221b'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.moveTo(-14, -10); ctx.quadraticCurveTo(6, -8, 16, 15); ctx.stroke();
    ctx.strokeStyle = '#ff8a80'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-8, -13); ctx.quadraticCurveTo(6, -12, 12, 2); ctx.stroke();
    ctx.fillStyle = '#2f9e44'; ctx.beginPath(); ctx.ellipse(-16, -11, 6, 6, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2f9e44'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18, -14); ctx.lineTo(-24, -22); ctx.stroke();
    // angry face
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-3, -5, 3.2, 0, TAU); ctx.arc(6, -2, 3.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(-2.5, -4.5, 1.6, 0, TAU); ctx.arc(6.5, -1.5, 1.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(-1, -8); ctx.moveTo(10, -7); ctx.lineTo(4, -6); ctx.stroke();
  }
};
function star(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, rr = i % 2 ? r * 0.35 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
function drawFruit(f) {
  const sx = f.x - camX; if (sx < -80 || sx > VW + 80) return;
  if (f.state !== 'wait' && f.state !== 'gone' && f.s > 0.02) {
    const c = fruitCenter(f);
    ctx.save(); ctx.translate(sx, c.y); ctx.scale(f.s, f.s);
    ctx.rotate(Math.sin(t * (f.type === 'banana' ? 7 : 4) + f.x) * (f.type === 'banana' ? 0.18 : 0.08));
    DRAW[f.type](f);
    ctx.restore();
  }
  drawBush(sx, f.y);
}

// ================= drawing: characters =================
function drawLeg(hx, hy, a, bend, col, hoof) {
  const kx = hx + Math.sin(a) * 24, ky = hy + Math.cos(a) * 24, b = a - bend;
  const fx = kx + Math.sin(b) * 24, fy = ky + Math.cos(b) * 24;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy);
  ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 11; ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 8; ctx.stroke();
  ctx.fillStyle = hoof; ctx.beginPath(); ctx.arc(fx, fy, 5, 0, TAU); ctx.fill();
}
function drawHorse(h, x, o) {
  const z = h.z, ph = h.phase, fy = h.y, air = z > 2;
  const by = horseBodyY(h);
  const sh = 1 - Math.min(z, 150) / 250;
  ctx.fillStyle = 'rgba(60,40,20,0.22)';
  ctx.beginPath(); ctx.ellipse(x + 4, fy + 2, 56 * sh, 10 * sh, 0, 0, TAU); ctx.fill();
  ctx.save();
  if (o.flash) ctx.globalAlpha = 0.45;
  if (o.glow) { ctx.shadowColor = '#ff9de2'; ctx.shadowBlur = 30; }
  // tail
  const tc = o.rainbow ? RAINBOW : [o.mane, shade(o.mane, 30), o.mane];
  ctx.lineCap = 'round';
  tc.forEach((c, i) => {
    const off = (i - (tc.length - 1) / 2) * 4;
    ctx.strokeStyle = c; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x - 40, by - 10 + off * 0.5);
    ctx.quadraticCurveTo(x - 68, by - 26 + off + Math.sin(ph * 0.5) * 6, x - 84, by + 6 + off + Math.sin(ph * 0.5 + 1) * 8);
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
  const dark = shade(o.body.length === 7 ? o.body : '#ffffff', -40);
  const legA = off => air ? [Math.sin(off) > 0 ? 0.7 : -0.5, 1.2] : [Math.sin(ph + off) * 0.75, Math.max(0, Math.sin(ph + off + 1.2)) * 1.1];
  drawLeg(x - 28, by + 10, ...legA(0.6), dark, o.hoof);
  drawLeg(x + 26, by + 10, ...legA(Math.PI + 0.6), dark, o.hoof);
  // body
  ctx.fillStyle = o.body;
  ctx.beginPath(); ctx.ellipse(x, by, 46, 25, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.stroke();
  if (o.stripes) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, by, 46, 25, 0, 0, TAU); ctx.clip();
    ctx.strokeStyle = '#222'; ctx.lineWidth = 5;
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(x + i * 13, by - 26); ctx.quadraticCurveTo(x + i * 13 + 8, by, x + i * 13 - 2, by + 26); ctx.stroke(); }
    ctx.restore();
  }
  // neck + head
  ctx.fillStyle = o.body;
  ctx.beginPath(); ctx.moveTo(x + 22, by - 14); ctx.lineTo(x + 42, by - 52); ctx.lineTo(x + 58, by - 42); ctx.lineTo(x + 42, by + 6); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(x + 62, by - 46); ctx.rotate(0.35);
  ctx.beginPath(); ctx.ellipse(0, 0, 23, 13, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = o.snout || shade(o.body, -15);
  ctx.beginPath(); ctx.ellipse(x + 78, by - 37, 9, 8, 0.35, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(x + 82, by - 38, 1.8, 0, TAU); ctx.fill();
  // ear
  ctx.fillStyle = o.body;
  ctx.beginPath(); ctx.moveTo(x + 49, by - 56); ctx.lineTo(x + 46, by - 74); ctx.lineTo(x + 57, by - 60); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffc9de';
  ctx.beginPath(); ctx.moveTo(x + 50, by - 58); ctx.lineTo(x + 48, by - 69); ctx.lineTo(x + 54, by - 60); ctx.closePath(); ctx.fill();
  // eye
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x + 61, by - 51, 3.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 62, by - 52, 1.2, 0, TAU); ctx.fill();
  if (o.rainbow) { ctx.fillStyle = 'rgba(255,120,180,0.35)'; ctx.beginPath(); ctx.ellipse(x + 68, by - 42, 5, 3, 0.3, 0, TAU); ctx.fill(); }
  // horn
  if (o.horn) {
    const hg = ctx.createLinearGradient(x + 57, by - 58, x + 70, by - 92);
    hg.addColorStop(0, '#ffd43b'); hg.addColorStop(1, '#fff3bf');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.moveTo(x + 55, by - 60); ctx.lineTo(x + 70, by - 94); ctx.lineTo(x + 66, by - 57); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f08c00'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) { const k = i / 4; ctx.beginPath(); ctx.moveTo(x + 55 + 15 * k, by - 60 - 34 * k); ctx.lineTo(x + 66 + 4 * k, by - 57 - 37 * k); ctx.stroke(); }
  }
  // mane
  for (let i = 0; i < 7; i++) {
    const k = i / 6;
    ctx.fillStyle = o.rainbow ? RAINBOW[i % 6] : (i % 2 ? o.mane : shade(o.mane, 25));
    ctx.beginPath(); ctx.arc(x + 50 - 26 * k - 5, by - 60 + 44 * k + Math.sin(ph + i) * 1.5, 7, 0, TAU); ctx.fill();
  }
  // near legs
  drawLeg(x - 22, by + 12, ...legA(0), o.body, o.hoof);
  drawLeg(x + 32, by + 12, ...legA(Math.PI), o.body, o.hoof);
  // rider
  if (o.rider === 'capy') drawCapy(x - 6, by - 34, player.mouth > 0, capyHeadAngle(), player.sneeze > 0);
  else drawRider(o.rider, x - 6, by - 32);
  ctx.restore();
}
function drawCapy(cx, cy, mouth, ang, sneeze) {
  ctx.fillStyle = '#a9743e'; ctx.beginPath(); ctx.ellipse(cx, cy, 30, 19, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#93622f'; ctx.beginPath(); ctx.ellipse(cx - 5, cy - 6, 24, 10, 0, Math.PI, TAU); ctx.fill();
  ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(cx + 16, cy + 14, 6, 5, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(cx + 14, cy - 8); ctx.rotate(ang + (sneeze ? Math.sin(t * 40) * 0.15 : 0));
  ctx.fillStyle = '#a9743e'; rrect(-4, -16, 34, 26, 11); ctx.fill();
  ctx.fillStyle = '#8f5f2e'; rrect(17, -12, 15, 20, 7); ctx.fill();
  ctx.fillStyle = '#3b2412'; ctx.beginPath(); ctx.ellipse(28, -6, 2, 1.6, 0, 0, TAU); ctx.fill();
  if (sneeze) { ctx.strokeStyle = '#222'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(9, -8); ctx.lineTo(15, -6); ctx.stroke(); }
  else {
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(12, -7, 2.8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(12.8, -7.8, 1, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.arc(2, -15, 4.5, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,130,170,0.45)'; ctx.beginPath(); ctx.ellipse(15, 1, 4, 2.5, 0, 0, TAU); ctx.fill();
  if (mouth) { ctx.fillStyle = '#5a1a35'; ctx.beginPath(); ctx.ellipse(30, 3, 5, 4.5, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#ff6fae'; ctx.beginPath(); ctx.arc(31, 3, 3, 0, TAU); ctx.fill(); }
  else { ctx.strokeStyle = '#3b2412'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(24, 4); ctx.lineTo(30, 4); ctx.stroke(); }
  // little orange on its head
  ctx.fillStyle = '#ffa41b'; ctx.beginPath(); ctx.arc(9, -22, 7, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd08a'; ctx.beginPath(); ctx.arc(7, -24, 2, 0, TAU); ctx.fill();
  ctx.fillStyle = '#40c057'; ctx.beginPath(); ctx.ellipse(13, -29, 4, 2, -0.6, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawRider(type, cx, cy) {
  const col = { pig: '#ffb3c7', frog: '#6cc24a', duck: '#ffe066' }[type];
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, 24, 17, 0, 0, TAU); ctx.fill();
  const hx = cx + 20, hy = cy - 16;
  ctx.beginPath(); ctx.arc(hx, hy, 14, 0, TAU); ctx.fill();
  if (type === 'pig') {
    ctx.beginPath(); ctx.moveTo(hx - 8, hy - 10); ctx.lineTo(hx - 4, hy - 20); ctx.lineTo(hx + 1, hy - 12); ctx.fill();
    ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.ellipse(hx + 13, hy + 2, 5, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c2255c'; ctx.beginPath(); ctx.arc(hx + 13, hy, 1.3, 0, TAU); ctx.arc(hx + 13, hy + 4, 1.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + 4, hy - 4, 2.2, 0, TAU); ctx.fill();
  } else if (type === 'frog') {
    ctx.fillStyle = '#6cc24a'; ctx.beginPath(); ctx.arc(hx - 3, hy - 12, 6, 0, TAU); ctx.arc(hx + 7, hy - 12, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx - 2, hy - 13, 4, 0, TAU); ctx.arc(hx + 8, hy - 13, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx - 1, hy - 13, 2, 0, TAU); ctx.arc(hx + 9, hy - 13, 2, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2b6b1d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx + 4, hy, 7, 0.2, Math.PI * 0.8); ctx.stroke();
  } else {
    ctx.fillStyle = '#ff922b'; ctx.beginPath(); ctx.ellipse(hx + 15, hy + 2, 8, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + 5, hy - 4, 2.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd43b'; ctx.beginPath(); ctx.ellipse(cx - 6, cy - 2, 12, 7, -0.3, 0, TAU); ctx.fill();
  }
}
function drawSheep(x, y, ph, dir, hop) {
  const by = y - 24 - hop;
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 22, 5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const lx of [-12, -4, 6, 13]) { ctx.beginPath(); ctx.moveTo(x + lx, by + 8); ctx.lineTo(x + lx + Math.sin(ph + lx) * 3, y - hop * 0.6); ctx.stroke(); }
  const puffs = [[-14, 0, 10], [-4, -7, 11], [8, -5, 10], [15, 3, 9], [0, 6, 11], [-10, 7, 9]];
  ctx.fillStyle = '#d9d9e3';
  for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.arc(x + px * dir, by + py, r + 1.5, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.arc(x + px * dir, by + py, r, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath(); ctx.ellipse(x + 23 * dir, by - 1, 8, 10, dir * 0.4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + 16 * dir, by - 7, 6, 2.5, dir * -0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 25 * dir, by - 3, 1.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 20 * dir, by - 10, 5, 0, TAU); ctx.fill();
}
function drawRock(x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 28, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a8f98';
  ctx.beginPath(); ctx.moveTo(x - 25, y); ctx.lineTo(x - 21, y - 20); ctx.lineTo(x - 6, y - 31); ctx.lineTo(x + 12, y - 27); ctx.lineTo(x + 25, y - 9); ctx.lineTo(x + 23, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b4b9c2';
  ctx.beginPath(); ctx.moveTo(x - 17, y - 19); ctx.lineTo(x - 6, y - 27); ctx.lineTo(x + 4, y - 24); ctx.lineTo(x - 8, y - 15); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6c717a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 6, y - 20); ctx.lineTo(x + 2, y - 10); ctx.lineTo(x + 8, y - 4); ctx.stroke();
}
function drawPuddle(x, y) {
  ctx.fillStyle = '#5aa9f0'; ctx.beginPath(); ctx.ellipse(x, y - 2, 52, 15, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8fd0ff'; ctx.beginPath(); ctx.ellipse(x - 4, y - 4, 40, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.ellipse(x - 18, y - 6, 9, 2.5, 0, 0, TAU); ctx.fill();
}
function nameTag(text, x, y, col) {
  ctx.font = 'bold 15px "Arial Rounded MT Bold","Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 14;
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; rrect(x - w / 2, y - 11, w, 22, 11); ctx.fill();
  ctx.fillStyle = col; ctx.fillText(text, x, y + 1);
}

// ================= render =================
function render() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  drawBackground();
  for (const f of fruits) if (f.up) drawFruit(f);
  drawRoad();
  drawLowerField();
  // road entities sorted by depth
  const ents = [];
  for (const o of obstacles) {
    const sx = o.x - camX; if (sx < -200 || sx > VW + 200) continue;
    if (o.type === 'puddle') drawPuddle(sx, LANES[o.lane]);
    else if (o.type === 'rock') { if (!o.dead) ents.push({ y: LANES[o.lane], d: () => drawRock(sx, LANES[o.lane]) }); }
    else for (const s of o.sheep) ents.push({ y: s.y, d: () => drawSheep(sx + s.dx, s.y, s.ph, s.dir, s.hop) });
  }
  for (const r of rivals) {
    const sx = r.x - camX; if (sx < -150 || sx > VW + 150) continue;
    ents.push({ y: r.y, d: () => { drawHorse(r, sx, { body: r.body, mane: r.mane, stripes: r.stripes, hoof: '#555', rider: r.rider }); nameTag(r.name, sx + 10, horseBodyY(r) - 80, r.color); } });
  }
  ents.push({ y: player.y + 0.1, d: () => drawHorse(player, PX, { body: '#ffffff', mane: '#ff8cc6', rainbow: true, horn: true, hoof: '#c9a0ff', rider: 'capy', glow: boostT > 0, flash: player.inv > 0 && Math.floor(t * 12) % 2 === 0 }) });
  ents.sort((a, b) => a.y - b.y).forEach(e => e.d());
  drawFinishArch();
  for (const f of fruits) if (!f.up) drawFruit(f);
  // balls
  for (const b of balls) {
    const sx = b.x - camX;
    ctx.fillStyle = 'rgba(255,140,200,0.35)'; ctx.beginPath(); ctx.arc(sx - (b.vx - player.speed) * 0.015, b.y - b.vy * 0.015, 7, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(sx - 3, b.y - 3, 1, sx, b.y, 10);
    g.addColorStop(0, '#fff0f8'); g.addColorStop(0.4, '#ff8fd0'); g.addColorStop(1, '#e64ca8');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, b.y, 10, 0, TAU); ctx.fill();
  }
  // particles
  for (const q of particles) {
    const sx = q.x - camX, k = Math.max(0, q.life / q.max);
    if (q.ring) { ctx.strokeStyle = 'rgba(255,255,255,' + k + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(sx, q.y, q.size * (1.4 - k), 0, TAU); ctx.stroke(); continue; }
    ctx.globalAlpha = Math.min(1, k * 1.5); ctx.fillStyle = q.color;
    ctx.beginPath(); ctx.arc(sx, q.y, Math.max(0.5, q.size * (0.4 + 0.6 * k)), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // floaters
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const fl of floaters) {
    ctx.globalAlpha = Math.min(1, fl.life * 2);
    ctx.font = 'bold ' + fl.size + 'px "Arial Rounded MT Bold","Trebuchet MS",sans-serif';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(80,20,90,0.8)'; ctx.strokeText(fl.text, fl.x - camX, fl.y);
    ctx.fillStyle = fl.color; ctx.fillText(fl.text, fl.x - camX, fl.y);
  }
  ctx.globalAlpha = 1;
  // crosshair
  if (state === 'race') {
    ctx.strokeStyle = 'rgba(255,80,170,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(aim.x, aim.y, 14, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(aim.x - 22, aim.y); ctx.lineTo(aim.x - 8, aim.y); ctx.moveTo(aim.x + 8, aim.y); ctx.lineTo(aim.x + 22, aim.y);
    ctx.moveTo(aim.x, aim.y - 22); ctx.lineTo(aim.x, aim.y - 8); ctx.moveTo(aim.x, aim.y + 8); ctx.lineTo(aim.x, aim.y + 22); ctx.stroke();
  }
  ctx.restore();
  if (state !== 'menu') drawHUD();
}
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; rrect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = '#ffb3dc'; ctx.lineWidth = 3; ctx.stroke();
}
function drawHUD() {
  const F = '"Arial Rounded MT Bold","Trebuchet MS",sans-serif';
  ctx.textBaseline = 'middle';
  // score
  panel(16, 14, 260, 104);
  ctx.textAlign = 'left'; ctx.fillStyle = '#8a6a9a'; ctx.font = 'bold 15px ' + F; ctx.fillText('SCORE', 32, 34);
  ctx.fillStyle = '#c2255c'; ctx.font = 'bold 34px ' + F; ctx.fillText(score, 32, 62);
  const mult = Math.min(5, 1 + Math.floor(Math.max(0, combo - 1) / 4));
  ctx.textAlign = 'right'; ctx.font = 'bold 17px ' + F; ctx.fillStyle = combo >= 4 ? '#f76707' : '#8a6a9a';
  ctx.fillText('Combo ' + combo + (mult > 1 ? '  x' + mult : ''), 262, 36);
  // rainbow meter
  const mx = 32, my = 90, mw = 228, mh = 16;
  ctx.fillStyle = '#f1e3f5'; rrect(mx, my, mw, mh, 8); ctx.fill();
  const fill = boostT > 0 ? boostT / 4 : meter;
  if (fill > 0) {
    const g = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    RAINBOW.forEach((c, i) => g.addColorStop(i / 5, c));
    ctx.save(); rrect(mx, my, mw, mh, 8); ctx.clip();
    ctx.fillStyle = g; ctx.fillRect(mx, my, mw * fill, mh);
    ctx.restore();
  }
  ctx.textAlign = 'right'; ctx.fillStyle = '#8a6a9a'; ctx.font = 'bold 13px ' + F;
  ctx.fillText(boostT > 0 ? 'DASH!' : 'RAINBOW', 262, 76);
  // progress
  const x0 = 420, x1 = 860, py = 30;
  panel(x0 - 24, 10, x1 - x0 + 48, 58);
  ctx.strokeStyle = '#e9d8f0'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x1, py); ctx.stroke();
  ctx.fillStyle = '#222'; ctx.fillRect(x1 + 2, py - 12, 3, 24);
  for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#222'; ctx.fillRect(x1 + 5 + (i % 2) * 7, py - 12 + Math.floor(i / 2) * 7, 7, 7); }
  for (const r of rivals) {
    const px = x0 + (x1 - x0) * clamp(r.x / RACE_LEN, 0, 1);
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(px, py, 8, 0, TAU); ctx.fill();
  }
  const pp = x0 + (x1 - x0) * clamp(player.x / RACE_LEN, 0, 1);
  ctx.fillStyle = '#ff5ea8'; ctx.beginPath(); ctx.arc(pp, py, 11, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#7a4b8f'; ctx.font = 'bold 14px ' + F;
  ctx.fillText(Math.max(0, Math.ceil((RACE_LEN - player.x) / 20)) + ' m to go', (x0 + x1) / 2, 54);
  // place
  const place = state === 'race' || state === 'countdown' ? 1 + rivals.filter(r => r.x > player.x).length : finalPlace;
  panel(VW - 176, 14, 160, 82);
  ctx.textAlign = 'center'; ctx.fillStyle = place === 1 ? '#f59f00' : '#c2255c'; ctx.font = 'bold 44px ' + F;
  ctx.fillText(ord(place), VW - 110, 56);
  ctx.fillStyle = '#8a6a9a'; ctx.font = 'bold 18px ' + F; ctx.fillText('/ 4', VW - 48, 64);
  // off-screen rivals
  if (state === 'race') for (const r of rivals) {
    const sx = r.x - camX, m = Math.round(Math.abs(r.x - player.x) / 20);
    if (sx > VW + 60) nameTag(r.name + ' +' + m + 'm ▶', VW - 80, horseBodyY(r) - 40, r.color);
    else if (sx < -60) nameTag('◀ ' + r.name + ' -' + m + 'm', 80, horseBodyY(r) - 40, r.color);
  }
  // countdown
  if (state === 'countdown') {
    const n = Math.ceil(countdown), k = countdown - Math.floor(countdown);
    ctx.save(); ctx.translate(VW / 2, VH / 2 - 60); ctx.scale(1 + k * 0.5, 1 + k * 0.5);
    ctx.font = 'bold 140px ' + F; ctx.textAlign = 'center'; ctx.lineWidth = 12; ctx.strokeStyle = '#7a2a8f';
    ctx.strokeText(n, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(n, 0, 0); ctx.restore();
  }
  if (goT > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(1, goT * 2); ctx.translate(VW / 2, VH / 2 - 60);
    ctx.font = 'bold 150px ' + F; ctx.textAlign = 'center'; ctx.lineWidth = 12; ctx.strokeStyle = '#7a2a8f';
    ctx.strokeText('GO!', 0, 0); ctx.fillStyle = '#ffe066'; ctx.fillText('GO!', 0, 0); ctx.restore();
  }
  if (banner) {
    ctx.save(); ctx.globalAlpha = Math.min(1, banner.t * 3);
    ctx.font = 'bold 40px ' + F; ctx.textAlign = 'center';
    const w = ctx.measureText(banner.text).width + 60;
    ctx.fillStyle = 'rgba(120,40,150,0.75)'; rrect(VW / 2 - w / 2, 150, w, 64, 32); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(banner.text, VW / 2, 183);
    ctx.restore();
  }
}

// ================= input =================
function toVirtual(e) { const r = cvs.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; }
function showTouch() { isTouch = true; if (state === 'race' || state === 'countdown') document.getElementById('touch').classList.remove('hidden'); }
cvs.addEventListener('pointerdown', e => {
  initAudio(); e.preventDefault();
  if (e.pointerType === 'touch') showTouch();
  aim = toVirtual(e); shootPointers.add(e.pointerId);
  try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
});
cvs.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || shootPointers.has(e.pointerId)) aim = toVirtual(e); });
const endPtr = e => shootPointers.delete(e.pointerId);
cvs.addEventListener('pointerup', endPtr); cvs.addEventListener('pointercancel', endPtr); cvs.addEventListener('lostpointercapture', endPtr);
cvs.addEventListener('contextmenu', e => e.preventDefault());
function bindBtn(id, fn) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); initAudio(); fn(); });
}
bindBtn('bUp', () => changeLane(-1));
bindBtn('bDown', () => changeLane(1));
bindBtn('bJump', jump);
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return; // typing a name: no game shortcuts
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === 'm') { toggleMute(); return; }
  if (state === 'menu' || state === 'results') { if (!e.repeat && (k === 'enter' || k === ' ')) startRace(); return; }
  if (k === 'f') { keys.f = true; return; }
  if (e.repeat) return;
  if (k === 'arrowup' || k === 'w') changeLane(-1);
  else if (k === 'arrowdown' || k === 's') changeLane(1);
  else if (k === ' ') jump();
});
addEventListener('keyup', e => { if (e.key.toLowerCase() === 'f') keys.f = false; });
function toggleMute() { muted = !muted; document.getElementById('mute').textContent = muted ? '🔇' : '🔊'; }
document.getElementById('mute').addEventListener('click', e => { e.stopPropagation(); toggleMute(); });
function startRace() {
  initAudio(); reset();
  document.getElementById('menu').classList.add('hidden');
  document.getElementById('results').classList.add('hidden');
  if (isTouch || matchMedia('(pointer:coarse)').matches) { isTouch = true; document.getElementById('touch').classList.remove('hidden'); }
  state = 'countdown'; countdown = 3; lastBeep = 0;
}
document.getElementById('startBtn').addEventListener('click', startRace);
document.getElementById('againBtn').addEventListener('click', startRace);

// ================= loop =================
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
