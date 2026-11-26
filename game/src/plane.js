// The Kestrel K-7: flight model and chase-view drawing.
//
// The plane flies a simple but honest model: throttle sets target speed,
// bank turns the nose (and so the track across the valley), pitch sets the
// climb or descent, and below flying speed the wing stops lifting and the
// Kestrel sinks. Fuel drains with throttle; an empty tank means a glide.

import { clamp } from './rng.js';

export const MAX_SPEED_KTS = 150;
export const STALL_SPEED_KTS = 46;
export const FUEL_MAX = 100;

export class Plane {
  constructor() {
    this.reset(0, 0);
  }

  reset(x, altitude) {
    this.x = x; // metres across the valley (absolute world x)
    this.y = altitude; // metres above the valley datum
    this.z = 0; // metres along the valley
    this.heading = 0; // degrees, 0 = straight down the valley
    this.bank = 0; // degrees, + = right wing down
    this.pitch = 0; // degrees, + = nose up
    this.speedKts = 0;
    this.throttle = 0;
    this.fuel = FUEL_MAX;
    this.damage = 0;
    this.verticalSpeed = 0; // m/s, + = climbing
    this.propAngle = 0;
    this.engineOut = false;
  }

  // World speed in m/s. Display knots are the pilot's number; the world
  // runs a little faster so a sortie takes minutes, not a quarter hour.
  get speedMs() {
    return this.speedKts * 1.2;
  }

  get altitudeFt() {
    return Math.round(1200 + this.y * 3.28084);
  }

  update(dt, controls, valley) {
    // Throttle: W/S keys, or Shift/Ctrl for fine trim.
    if (controls.throttleUp) this.throttle = clamp(this.throttle + dt * 0.7, 0, 1);
    if (controls.throttleDown) this.throttle = clamp(this.throttle - dt * 0.7, 0, 1);
    if (controls.throttleFull) this.throttle = 1;
    if (controls.throttleIdle) this.throttle = 0;

    // Fuel: the engine drinks with throttle; a dry tank glides. A full
    // tank lasts about two minutes at cruise — enough for a sortie, short
    // enough that a ring's top-up matters.
    if (this.throttle > 0 && this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - dt * (0.22 + this.throttle * 0.55));
    }
    this.engineOut = this.fuel <= 0;
    const power = this.engineOut ? 0 : this.throttle;

    // Speed chases the throttle; a glide sheds speed slowly.
    const targetSpeed = power * MAX_SPEED_KTS;
    const rate = power > 0 ? 14 : 5;
    this.speedKts += clamp(targetSpeed - this.speedKts, -rate * dt, rate * dt);
    if (this.speedKts < 0) this.speedKts = 0;

    // Bank: A/D keys or the mouse. The wing answers at every speed, but
    // sluggishly when slow.
    const agility = clamp(this.speedKts / 90, 0.45, 1);
    const bankTarget = clamp(controls.roll * 52, -55, 55);
    this.bank += (bankTarget - this.bank) * Math.min(1, dt * 3.2 * agility);

    // Pitch: arrow keys or the mouse. Nose authority fades near the stall.
    const pitchAuthority = clamp((this.speedKts - 30) / 60, 0.25, 1);
    const pitchTarget = clamp(controls.pitch * 16, -17, 17);
    this.pitch += (pitchTarget - this.pitch) * Math.min(1, dt * 2.6 * pitchAuthority);

    // The bank turns the nose; the nose sets the track across the valley.
    // Right wing down (positive bank) turns right, toward larger x.
    this.heading += this.bank * 0.16 * dt * (this.speedKts / 60);
    const headingRad = (this.heading * Math.PI) / 180;
    const forward = this.speedMs;
    this.x += Math.sin(headingRad) * forward * dt;
    this.z += Math.cos(headingRad) * forward * dt;

    // Climb and sink: pitch lifts, a slow wing sinks.
    const pitchRad = (this.pitch * Math.PI) / 180;
    let climb = forward * Math.sin(pitchRad);
    if (this.speedKts < STALL_SPEED_KTS) {
      climb -= (STALL_SPEED_KTS - this.speedKts) * 0.35;
    }
    this.verticalSpeed = climb;
    this.y += climb * dt;
    if (this.y < 0) this.y = 0;

