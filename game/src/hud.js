// The cockpit layer: HUD readouts, the lit instrument panel, the compass
// tape, warnings, and the title / mission / end screens. Everything is drawn
// on the same canvas as the world, so a screenshot always shows the game
// exactly as the pilot sees it.

import { clamp, wrapAngle } from './rng.js';

const AMBER = '#ffb347';
const PANEL = 'rgba(16,20,28,0.82)';
const PANEL_EDGE = 'rgba(255,179,71,0.35)';

function roundGauge(ctx, cx, cy, r, label, drawFace) {
  ctx.save();
  ctx.translate(cx, cy);
  // Lit face: warm amber glow behind a dark dial.
  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
  glow.addColorStop(0, '#2a2f3a');
  glow.addColorStop(0.85, '#1a1e27');
  glow.addColorStop(1, '#10131a');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawFace(ctx, r);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, r + 13);
  ctx.restore();
}

function needle(ctx, r, angle, colour, width) {
  ctx.save();
  ctx.rotate(angle);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.25);
  ctx.lineTo(0, -r * 0.85);
  ctx.stroke();
  ctx.restore();
}

function ticks(ctx, r, count, startAngle, endAngle, majorEvery) {
  for (let i = 0; i <= count; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / count;
    const major = i % majorEvery === 0;
    const len = major ? r * 0.16 : r * 0.09;
    ctx.strokeStyle = major ? '#e8e2d2' : 'rgba(232,226,210,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * (r - len), -Math.cos(a) * (r - len));
    ctx.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
    ctx.stroke();
  }
}

// The attitude indicator: a little artificial horizon that rolls with the
// bank and slides with the pitch.
function attitudeGauge(ctx, cx, cy, r, bank, pitch) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((-bank * Math.PI) / 180);
  const shift = clamp(pitch * 1.6, -r, r);
  ctx.fillStyle = '#3a6ea8';
  ctx.fillRect(-r, -r + shift, r * 2, r - shift);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r, shift, r * 2, r - shift + 2);
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, shift);
  ctx.lineTo(r, shift);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0);
  ctx.lineTo(-r * 0.15, 0);
  ctx.moveTo(r * 0.15, 0);
  ctx.lineTo(r * 0.55, 0);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function compassTape(ctx, w, heading) {
  const y = 34;
  const half = 170;
  ctx.fillStyle = PANEL;
  ctx.fillRect(w / 2 - half - 14, 10, (half + 14) * 2, 48);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.strokeRect(w / 2 - half - 14, 10, (half + 14) * 2, 48);
  // Every 15 degrees a tick; labels every 45.
  for (let bearing = 0; bearing < 360; bearing += 15) {
    const rel = wrapAngle(bearing - heading);
    const x = w / 2 + rel * 3.1;
    if (x < w / 2 - half || x > w / 2 + half) continue;
    const major = bearing % 45 === 0;
    ctx.strokeStyle = major ? '#e8e2d2' : 'rgba(232,226,210,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 8);
    ctx.lineTo(x, y + (major ? 20 : 14));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#e8e2d2';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(COMPASS_POINTS[(bearing / 45) % 8], x, y - 2);
    }
  }
  // Centre lubber line and the heading number.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 6, 12);
  ctx.lineTo(w / 2 + 6, 12);
  ctx.lineTo(w / 2, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  const hdg = ((Math.round(heading) % 360) + 360) % 360;
  ctx.fillText(String(hdg).padStart(3, '0') + '°', w / 2, 52);
}

