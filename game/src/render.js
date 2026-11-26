// The world renderer: sky, sun, clouds, far ridges, valley floor, river,
// trees, rings and the runway, all drawn on one 2D canvas in a pseudo-3D
// chase view. The camera sits just behind and above the Kestrel and looks
// down the valley; the whole scene rolls a little with the bank so a turn
// feels like a turn.

import { Valley, SEG_LEN, RUNWAY } from './terrain.js';
import { clamp, hash2, lerp } from './rng.js';
import { drawPlane } from './plane.js';

const DRAW_SEGS = 46; // how far down the valley to draw (~9 km)
const FOCAL = 760; // projection focal length, in screen pixels

function skyGradient(ctx, w, h, pitch) {
  const top = ctx.createLinearGradient(0, 0, 0, h);
  const lift = clamp(-pitch * 6, -90, 90);
  top.addColorStop(0, '#2b4a7a');
  top.addColorStop(0.42, '#6f9ac2');
  top.addColorStop(0.62 + lift / 2000, '#e8c98f');
  top.addColorStop(1, '#f6ddb0');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, h);
}

function drawSun(ctx, w, horizonY, heading, time) {
  const sunX = w * 0.5 + ((heading * 4) % (w * 0.6)) - w * 0.1;
  const sunY = horizonY - 150 - Math.sin(time * 0.05) * 4;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  glow.addColorStop(0, 'rgba(255,236,180,0.95)');
  glow.addColorStop(0.25, 'rgba(255,214,130,0.55)');
  glow.addColorStop(1, 'rgba(255,214,130,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds(ctx, w, h, horizonY, camZ, heading, time) {
  ctx.save();
  for (let i = 0; i < 10; i++) {
    // Clouds live on two parallax layers and drift slowly with the flight.
    const layer = i % 2;
    const speed = layer === 0 ? 0.35 : 0.16;
    const span = 2600;
    const raw = (hash2(i, 900) * span + camZ * speed + time * 2) % span;
    const depth = layer === 0 ? 0.45 : 0.8;
    const cx = ((hash2(i, 901) * 1.4 - 0.2) * w + heading * 30 * depth) % (w + 320) - 160;
    const cy = horizonY - 260 * depth - hash2(i, 902) * 110;
    const cw = 55 + hash2(i, 903) * 90;
    const ch = cw * 0.3;
    const alpha = 0.32 + 0.22 * depth;
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.45, cy + ch * 0.25, cw * 0.6, ch * 0.8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.45, cy + ch * 0.3, cw * 0.55, ch * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFarRidges(ctx, w, horizonY, valley, camZ, heading) {
  for (let layer = 1; layer >= 0; layer--) {
    const base = horizonY - (layer === 0 ? 6 : 26);
    const colour = layer === 0 ? '#5d6f8a' : '#7d8aa5';
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    for (let sx = 0; sx <= w; sx += 32) {
      const worldZ = camZ + sx * 14 + layer * 5000 - heading * 60;
      const peak = valley.farRidge(worldZ, layer);
      ctx.lineTo(sx, base - peak * (layer === 0 ? 0.55 : 0.85));
    }
    ctx.lineTo(w, horizonY + 2);
    ctx.closePath();
    ctx.fill();
  }
}

// Draw one ground segment (a trapezoid of floor) and its two ridge walls.
function drawSegment(ctx, valley, segIndex, cam, focal, w, horizonY) {
  const z0 = segIndex * SEG_LEN;
  const z1 = z0 + SEG_LEN;
  const cx0 = valley.centreX(z0);
  const cx1 = valley.centreX(z1);
  const hw0 = valley.halfWidth(z0);
  const hw1 = valley.halfWidth(z1);
  const f0 = valley.floorY(z0);
  const f1 = valley.floorY(z1);
  const r0 = valley.ridgeHeight(z0);
  const r1 = valley.ridgeHeight(z1);

  const p = (x, y, z) => {
    // Clamp the depth so a segment that starts behind the camera still
    // draws: without this the ground under the nose is a hole of bare sky.
    const d = Math.max(4, z - cam.z);
    const scale = focal / d;
    return {
      x: w / 2 + (x - cam.x) * scale,
      y: horizonY + (cam.y - y) * scale,
      scale,
      depth: d,
    };
  };
  const near = z1 - cam.z;
  if (near < 4) return; // behind the camera

  const left0 = p(cx0 - hw0, f0, z0);
  const right0 = p(cx0 + hw0, f0, z0);
  const left1 = p(cx1 - hw1, f1, z1);
  const right1 = p(cx1 + hw1, f1, z1);
  if (!left0 || !right0 || !left1 || !right1) return;

  // Floor.
  ctx.fillStyle = valley.floorColour(z0, segIndex);
  ctx.beginPath();
  ctx.moveTo(left0.x, left0.y);
  ctx.lineTo(right0.x, right0.y);
  ctx.lineTo(right1.x, right1.y);
  ctx.lineTo(left1.x, left1.y);
  ctx.closePath();
  ctx.fill();

  // River ribbon where the band calls for it.
  if (valley.groundKind(z0) === 'river') {
    const rx0 = valley.riverX(z0);
    const rx1 = valley.riverX(z1);
    const a = p(rx0 - 26, f0 + 0.4, z0);
    const b = p(rx0 + 26, f0 + 0.4, z0);
    const c = p(rx1 + 26, f1 + 0.4, z1);
    const d = p(rx1 - 26, f1 + 0.4, z1);
    if (a && b && c && d) {
      ctx.fillStyle = '#5d8fc4';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Ridge walls rise from the floor edges to the ridge line.
  const wall = (side) => {
    const sign = side === 'left' ? -1 : 1;
    const base0 = side === 'left' ? left0 : right0;
    const base1 = side === 'left' ? left1 : right1;
    const top0 = p(cx0 + sign * (hw0 + 220), f0 + r0, z0);
    const top1 = p(cx1 + sign * (hw1 + 220), f1 + r1, z1);
    if (!top0 || !top1) return;
    ctx.fillStyle = valley.ridgeColour(z0, segIndex, side === 'left');
    ctx.beginPath();
    ctx.moveTo(base0.x, base0.y);
    ctx.lineTo(base1.x, base1.y);
    ctx.lineTo(top1.x, top1.y);
    ctx.lineTo(top0.x, top0.y);
    ctx.closePath();
    ctx.fill();
    // Snow cap on the highest walls.
    if (r0 > 360) {
      const cap0 = p(cx0 + sign * (hw0 + 220), f0 + r0 * 0.82, z0);
      const cap1 = p(cx1 + sign * (hw1 + 220), f1 + r1 * 0.82, z1);
      if (cap0 && cap1) {
        ctx.fillStyle = 'rgba(235,240,245,0.9)';
        ctx.beginPath();
        ctx.moveTo(cap0.x, cap0.y);
        ctx.lineTo(cap1.x, cap1.y);
        ctx.lineTo(top1.x, top1.y);
        ctx.lineTo(top0.x, top0.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  };
  wall('left');
  wall('right');
}

function drawTrees(ctx, valley, segIndex, cam, focal, w, horizonY) {
  const z = segIndex * SEG_LEN;
  for (const tree of valley.treesFor(segIndex)) {
    const top = Valley.project(cam.x, cam.y, cam.z, tree.x, valley.floorY(z) + tree.size, z, focal, w, horizonY);
    const base = Valley.project(cam.x, cam.y, cam.z, tree.x, valley.floorY(z), z, focal, w, horizonY);
    if (!top || !base) continue;
    const height = base.y - top.y;
    if (height < 2 || height > 300) continue;
    const half = height * 0.32;
    ctx.fillStyle = '#5c3a22';
    ctx.fillRect(top.x - 1, base.y - height * 0.22, 2, height * 0.22);
    if (tree.pine) {
      ctx.fillStyle = '#2f5d2e';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x - half, base.y - height * 0.2);
      ctx.lineTo(top.x + half, base.y - height * 0.2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#4a7a35';
      ctx.beginPath();
      ctx.arc(top.x, top.y + height * 0.3, half * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRing(ctx, valley, ring, cam, focal, w, horizonY, time) {
  const centre = Valley.project(cam.x, cam.y, cam.z, ring.x, ring.y, ring.z, focal, w, horizonY);
  if (!centre || centre.depth < 30) return;
  const radius = ring.radius * centre.scale;
  if (radius < 3 || radius > 900) return;
  const pulse = 0.75 + 0.25 * Math.sin(time * 3 + ring.z * 0.01);
  const glow = ctx.createRadialGradient(centre.x, centre.y, radius * 0.4, centre.x, centre.y, radius * 1.25);
  const colour = ring.collected ? 'rgba(120,220,140,0.25)' : `rgba(255,190,60,${0.22 * pulse})`;
  glow.addColorStop(0, 'rgba(255,210,90,0)');
  glow.addColorStop(1, colour);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.09);
  ctx.strokeStyle = ring.collected ? '#7ddc8a' : '#ffc93c';
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, radius * 0.03);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  // Chevron pointing through the ring.
  ctx.fillStyle = ring.collected ? '#7ddc8a' : '#ffc93c';
  const s = radius * 0.22;
  ctx.beginPath();
  ctx.moveTo(centre.x, centre.y - s * 0.4);
  ctx.lineTo(centre.x + s, centre.y + s * 0.5);
  ctx.lineTo(centre.x - s, centre.y + s * 0.5);
  ctx.closePath();
  ctx.fill();
}

function drawRunway(ctx, valley, cam, focal, w, horizonY) {
  const z0 = RUNWAY.z0;
  const z1 = RUNWAY.z1;
  const x = valley.runwayX;
  const half = RUNWAY.width / 2;
  const floor = valley.floorY(z0);
  // Clamped projection again: the strip starts behind the camera on final.
  const p = (px, pz) => {
    const d = Math.max(4, pz - cam.z);
    const scale = focal / d;
    return {
      x: w / 2 + (px - cam.x) * scale,
      y: horizonY + (cam.y - (floor + 0.6)) * scale,
      scale,
      depth: d,
    };
  };
  const a = p(x - half, z0);
  const b = p(x + half, z0);
  const c = p(x + half, z1);
  const d = p(x - half, z1);
  if (!a || !b || !c || !d) return;
  if (c.y > horizonY + 400 && a.y > horizonY + 400) return; // far below the frame
  ctx.fillStyle = '#3c3f45';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
  // Centreline dashes and threshold bars.
  ctx.fillStyle = '#f2f2f2';
  const dashes = 12;
  for (let i = 0; i < dashes; i++) {
    const t0 = i / dashes;
    const t1 = (i + 0.55) / dashes;
    const za = lerp(z0, z1, t0);
    const zb = lerp(z0, z1, t1);
    const p1 = p(x - 1.6, za);
    const p2 = p(x + 1.6, za);
    const p3 = p(x + 1.6, zb);
    const p4 = p(x - 1.6, zb);
    if (!p1 || !p2 || !p3 || !p4) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.fill();
  }
  // Runway number 27 at the near threshold, only once it is close enough
  // to read: from far away it is a speck, not a billboard.
  const num = p(x, z0 + 260);
  if (num && num.scale > 0.12) {
    ctx.fillStyle = '#f2f2f2';
    ctx.font = `bold ${Math.round(58 * num.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('27', num.x, num.y);
  }
  // Windsock and a small hangar beside the strip.
  const sock = Valley.project(cam.x, cam.y, cam.z, x + 90, floor + 26, z0 + 300, focal, w, horizonY);
  if (sock) {
    ctx.strokeStyle = '#8a8f98';
    ctx.lineWidth = Math.max(1, 3 * sock.scale * 8);
    ctx.beginPath();
    ctx.moveTo(sock.x, sock.y + 26 * sock.scale * 8);
    ctx.lineTo(sock.x, sock.y);
    ctx.stroke();
    ctx.fillStyle = '#ff7a2e';
    ctx.beginPath();
    ctx.moveTo(sock.x, sock.y);
    ctx.lineTo(sock.x + 16 * sock.scale * 8, sock.y + 3);
    ctx.lineTo(sock.x, sock.y + 6);
    ctx.closePath();
    ctx.fill();
  }
}

function drawParticles(ctx, particles, cam, focal, w, horizonY) {
  for (const pt of particles) {
    const p = Valley.project(cam.x, cam.y, cam.z, pt.x, pt.y, pt.z, focal, w, horizonY);
    if (!p) continue;
    const size = Math.max(1, pt.size * p.scale * 6);
    ctx.fillStyle = `rgba(${pt.colour},${pt.life.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Render one frame of the flying scene. `rings` are the mission's rings;
// `particles` the exhaust and smoke. The plane is drawn last, in frame.
export function renderScene(ctx, w, h, state) {
  const { valley, plane, rings, particles, time } = state;
  const cam = {
    x: plane.x,
    y: plane.y + 16,
    z: plane.z - 30,
  };
  const horizonY = h * 0.44 - plane.pitch * 7;

  ctx.save();
  // The world rolls gently with the bank; the HUD is drawn outside this.
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-plane.bank * 0.35 * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);

  skyGradient(ctx, w, h, plane.pitch);
  drawSun(ctx, w, horizonY, plane.heading, time);
  drawClouds(ctx, w, h, horizonY, cam.z, plane.heading, time);
  drawFarRidges(ctx, w, horizonY, valley, cam.z, plane.heading);

  const firstSeg = Math.max(0, Math.floor(cam.z / SEG_LEN) - 1);
  for (let i = firstSeg + DRAW_SEGS; i >= firstSeg; i--) {
    drawSegment(ctx, valley, i, cam, FOCAL, w, horizonY);
  }
  for (let i = firstSeg; i <= firstSeg + 18; i++) {
    drawTrees(ctx, valley, i, cam, FOCAL, w, horizonY);
  }

  // The plane's shadow on the ground below, so height reads at a glance.
  const groundY = valley.terrainHeight(plane.z, plane.x);
  const shadow = Valley.project(cam.x, cam.y, cam.z, plane.x, groundY + 1, plane.z, FOCAL, w, horizonY);
  if (shadow && plane.y - groundY < 260) {
    const fade = 1 - (plane.y - groundY) / 260;
    ctx.fillStyle = `rgba(20,25,15,${(0.35 * fade).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, 26 * shadow.scale * 8 * fade + 4, 8 * shadow.scale * 8 * fade + 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawRunway(ctx, valley, cam, FOCAL, w, horizonY);
  for (const ring of rings) {
    if (!ring.collected && ring.z > cam.z - 100 && ring.z < cam.z + DRAW_SEGS * SEG_LEN) {
      drawRing(ctx, valley, ring, cam, FOCAL, w, horizonY, time);
    }
  }
  drawParticles(ctx, particles, cam, FOCAL, w, horizonY);

  // The Kestrel, in frame, banking with the turn.
  const planeScreenX = w / 2 + clamp(plane.bank, -55, 55) * 0.4;
  const planeScreenY = h * 0.66 - plane.pitch * 1.2;
  drawPlane(ctx, plane, planeScreenX, planeScreenY, 250, time);

  ctx.restore();
}
