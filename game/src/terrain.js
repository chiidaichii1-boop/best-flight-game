// Meridian Valley: the terrain the Kestrel flies through.
//
// The valley is a ribbon of ground segments running along +z. Each segment
// knows the valley's centre line, its floor height, how wide the flat floor
// is, and how high the ridges rise on either side. Everything is a smooth
// function of z (plus a per-segment hash for trees and shade), so the valley
// is the same every flight and needs no stored level data.
//
// Units are metres. The runway for the landing mission sits near z = 11500.

import { clamp, hash2, lerp, smoothstep } from './rng.js';

export const SEG_LEN = 200; // metres of track per segment
export const VALLEY_END = 14000; // the valley fades into haze past here
export const RUNWAY = { z0: 11500, z1: 12700, width: 64 };

// Ground bands, in order along the valley. Each band paints the floor a
// different cover: meadow, pine forest, river flats, rock, high snow.
const BANDS = [
  { from: 0, kind: 'meadow' },
  { from: 2600, kind: 'forest' },
  { from: 5200, kind: 'river' },
  { from: 7800, kind: 'rock' },
  { from: 10200, kind: 'meadow' },
  { from: 12400, kind: 'meadow' },
];

const FLOOR_COLOURS = {
  meadow: ['#7fae56', '#77a44e', '#86b45e'],
  forest: ['#4e7d43', '#47753d', '#557f49'],
  river: ['#6f9a52', '#679252', '#7aa05a'],
  rock: ['#8a7d6d', '#837668', '#91836f'],
};

export class Valley {
  constructor(seed) {
    this.seed = seed;
    // Gentle phase offsets so each seed bends the valley differently.
    this.phaseA = hash2(seed, 11) * Math.PI * 2;
    this.phaseB = hash2(seed, 23) * Math.PI * 2;
    this.phaseC = hash2(seed, 37) * Math.PI * 2;
    this.runwayX = this.centreX(12100);
  }

  // The valley centre line wanders slowly; it flattens near the runway so
  // the strip can sit straight.
  centreX(z) {
    const bend = 560 * Math.sin(z * 0.00011 + this.phaseA)
      + 260 * Math.sin(z * 0.000041 + this.phaseB);
    const nearRunway = smoothstep(10200, 11200, z) * (1 - smoothstep(12800, 13800, z));
    return bend * (1 - nearRunway * 0.85) + this.centreXAtRunwayApprox() * nearRunway * 0.85;
  }

  centreXAtRunwayApprox() {
    return 560 * Math.sin(12100 * 0.00011 + this.phaseA)
      + 260 * Math.sin(12100 * 0.000041 + this.phaseB);
  }

  // The floor rolls over hills, then flattens for the airfield.
  floorY(z) {
    const hills = 60 * Math.sin(z * 0.00021 + this.phaseC)
      + 34 * Math.sin(z * 0.000073 + this.phaseA * 0.5);
    const flat = smoothstep(10600, 11400, z) * (1 - smoothstep(12800, 13400, z));
    return 40 + hills * (1 - flat) + 26 * flat;
  }

  // Half-width of the flat floor, in metres.
  halfWidth(z) {
    return 300 + 130 * Math.sin(z * 0.00013 + this.phaseB)
      + 60 * Math.sin(z * 0.00031 + this.phaseC);
  }

  // How high the ridges rise above the floor on either side.
  ridgeHeight(z) {
    return 230 + 150 * Math.sin(z * 0.00017 + this.phaseA)
      + 100 * Math.sin(z * 0.000061 + this.phaseB * 0.7);
  }

  groundKind(z) {
    let kind = 'meadow';
    for (const band of BANDS) {
      if (z >= band.from) kind = band.kind;
    }
    return kind;
  }

  floorColour(z, segmentIndex) {
    const kind = this.groundKind(z);
    const shades = FLOOR_COLOURS[kind];
    return shades[Math.floor(hash2(segmentIndex, 5) * shades.length)];
  }

  // The river meanders across the floor in the river band.
  riverX(z) {
    return this.centreX(z) + 150 * Math.sin(z * 0.00035 + this.phaseC);
  }

  // Height of the ground at a point: the floor inside the valley, rising
  // steeply up the walls outside it.
  terrainHeight(z, x) {
    const floor = this.floorY(z);
    const off = Math.abs(x - this.centreX(z));
    const half = this.halfWidth(z);
    if (off <= half) return floor;
    const climb = smoothstep(half, half + 260, off);
    return floor + climb * this.ridgeHeight(z);
  }

  // Trees for one segment: deterministic, a few pines and the odd oak on
  // the floor, none on the runway strip.
  treesFor(segmentIndex) {
    const z = segmentIndex * SEG_LEN;
    const trees = [];
    if (z > 10600 && z < 13000) return trees; // keep the airfield clear
    const count = 2 + Math.floor(hash2(segmentIndex, 71) * 4);
    for (let i = 0; i < count; i++) {
      const side = hash2(segmentIndex, 100 + i) < 0.5 ? -1 : 1;
      const lateral = side * (30 + hash2(segmentIndex, 200 + i) * (this.halfWidth(z) - 40));
      trees.push({
        x: this.centreX(z) + lateral,
        size: 14 + hash2(segmentIndex, 300 + i) * 22,
        pine: hash2(segmentIndex, 400 + i) < 0.7,
      });
    }
    return trees;
  }

  // Project a world point to the screen. Camera looks along +z.
  // Returns null when the point is behind the camera.
  static project(camX, camY, camZ, x, y, z, focal, screenW, horizonY) {
    const d = z - camZ;
    if (d < 2) return null;
    const scale = focal / d;
    return {
      x: screenW / 2 + (x - camX) * scale,
      y: horizonY + (camY - y) * scale,
      scale,
      depth: d,
    };
  }

  // Shade of a ridge wall: sun from the left, snow above the snow line.
  // Warm rock in the sun, cooler rock in the shade.
  ridgeColour(z, segmentIndex, leftSide) {
    const high = this.ridgeHeight(z);
    const snowy = high > 360;
    const shade = hash2(segmentIndex, leftSide ? 501 : 502);
    if (snowy) return shade < 0.5 ? '#d3dae0' : '#c6cfd7';
    const base = leftSide ? [128, 114, 96] : [96, 86, 76];
    const wobble = Math.floor((shade - 0.5) * 16);
    return `rgb(${base[0] + wobble},${base[1] + wobble},${base[2] + wobble})`;
  }

  // Far mountain silhouette heights, for the two backdrop layers. These
  // stay low on the horizon: a backdrop, not a wall.
  farRidge(z, layer) {
    const f = layer === 0 ? 0.00009 : 0.00005;
    const amp = layer === 0 ? 60 : 95;
    const base = layer === 0 ? 48 : 68;
    const phase = layer === 0 ? this.phaseB : this.phaseC;
    return base + amp * (0.5 + 0.5 * Math.sin(z * f + phase));
  }
}