function bigReadout(ctx, x, y, label, value, unit, alignRight) {
  // A dark backing so white numbers read against bright sky.
  const bw = 150;
  const bx = alignRight ? x - bw : x;
  ctx.fillStyle = 'rgba(10,16,28,0.42)';
  ctx.fillRect(bx - 8, y - 16, bw + 16, 76);
  ctx.textAlign = alignRight ? 'right' : 'left';
  ctx.fillStyle = 'rgba(232,226,210,0.75)';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(label, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(value, x, y + 34);
  ctx.fillStyle = 'rgba(232,226,210,0.75)';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(unit, x + (alignRight ? -2 : 2), y + 52);
}

// The instrument panel along the bottom: airspeed, altimeter, attitude,
// heading and fuel, all lit.
function instrumentPanel(ctx, w, h, plane, missionState) {
  const panelH = 96;
  const y0 = h - panelH;
  ctx.fillStyle = PANEL;
  ctx.fillRect(0, y0, w, panelH);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.lineTo(w, y0);
  ctx.stroke();

  const cy = y0 + 42;
  const r = 32;

  // Airspeed dial, 0-180 kts.
  roundGauge(ctx, 70, cy, r, 'AIRSPEED', (g) => {
    ticks(g, r, 12, -Math.PI * 0.75, Math.PI * 0.75, 3);
    needle(g, r, -Math.PI * 0.75 + (clamp(plane.speedKts, 0, 180) / 180) * Math.PI * 1.5, '#ff5a3c', 2.5);
    g.fillStyle = '#ffffff';
    g.font = 'bold 15px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(Math.round(plane.speedKts)), 0, 8);
  });

  // Altimeter dial, 0-6000 ft.
  roundGauge(ctx, 170, cy, r, 'ALTITUDE', (g) => {
    ticks(g, r, 12, -Math.PI * 0.75, Math.PI * 0.75, 3);
    const frac = clamp((plane.altitudeFt - 1000) / 5000, 0, 1);
    needle(g, r, -Math.PI * 0.75 + frac * Math.PI * 1.5, '#7ddc8a', 2.5);
    g.fillStyle = '#ffffff';
    g.font = 'bold 12px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(plane.altitudeFt), 0, 8);
  });

  // Attitude indicator.
  ctx.save();
  ctx.translate(268, cy);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
  glow.addColorStop(0, '#232833');
  glow.addColorStop(1, '#10131a');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  attitudeGauge(ctx, 268, cy, r - 3, plane.bank, plane.pitch);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', 268, cy + r + 13);

  // Heading dial.
  roundGauge(ctx, 366, cy, r, 'HEADING', (g) => {
    const hdg = ((plane.heading % 360) + 360) % 360;
    g.save();
    g.rotate((hdg * Math.PI) / 180);
    g.fillStyle = '#e8e2d2';
    g.font = 'bold 12px sans-serif';
    g.textAlign = 'center';
    g.fillText('N', 0, -r + 14);
    g.fillText('E', r - 12, 4);
    g.fillText('S', 0, r - 6);
    g.fillText('W', -r + 12, 4);
    g.restore();
    needle(g, r, 0, AMBER, 2.5);
  });

  // Fuel arc.
  roundGauge(ctx, 464, cy, r, 'FUEL', (g) => {
    const frac = clamp(plane.fuel / 100, 0, 1);
    g.strokeStyle = frac < 0.25 ? '#ff5a3c' : '#7ddc8a';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, r - 6, -Math.PI * 0.75, -Math.PI * 0.75 + frac * Math.PI * 1.5);
    g.stroke();
    g.fillStyle = frac < 0.25 ? '#ff5a3c' : '#ffffff';
    g.font = 'bold 14px sans-serif';
    g.textAlign = 'center';
    g.fillText(Math.round(plane.fuel) + '%', 0, 6);
  });

  // Throttle bar, left of the mission text so the two never collide.
  const tx = w - 430;
  ctx.fillStyle = 'rgba(232,226,210,0.75)';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('THROTTLE', tx, cy - 26);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(tx, cy - 18, 120, 12);
  ctx.fillStyle = plane.engineOut ? '#ff5a3c' : AMBER;
  ctx.fillRect(tx, cy - 18, 120 * clamp(plane.throttle, 0, 1), 12);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.strokeRect(tx, cy - 18, 120, 12);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(Math.round(plane.throttle * 100) + '%', tx + 126, cy - 6);

  // Mission line, right side.
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(missionState.short, w - 24, cy - 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(missionState.progress, w - 24, cy - 4);
  ctx.fillStyle = 'rgba(232,226,210,0.75)';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('SCORE ' + missionState.score, w - 24, cy + 16);
}

function warningBanner(ctx, w, text, time) {
  if (Math.floor(time * 2.4) % 2 === 0) return; // blink
  ctx.fillStyle = '#ff3b30';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, 118);
}

