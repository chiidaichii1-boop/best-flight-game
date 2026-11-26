// Kestrel Ridge Run — main loop and game states.
//
// States: title (mission list over a living valley vista), fly (the sortie),
// paused, and ended (landed / complete / crashed). The loop runs at the
// display's refresh rate with a clamped delta so a slow frame never teleports
// the plane. `?shot=start|ring|land|finish` stages one fixed frame for the
// screenshots: no animation, no randomness beyond the seed.

import { Valley, VALLEY_END } from './terrain.js';
import { Plane } from './plane.js';
import { renderScene } from './render.js';
import { drawHud, drawTitleScreen, drawEndScreen, drawPaused } from './hud.js';
import { Controls } from './input.js';
import { SoundBank } from './audio.js';
import { MISSIONS, buildMission, checkRings, landingCheck, missionProgress } from './missions.js';
import { clamp } from './rng.js';

const W = 1280;
const H = 720;
const SEED = 7;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed') || SEED);

const valley = new Valley(seed);
const plane = new Plane();
const controls = new Controls(canvas);
const sounds = new SoundBank();

let state = 'title'; // title | fly | paused | ended
let mission = null;
let missionId = 'rings';
let score = 0;
let bestScore = 0;
try {
  bestScore = Number(window.localStorage.getItem('kestrel-best') || 0) || 0;
} catch {
  bestScore = 0;
}
let elapsed = 0;
let time = 0;
let messages = [];
let particles = [];
let endKind = 'crashed';
let endLines = [];
let prevZ = 0;
let alarmAt = -10;
let smokeBurst = 0;
let guideDoneAnnounced = false;

function addMessage(text) {
  messages.push({ text, life: 2.6 });
  if (messages.length > 3) messages.shift();
}

function startMission(id) {
  missionId = id;
  mission = buildMission(id, valley, seed);
  plane.reset(valley.centreX(0), mission.startAltitude);
  plane.speedKts = mission.startSpeed;
  plane.throttle = mission.startThrottle;
  score = 0;
  elapsed = 0;
  messages = [];
  particles = [];
  prevZ = 0;
  guideDoneAnnounced = false;
  state = 'fly';
  addMessage(mission.objective);
  sounds.ensure();
}

function saveBest() {
  if (score > bestScore) {
    bestScore = score;
    try {
      window.localStorage.setItem('kestrel-best', String(bestScore));
    } catch {
      // Storage may be unavailable; the score still shows this flight.
    }
  }
}

function endFlight(kind, lines) {
  endKind = kind;
  endLines = lines;
  state = 'ended';
  saveBest();
  if (kind === 'landed') sounds.thud();
  if (kind === 'crashed') sounds.crash();
}

function spawnExhaust(dt) {
  if (plane.throttle < 0.25 || plane.engineOut) return;
  const behind = 1; // one puff a frame is plenty at 60 fps
  for (let i = 0; i < behind; i++) {
    particles.push({
      x: plane.x + (Math.random() - 0.5) * 2,
      y: plane.y + 1,
      z: plane.z - 28,
      size: 2.5 + Math.random() * 2,
      life: 0.7,
      colour: '200,200,195',
    });
  }
  void dt;
}

function updateParticles(dt) {
  for (const pt of particles) pt.life -= dt * 0.9;
  particles = particles.filter((pt) => pt.life > 0);
  if (smokeBurst > 0) {
    smokeBurst -= dt;
    particles.push({
      x: plane.x + (Math.random() - 0.5) * 8,
      y: plane.y + Math.random() * 6,
      z: plane.z + (Math.random() - 0.5) * 8,
      size: 6 + Math.random() * 8,
      life: 1.4,
      colour: '60,55,50',
    });
  }
}

function missionState() {
  const short = mission
    ? mission.id === 'rings' ? 'RING RUN' : mission.id === 'dash' ? 'VALLEY DASH' : 'RUNWAY LANDING'
    : '';
  return {
    objective: mission ? mission.objective : '',
    short,
    progress: mission ? missionProgress(mission) : '',
    score,
    groundBelow: plane.groundBelow(valley),
  };
}

