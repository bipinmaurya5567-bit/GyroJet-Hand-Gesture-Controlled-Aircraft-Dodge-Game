/**
 * PHASE 5 — HUD & COLLISION DETECTION
 * ─────────────────────────────────────
 * Manages:
 *  - Real-time HUD updates (throttle bar, speed, gesture status)
 *  - Status messages (ENGAGE, HALT, HULL BREACHED)
 *  - Bounding-sphere collision detection between ship and asteroids
 *  - Hull integrity / damage counter
 *
 * ─────────────────────────────────────────────
 * TUNABLE COLLISION CONSTANTS:
 * ─────────────────────────────────────────────
 */

// Radius used for ship collision sphere (in Three.js units)
// Increase if you want "forgiveness" zone, decrease for tight hitbox
const SHIP_COLLISION_RADIUS = 1.2;

// Seconds of invincibility after a hit (not relevant for instant-kill mode)
const HIT_COOLDOWN_SEC = 0.5;

// Damage per asteroid hit — set to MAX_HP for instant Game Over on first collision
const DAMAGE_PER_HIT = 100;

// How long "HULL BREACHED" message stays visible (ms)
const STATUS_MSG_DURATION_MS = 2000;

// Maximum HP before game over
const MAX_HP = 100;

// ─────────────────────────────────────────────

import * as THREE from 'three';
import { shipMesh, asteroids, setGamePaused, gamePaused } from './phase4-scene.js';

// DOM element references
const throttleFill  = document.getElementById('throttle-fill');
const speedValue    = document.getElementById('speed-value');
const gestureStatus = document.getElementById('gesture-status');
const statusMsg     = document.getElementById('status-msg');
const hpBarFill     = document.getElementById('hp-bar-fill');
const hpValue       = document.getElementById('hp-value');

// ── "NO HAND DETECTED" banner — injected at runtime ──────────────────────────
const noHandBanner = document.createElement('div');
noHandBanner.id = 'no-hand-banner';
Object.assign(noHandBanner.style, {
  position: 'fixed',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  zIndex: '8000',
  fontFamily: '"Orbitron", "Share Tech Mono", monospace',
  fontSize: 'clamp(14px, 2.5vw, 22px)',
  fontWeight: '700',
  letterSpacing: '0.12em',
  color: '#ff4455',
  textShadow: '0 0 12px rgba(255,60,70,0.9), 0 0 30px rgba(255,40,60,0.4)',
  background: 'rgba(0,0,0,0.65)',
  border: '1px solid rgba(255,60,70,0.45)',
  borderRadius: '8px',
  padding: '10px 28px',
  pointerEvents: 'none',
  userSelect: 'none',
  display: 'none',
  animation: 'noHandPulse 1s ease-in-out infinite alternate',
});
noHandBanner.textContent = '⚠  NO HAND DETECTED';
document.body.appendChild(noHandBanner);

// Inject keyframe animation for the banner pulse
const _pulseStyle = document.createElement('style');
_pulseStyle.textContent = `
  @keyframes noHandPulse {
    from { opacity: 1; text-shadow: 0 0 12px rgba(255,60,70,0.9), 0 0 30px rgba(255,40,60,0.4); }
    to   { opacity: 0.45; text-shadow: 0 0 4px rgba(255,60,70,0.4); }
  }
`;
document.head.appendChild(_pulseStyle);
// ─────────────────────────────────────────────────────────────────────────────

// State
let hp = MAX_HP;
let lastHitTime = -Infinity;
let statusMsgTimer = null;
let _onGameOverCb = null;  // registered by main.js

/** Register a callback to fire when HP reaches 0. */
export function onGameOver(cb) { _onGameOverCb = cb; }

/** Resets HP and bar back to full — called by Try Again. */
export function resetHP() {
  hp = MAX_HP;
  lastHitTime = -Infinity;
  hpBarFill.style.width = '100%';
  hpBarFill.style.background = 'linear-gradient(to right, #ff4455, #ff8800)';
  hpBarFill.style.animation = '';
  hpValue.textContent = `${MAX_HP} HP`;
  setGamePaused(false);
}

/**
 * Call once per frame from main.js's render loop.
 *
 * @param {object} controls  - { yaw, pitch, roll, throttle, gesture, hasHand }
 * @param {number} delta     - Frame delta time in seconds
 * @param {number} shipSpeed - Current ship forward speed (from Phase 4)
 */
