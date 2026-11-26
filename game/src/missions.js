// The three sorties of Kestrel Ridge Run.
//
// Each mission builds its rings (or gates) along the valley, states its
// objective, and scores the flight. All three share the same valley and the
// same plane; what changes is the goal: collect rings, beat the clock, or
// put the Kestrel down gently on Runway 27.

import { RUNWAY } from './terrain.js';
import { clamp } from './rng.js';

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    tagline: 'Fly all 8 golden rings before the fuel runs dry',
  },
  {
    id: 'dash',
    name: 'Valley Dash',
    tagline: 'Six gates, one clock — fastest clean run wins',
  },
  {
    id: 'land',
    name: 'Runway Landing',
    tagline: 'Thread the guide rings, then grease it onto Runway 27',
  },
];

function ringAt(valley, z, lateral, heightAboveFloor, radius) {
  return {
    x: valley.centreX(z) + lateral,
    y: valley.floorY(z) + heightAboveFloor,
    z,
    radius,
    collected: false,
  };
}

export function buildMission(missionId, valley, seed) {
  if (missionId === 'dash') {
    const rings = [];
    for (let i = 0; i < 6; i++) {
      const z = 2200 + i * 1600;
      const lateral = (i % 2 === 0 ? -1 : 1) * (60 + (i * 37) % 140);
      rings.push(ringAt(valley, z, lateral, 120 + ((i * 53) % 90), 60));
    }
    return {
      id: 'dash',
      rings,
      runway: false,
      timeLimit: 150,
      objective: 'VALLEY DASH — pass all 6 gates',
      startAltitude: 160,
      startSpeed: 60,
      startThrottle: 0.7,
    };
  }
  if (missionId === 'land') {
    const rings = [];
    // Three guide rings lead the pilot down to the threshold.
    rings.push(ringAt(valley, 8200, -80, 190, 60));
    rings.push(ringAt(valley, 9600, 40, 140, 60));
    rings.push(ringAt(valley, 10800, 0, 100, 60));
    return {
      id: 'land',
      rings,
      runway: true,
      timeLimit: 300,
      objective: 'RUNWAY LANDING — land on Runway 27',
      startAltitude: 220,
      startSpeed: 70,
      startThrottle: 0.75,
    };
  }
  // Default: Ring Run.
  const rings = [];
  for (let i = 0; i < 8; i++) {
    const z = 1800 + i * 1500;
    const lateral = Math.sin(i * 1.7 + seed) * 150;
    rings.push(ringAt(valley, z, lateral, 110 + ((i * 61) % 110), 55));
  }
  return {
    id: 'rings',
    rings,
    runway: false,
    timeLimit: 240,
    objective: 'RING RUN — fly through all 8 rings',
    startAltitude: 150,
    startSpeed: 55,
    startThrottle: 0.7,
  };
}

// Check whether the plane just crossed a ring's plane, and score it.
export function checkRings(mission, plane, prevZ, onRing, onMiss) {
  for (const ring of mission.rings) {
    if (ring.collected) continue;
    if (prevZ < ring.z && plane.z >= ring.z) {
      const dx = plane.x - ring.x;
      const dy = plane.y - ring.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < ring.radius) {
        ring.collected = true;
        onRing(ring);
      } else {
        onMiss(ring);
      }
    }
  }
}

// A landing counts when the wheels touch the strip gently, wings level,
// slow enough, and inside the runway's edges.
export function landingCheck(valley, plane) {
  const onStrip = plane.z >= RUNWAY.z0 && plane.z <= RUNWAY.z1;
  const centred = Math.abs(plane.x - valley.runwayX) < RUNWAY.width / 2 - 6;
  const gentle = plane.verticalSpeed > -4.5;
  const level = Math.abs(plane.bank) < 14;
  const slow = plane.speedKts < 95;
  if (onStrip && centred && gentle && level && slow) {
    const quality = clamp(1 - Math.abs(plane.verticalSpeed) / 4.5, 0, 1)
      * clamp(1 - Math.abs(plane.bank) / 14, 0, 1)
      * clamp(1 - Math.abs(plane.x - valley.runwayX) / 26, 0, 1);
    return { landed: true, quality };
  }
  return { landed: false, quality: 0 };
}

export function missionProgress(mission) {
  const done = mission.rings.filter((r) => r.collected).length;
  return `${done}/${mission.rings.length} rings`;
}