function flyStep(dt) {
  controls.poll();
  prevZ = plane.z;
  plane.update(dt, controls, valley);
  elapsed += dt;
  sounds.update(plane.throttle, plane.speedKts, true);

  spawnExhaust(dt);
  updateParticles(dt);
  for (const msg of messages) msg.life -= dt;
  messages = messages.filter((msg) => msg.life > 0);

  // Low-fuel alarm, at most once every 6 seconds.
  if (plane.fuel < 25 && plane.fuel > 0 && time - alarmAt > 6) {
    alarmAt = time;
    sounds.alarm();
  }

  // Rings: crossing a ring's plane scores, or notes the miss.
  checkRings(
    mission,
    plane,
    prevZ,
    (ring) => {
      score += 100;
      plane.fuel = clamp(plane.fuel + 12, 0, 100);
      sounds.chime();
      addMessage('RING! +100  ·  fuel topped up');
    },
    () => {
      addMessage('Ring missed — keep the valley in sight');
    },
  );

  // The ground: a touchdown is either a landing or a crash.
  const ground = plane.groundBelow(valley);
  if (plane.y <= ground + 1.5) {
    if (mission.runway) {
      const landing = landingCheck(valley, plane);
      if (landing.landed) {
        const bonus = Math.round(landing.quality * 500);
        score += 500 + bonus;
        plane.y = ground;
        endFlight('landed', [
          'Wheels on Runway 27, wings level, gentle as a feather.',
          `Landing bonus +${500 + bonus} — the valley applauds.`,
        ]);
        return;
      }
    }
    plane.y = ground;
    smokeBurst = 1.6;
    const cause = plane.speedKts > 120
      ? 'The Kestrel met the ridge at full song.'
      : 'The valley floor came up to meet the Kestrel.';
    endFlight('crashed', [
      cause,
      `The sortie ended ${Math.round(plane.z)} m down the valley.`,
    ]);
    return;
  }

  // Mission endings.
  const ringsDone = mission.rings.every((r) => r.collected);
  if (ringsDone) {
    if (mission.id === 'dash') {
      const timeBonus = Math.max(0, Math.round(1000 - elapsed * 3));
      score += timeBonus;
      endFlight('complete', [
        `All six gates in ${elapsed.toFixed(1)} seconds.`,
        `Time bonus +${timeBonus} — a clean, quick valley.`,
      ]);
    } else if (mission.id === 'rings') {
      score += 250;
      endFlight('complete', [
        'All 8 rings flown — the valley is yours.',
        'Sortie bonus +250.',
      ]);
    } else if (!guideDoneAnnounced) {
      guideDoneAnnounced = true;
      addMessage('Guide rings done — Runway 27 is ahead, set her down gently');
    }
    return;
  }
  if (elapsed > mission.timeLimit) {
    endFlight('crashed', ['Out of time — the sortie window closed.', 'The Kestrel turned for home.']);
    return;
  }
  if (plane.z > VALLEY_END + 1500) {
    endFlight('crashed', ['The valley faded into haze behind you.', 'The sortie ended without its goal.']);
    return;
  }
  if (mission.id === 'land' && plane.z > 13200) {
    endFlight('crashed', ['Overshot Runway 27 — the strip is behind you now.', 'Next time, bleed the speed off earlier.']);
  }
}

// Title-screen mission buttons, in the same geometry hud.js draws.
function titleButtons() {
  const bw = 460;
  const bh = 58;
  const bx = W / 2 - bw / 2;
  let by = H * 0.52;
  return MISSIONS.map((m) => {
    const rect = { x: bx, y: by, w: bw, h: bh, id: m.id };
    by += bh + 12;
    return rect;
  });
}

function handleTitleClick(click) {
  if (!click) return;
  for (const button of titleButtons()) {
    if (click.x >= button.x && click.x <= button.x + button.w
      && click.y >= button.y && click.y <= button.y + button.h) {
      startMission(button.id);
      return;
    }
  }
}