export function updateHUD(controls, delta, shipSpeed = 12) {
  const { throttle, gesture, hasHand } = controls;

  // ── Throttle bar: fill height percentage ──
  const pct = Math.round(throttle * 100);
  throttleFill.style.height = `${pct}%`;

  // ── Speed readout ──
  const displaySpeed = Math.round(shipSpeed * 10) / 10;
  // Update only the text node to avoid re-rendering the unit span
  speedValue.childNodes[0].textContent = String(displaySpeed).padStart(3, '0');

  // ── "NO HAND" banner — show/hide based on hasHand ──
  if (!hasHand) {
    noHandBanner.style.display = 'block';
    gestureStatus.textContent = 'NO HAND';
    gestureStatus.style.color = 'rgba(120,120,140,0.5)';
    gestureStatus.style.textShadow = 'none';
  } else {
    noHandBanner.style.display = 'none';
    switch (gesture) {
      case 'OPEN':
        // Gold/amber — matches the reference style
        gestureStatus.textContent = 'ENGAGE ✋';
        gestureStatus.style.color = '#ffc355';
        gestureStatus.style.textShadow =
          '0 0 8px rgba(255,180,60,0.9), 0 0 24px rgba(255,140,20,0.4)';
        break;
      case 'FIST':
        // Hot orange for brake state
        gestureStatus.textContent = 'HALT ✊';
        gestureStatus.style.color = '#ff8c00';
        gestureStatus.style.textShadow =
          '0 0 8px rgba(255,130,0,0.9), 0 0 20px rgba(255,80,0,0.3)';
        break;
      default:
        // Soft cyan for neutral cruise
        gestureStatus.textContent = 'CRUISE';
        gestureStatus.style.color = '#00d4f0';
        gestureStatus.style.textShadow =
          '0 0 8px rgba(0,210,240,0.6), 0 0 16px rgba(0,180,220,0.2)';
    }
  }

  // ► Collision detection — skip entirely when game is paused (dead state)
  if (!gamePaused) checkCollisions(delta);
}

/**
 * Check ship vs. each asteroid for sphere-sphere collision.
 */
function checkCollisions(delta) {
  if (hp <= 0) return;           // already dead — do not re-trigger game-over
  if (!shipMesh || !asteroids.length) return;

  const now = performance.now() / 1000;
  if (now - lastHitTime < HIT_COOLDOWN_SEC) return; // still in cooldown

  const shipPos = shipMesh.position;
  const shipSphere = new THREE.Sphere(shipPos, SHIP_COLLISION_RADIUS);

  for (const asteroid of asteroids) {
    const asteroidRadius = (asteroid.userData.size || 1.5) * 0.85; // slightly smaller than visual
    const asteroidSphere = new THREE.Sphere(asteroid.position, asteroidRadius);

    if (shipSphere.intersectsSphere(asteroidSphere)) {
      onHullBreach(asteroid, now);
      break; // only register one hit per frame
    }
  }
}

/**
 * Called when the ship collides with an asteroid.
 */
function onHullBreach(asteroid, now) {
  lastHitTime = now;
  hp = Math.max(0, hp - DAMAGE_PER_HIT);

  console.warn('[Phase 5] 💥 HULL BREACHED! HP:', hp);

  // ── Show "HULL BREACHED" message ──
  showStatusMsg('⚡ HULL BREACHED');

  // ── Update HP bar ──
  const hpPct = (hp / MAX_HP) * 100;
  hpBarFill.style.width = `${hpPct}%`;
  hpValue.textContent = `${hp} HP`;

  // Change bar color as HP drops
  if (hp > 60) {
    hpBarFill.style.background = 'linear-gradient(to right, #ff4455, #ff8800)';
  } else if (hp > 30) {
    hpBarFill.style.background = 'linear-gradient(to right, #ff8800, #ffcc00)';
  } else {
    hpBarFill.style.background = 'linear-gradient(to right, #ff0000, #ff4455)';
    // Critical HP — pulse effect
    hpBarFill.style.animation = 'none';
  }

  // ── Flash ship red ──
  flashShipDamage();

  // ── Push asteroid away (visual feedback) ──
  const dir = asteroid.position.clone().sub(shipMesh.position).normalize();
  asteroid.position.addScaledVector(dir, 5);

  // ► Game over check
  if (hp <= 0) {
    setGamePaused(true);
    if (_onGameOverCb) _onGameOverCb();
  }
}

/**
 * Briefly flashes the ship's materials red to signal damage.
 */
function flashShipDamage() {
  if (!shipMesh) return;

  const origColors = [];
  shipMesh.traverse(child => {
    if (child.isMesh && child.material) {
      origColors.push({ mesh: child, color: child.material.color.clone(), emissive: child.material.emissive?.clone() });
      child.material.color.set(0xff2222);
      if (child.material.emissive) child.material.emissive.set(0xff0000);
    }
  });

  setTimeout(() => {
    origColors.forEach(({ mesh, color, emissive }) => {
      mesh.material.color.copy(color);
      if (mesh.material.emissive && emissive) mesh.material.emissive.copy(emissive);
    });
  }, 200); // flash lasts 200ms
}

/**
 * Shows a centered status message that auto-hides after STATUS_MSG_DURATION_MS.
 *
 * @param {string} message
 */
export function showStatusMsg(message) {
  statusMsg.textContent = message;
  statusMsg.classList.add('visible');

  if (statusMsgTimer) clearTimeout(statusMsgTimer);
  statusMsgTimer = setTimeout(() => {
    statusMsg.classList.remove('visible');
  }, STATUS_MSG_DURATION_MS);
}

/** Returns current HP for external use. */
export function getHP() { return hp; }