// The full HUD: readouts, compass, warnings, panel, floating messages.
// Warnings only sound while flying: on the end screen they would be stale.
export function drawHud(ctx, w, h, plane, missionState, messages, time, showWarnings = true) {
  bigReadout(ctx, 24, 84, 'AIRSPEED', String(Math.round(plane.speedKts)), 'KTS', false);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(232,226,210,0.85)';
  ctx.font = 'bold 12px sans-serif';
  const vs = plane.verticalSpeed >= 0 ? '+' : '';
  ctx.fillText('V/S ' + vs + plane.verticalSpeed.toFixed(1) + ' m/s', 24, 164);

  bigReadout(ctx, w - 24, 84, 'ALTITUDE', String(plane.altitudeFt), 'FT', true);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(232,226,210,0.85)';
  ctx.font = 'bold 12px sans-serif';
  const agl = Math.max(0, plane.y - missionState.groundBelow);
  ctx.fillText('AGL ' + Math.round(agl * 3.28) + ' FT', w - 24, 164);

  compassTape(ctx, w, plane.heading);
  instrumentPanel(ctx, w, h, plane, missionState);

  if (showWarnings) {
    if (plane.fuel < 25 && plane.fuel > 0) warningBanner(ctx, w, 'LOW FUEL', time);
    if (plane.engineOut) warningBanner(ctx, w, 'ENGINE OUT — GLIDE!', time);
    if (plane.speedKts < 46 && plane.y > 10) warningBanner(ctx, w, 'STALL — LOWER THE NOSE', time);
    if (agl < 40 && plane.verticalSpeed < -4) warningBanner(ctx, w, 'PULL UP', time);
  }

  // Floating score messages, newest on top, outlined so they read on sky.
  ctx.textAlign = 'center';
  messages.forEach((msg, i) => {
    const alpha = clamp(msg.life, 0, 1);
    ctx.font = 'bold 20px sans-serif';
    ctx.strokeStyle = `rgba(10,16,28,${(alpha * 0.8).toFixed(2)})`;
    ctx.lineWidth = 4;
    ctx.strokeText(msg.text, w / 2, 190 + i * 28);
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.fillText(msg.text, w / 2, 190 + i * 28);
  });
}

function centreTitle(ctx, w, h, lines, time) {
  let y = h * 0.30;
  for (const line of lines) {
    ctx.textAlign = 'center';
    ctx.fillStyle = line.colour;
    ctx.font = line.font;
    ctx.fillText(line.text, w / 2, y);
    y += line.gap;
  }
}

export function drawTitleScreen(ctx, w, h, time, bestScore) {
  ctx.fillStyle = 'rgba(10,16,28,0.45)';
  ctx.fillRect(0, 0, w, h);
  centreTitle(ctx, w, h, [
    { text: 'KESTREL RIDGE RUN', colour: '#ffd98a', font: 'bold 54px sans-serif', gap: 66 },
    { text: 'A bush-plane sortie through Meridian Valley', colour: '#f2ede0', font: '20px sans-serif', gap: 34 },
    { text: 'Fly the rings, beat the clock, land on Runway 27', colour: '#cfe0f2', font: '17px sans-serif', gap: 58 },
  ], time);
  // Mission buttons, drawn as panels so mouse clicks land on them.
  const buttons = [
    { id: 'rings', label: '1 — RING RUN', sub: 'Fly all 8 golden rings before the fuel runs dry' },
    { id: 'dash', label: '2 — VALLEY DASH', sub: 'Six gates, one clock — fastest clean run wins' },
    { id: 'land', label: '3 — RUNWAY LANDING', sub: 'Thread the guide rings, then grease it onto Runway 27' },
  ];
  const bw = 460;
  const bh = 58;
  const bx = w / 2 - bw / 2;
  let by = h * 0.52;
  for (const button of buttons) {
    ctx.fillStyle = 'rgba(16,20,28,0.78)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(255,179,71,0.6)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(button.label, bx + 18, by + 24);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '14px sans-serif';
    ctx.fillText(button.sub, bx + 18, by + 44);
    by += bh + 12;
  }
  ctx.fillStyle = 'rgba(242,237,224,0.85)';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('W/S throttle · A/D bank · ↑/↓ pitch · mouse steers too · P pause · M mute', w / 2, by + 26);
  if (bestScore > 0) {
    ctx.fillStyle = '#ffd98a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('Best score: ' + bestScore, w / 2, by + 52);
  }
}

export function drawEndScreen(ctx, w, h, kind, lines, score, time) {
  ctx.fillStyle = 'rgba(10,16,28,0.55)';
  ctx.fillRect(0, 0, w, h);
  const title = kind === 'landed' ? 'DOWN SAFE ON RUNWAY 27'
    : kind === 'complete' ? 'SORTIE COMPLETE'
    : 'KESTREL DOWN';
  const colour = kind === 'crashed' ? '#ff6a5e' : '#8fe3a0';
  centreTitle(ctx, w, h, [
    { text: title, colour, font: 'bold 46px sans-serif', gap: 60 },
    ...lines.map((text) => ({ text, colour: '#f2ede0', font: '19px sans-serif', gap: 32 })),
    { text: 'Score: ' + score, colour: '#ffd98a', font: 'bold 24px sans-serif', gap: 48 },
    { text: 'Press R to fly again, or T for the mission list', colour: '#cfe0f2', font: '16px sans-serif', gap: 0 },
  ], time);
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(10,16,28,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', w / 2, h / 2 - 10);
  ctx.fillStyle = '#f2ede0';
  ctx.font = '17px sans-serif';
  ctx.fillText('Press P to keep flying · R to restart the sortie', w / 2, h / 2 + 26);
}