controls.onKey = (code) => {
  sounds.ensure();
  if (code === 'KeyM') {
    sounds.setMuted(!sounds.muted);
    return;
  }
  if (state === 'title') {
    if (code === 'Digit1') startMission('rings');
    if (code === 'Digit2') startMission('dash');
    if (code === 'Digit3') startMission('land');
    return;
  }
  if (code === 'KeyP' && (state === 'fly' || state === 'paused')) {
    state = state === 'fly' ? 'paused' : 'fly';
    return;
  }
  if (code === 'KeyR' && state !== 'title') {
    startMission(missionId);
    return;
  }
  if (code === 'KeyT' && state !== 'title') {
    state = 'title';
    sounds.update(0, 0, false);
  }
};

canvas.addEventListener('mousedown', () => sounds.ensure());

function drawFrame() {
  ctx.clearRect(0, 0, W, H);
  renderScene(ctx, W, H, { valley, plane, rings: mission ? mission.rings : [], particles, time });
  if (state === 'title') {
    drawTitleScreen(ctx, W, H, time, bestScore);
  } else if (state === 'fly' || state === 'paused') {
    drawHud(ctx, W, H, plane, missionState(), messages, time);
    if (state === 'paused') drawPaused(ctx, W, H);
  } else if (state === 'ended') {
    drawHud(ctx, W, H, plane, missionState(), messages, time, false);
    drawEndScreen(ctx, W, H, endKind, endLines, score, time);
  }
}

// ---- Screenshot staging: one fixed, deterministic frame per shot. ----
function stageShot(shot) {
  const fixedTime = 3.2;
  time = fixedTime;
  if (shot === 'start') {
    state = 'title';
    plane.reset(valley.centreX(0), 170);
    plane.speedKts = 0;
    plane.throttle = 0;
    plane.bank = 0;
    plane.pitch = 2;
    mission = null;
  } else if (shot === 'ring') {
    mission = buildMission('rings', valley, seed);
    mission.rings[0].collected = true;
    state = 'fly';
    plane.reset(valley.centreX(2900), 235);
    plane.z = 2900;
    plane.speedKts = 118;
    plane.throttle = 0.8;
    plane.bank = 14;
    plane.heading = 6;
    plane.pitch = 1;
    plane.fuel = 78;
    score = 100;
    messages = [{ text: 'RING! +100  ·  fuel topped up', life: 2.0 }];
  } else if (shot === 'land') {
    mission = buildMission('land', valley, seed);
    mission.rings.forEach((r) => { r.collected = true; });
    state = 'fly';
    plane.reset(valley.centreX(10100) - 20, 150);
    plane.z = 10100;
    plane.speedKts = 96;
    plane.throttle = 0.55;
    plane.bank = 4;
    plane.heading = -2;
    plane.pitch = -4;
    plane.verticalSpeed = -3.2;
    plane.fuel = 54;
    score = 300;
    messages = [{ text: 'Guide rings done — Runway 27 is ahead', life: 2.0 }];
  } else if (shot === 'finish') {
    mission = buildMission('land', valley, seed);
    mission.rings.forEach((r) => { r.collected = true; });
    state = 'ended';
    endKind = 'landed';
    endLines = [
      'Wheels on Runway 27, wings level, gentle as a feather.',
      'Landing bonus +812 — the valley applauds.',
    ];
    plane.reset(valley.runwayX, valley.floorY(12000));
    plane.z = 12000;
    plane.speedKts = 0;
    plane.throttle = 0;
    plane.fuel = 41;
    score = 1112;
  } else {
    state = 'title';
    plane.reset(valley.centreX(0), 170);
    mission = null;
  }
  drawFrame();
}

// ---- Main loop ----
let lastNow = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastNow) / 1000 || 0.016);
  lastNow = now;
  time += dt;
  if (state === 'title') {
    const click = controls.consumeClick();
    handleTitleClick(click);
    // A slow living vista behind the menu.
    plane.z = 120 + Math.sin(time * 0.05) * 40;
    plane.bank = Math.sin(time * 0.2) * 3;
    plane.propAngle += dt * 6;
    drawFrame();
  } else if (state === 'fly') {
    flyStep(dt);
    drawFrame();
  } else if (state === 'paused') {
    drawFrame();
  } else {
    updateParticles(dt);
    drawFrame();
  }
}

if (shotMode) {
  stageShot(shotMode);
} else {
  plane.reset(valley.centreX(0), 170);
  requestAnimationFrame(loop);
}