    this.propAngle += dt * (4 + power * 38);
  }

  // Height of the ground directly under the nose.
  groundBelow(valley) {
    return valley.terrainHeight(this.z, this.x);
  }
}

// Draw the Kestrel from behind and slightly above, banked with the turn.
// The livery is cream and burnt orange with a dark cheatline; the prop is a
// translucent disc with two blurred blades, and the nav lights are lit.
export function drawPlane(ctx, plane, screenX, screenY, size, time) {
  ctx.save();
  ctx.translate(screenX, screenY);
  ctx.rotate((plane.bank * Math.PI) / 180);

  const s = size / 260; // drawing is authored at ~260 px wide
  ctx.scale(s, s);
  ctx.lineJoin = 'round';

  // Soft shadow on the ground is drawn by the renderer; here is the plane.
  // Tailplane and fin first (behind the fuselage from this angle).
  ctx.fillStyle = '#b3541e';
  ctx.beginPath(); // fin
  ctx.moveTo(0, -58);
  ctx.lineTo(-10, -96);
  ctx.lineTo(10, -96);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8f3f14';
  ctx.beginPath(); // tailplane
  ctx.moveTo(-72, -38);
  ctx.lineTo(-30, -52);
  ctx.lineTo(30, -52);
  ctx.lineTo(72, -38);
  ctx.lineTo(30, -28);
  ctx.lineTo(-30, -28);
  ctx.closePath();
  ctx.fill();

  // Main wings, slightly swept, with orange tips.
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.moveTo(-14, -30);
  ctx.lineTo(-118, 6);
  ctx.lineTo(-112, 22);
  ctx.lineTo(-14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -30);
  ctx.lineTo(118, 6);
  ctx.lineTo(112, 22);
  ctx.lineTo(14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c65a1d';
  ctx.beginPath();
  ctx.moveTo(-118, 6);
  ctx.lineTo(-96, 2);
  ctx.lineTo(-94, 18);
  ctx.lineTo(-112, 22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, 6);
  ctx.lineTo(96, 2);
  ctx.lineTo(94, 18);
  ctx.lineTo(112, 22);
  ctx.closePath();
  ctx.fill();

  // Fuselage: cream body, orange cheatline, dark belly.
  const body = ctx.createLinearGradient(0, -70, 0, 30);
  body.addColorStop(0, '#f3ead2');
  body.addColorStop(0.55, '#ecd9ac');
  body.addColorStop(1, '#c9a86a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.bezierCurveTo(20, -70, 26, -30, 24, 8);
  ctx.bezierCurveTo(23, 24, 12, 30, 0, 30);
  ctx.bezierCurveTo(-12, 30, -23, 24, -24, 8);
  ctx.bezierCurveTo(-26, -30, -20, -70, 0, -78);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c65a1d';
  ctx.beginPath();
  ctx.moveTo(-24, -6);
  ctx.quadraticCurveTo(0, 2, 24, -6);
  ctx.lineTo(24, 4);
  ctx.quadraticCurveTo(0, 12, -24, 4);
  ctx.closePath();
  ctx.fill();

  // Canopy glass.
  ctx.fillStyle = '#2e4a5e';
  ctx.beginPath();
  ctx.ellipse(0, -52, 13, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,220,240,0.55)';
  ctx.beginPath();
  ctx.ellipse(-4, -58, 5, 9, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Registration on the fin.
  ctx.fillStyle = '#f3ead2';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('K-7', 0, -82);

  // Propeller: a faint disc and two blades turning with the engine.
  ctx.save();
  ctx.translate(0, -4);
  ctx.fillStyle = 'rgba(40,40,40,0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 46, 46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(plane.propAngle);
  ctx.fillStyle = 'rgba(30,30,30,0.5)';
  ctx.beginPath();
  ctx.ellipse(0, -30, 4, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 30, 4, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Spinner.
  ctx.fillStyle = '#c65a1d';
  ctx.beginPath();
  ctx.arc(0, -4, 7, 0, Math.PI * 2);
  ctx.fill();

  // Nav lights: red port, green starboard, blinking white tail.
  ctx.fillStyle = '#ff2e2e';
  ctx.beginPath();
  ctx.arc(-116, 14, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2eff5e';
  ctx.beginPath();
  ctx.arc(116, 14, 4, 0, Math.PI * 2);
  ctx.fill();
  if (Math.floor(time * 1.6) % 2 === 0) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -96, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
