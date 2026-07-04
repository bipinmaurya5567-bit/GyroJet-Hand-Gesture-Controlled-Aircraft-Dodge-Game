/**
 * PHASE 3 — GESTURE MAPPING
 * ──────────────────────────
 * Converts raw MediaPipe landmark data into clean flight control values.
 *
 * OUTPUT (updated every frame via .update(trackingData)):
 *   {
 *     yaw:      number  [-1..1]  left/right steering
 *     pitch:    number  [-1..1]  up/down steering
 *     roll:     number  [-1..1]  hand tilt banking
 *     throttle: number  [0..1]   thrust amount
 *     gesture:  string  'OPEN' | 'FIST' | 'NEUTRAL'
 *   }
 *
 * ─────────────────────────────────────────────
 * TUNABLE CONSTANTS — edit these to feel right:
 * ─────────────────────────────────────────────
 */

// Dead zone: fraction of frame around center where steering = 0
// Increase if ship drifts when hand is "resting" near center
const DEAD_ZONE = 0.12;             // 12% of frame width/height on each side

// Roll: how many degrees of hand tilt = full roll input
// Decrease to make roll more sensitive (e.g. 30), increase for less (e.g. 60)
const ROLL_MAX_DEG = 45;            // degrees of tilt → maps to ±1 roll

// Finger extension thresholds (normalized landmark distance to palm center)
// If distance > OPEN_THR  → finger is "extended" (open palm)
// If distance < CURL_THR  → finger is "curled" (fist)
// You can inspect logged distances to calibrate these for your hand size
const FINGER_OPEN_THR = 0.12;      // distance threshold for "open" finger
const FINGER_CURL_THR = 0.08;      // distance threshold for "curled" finger

// Smoothing: lerp factor applied to continuous inputs each frame
// 0.0 = frozen (infinite smoothing), 1.0 = instant (no smoothing)
// Lower = smoother but laggy. Higher = responsive but jittery.
const LERP_FACTOR = 0.18;          // ~18% blend per frame toward target

// Fingertip landmark indices (MediaPipe)
const FINGERTIP_INDICES = [4, 8, 12, 16, 20]; // thumb, index, middle, ring, pinky

// ──────────────────────────────────────────────

export class GestureController {
  constructor() {
    // Smoothed output values (start neutral)
    this.yaw      = 0;
    this.pitch    = 0;
    this.roll     = 0;
    this.throttle = 0.5; // start at half throttle
    this.gesture  = 'NEUTRAL';
    this._hasHand = false;
    this.palmCenter = { x: 0.5, y: 0.5 };
  }

  /**
   * Call once per frame with the tracking data from Phase 2.
   * Pass null when no hand is detected.
   *
   * @param {object|null} trackingData  - { landmarks, palmCenter, handAngle }
   * @returns {{ yaw, pitch, roll, throttle, gesture, hasHand, palmCenter }}
   */
  update(trackingData) {
    if (!trackingData || !trackingData.landmarks) {
      // No hand visible — decay inputs toward neutral
      this.yaw      = lerp(this.yaw,   0,   LERP_FACTOR * 0.5);
      this.pitch    = lerp(this.pitch, 0,   LERP_FACTOR * 0.5);
      this.roll     = lerp(this.roll,  0,   LERP_FACTOR * 0.5);
      this.throttle = lerp(this.throttle, 0.5, LERP_FACTOR * 0.3);
      this.gesture  = 'NEUTRAL';
      this._hasHand = false;
      this.palmCenter = { x: 0.5, y: 0.5 };
      return this._output();
    }

    this._hasHand = true;
    const { landmarks, palmCenter, handAngle } = trackingData;
    this.palmCenter = palmCenter;

    // ── YAW (left/right based on palm X position) ──
    // palmCenter.x is normalized [0..1]; center = 0.5
    // Note: video is mirrored, so x=0 is user's RIGHT, x=1 is user's LEFT
    // We flip the sign so moving hand left = yaw left (negative)
    const rawYaw = -(palmCenter.x - 0.5) * 2; // map [0..1] → [1..-1]
    const targetYaw = applyDeadZone(rawYaw, DEAD_ZONE);

    // ── PITCH (up/down based on palm Y position) ──
    // y=0 is top of frame, y=1 is bottom
    // Hand moves UP (y decreases) = pitch up (positive)
    const rawPitch = -(palmCenter.y - 0.5) * 2; // map [0..1] → [1..-1]
    const targetPitch = applyDeadZone(rawPitch, DEAD_ZONE);

    // ── ROLL (hand tilt angle) ──
    // handAngle is in degrees; map ±ROLL_MAX_DEG to ±1
    const targetRoll = clamp(handAngle / ROLL_MAX_DEG, -1, 1);

    // ── GESTURE DETECTION: open palm vs. fist ──
    const fingerState = detectFingerState(landmarks, palmCenter);

    // ── THROTTLE from gesture ──
    let targetThrottle;
    if (fingerState === 'OPEN') {
      targetThrottle = 1.0; // full thrust
    } else if (fingerState === 'FIST') {
      targetThrottle = 0.0; // brake / halt
    } else {
      targetThrottle = 0.5; // neutral cruise
    }

    // ── Apply lerp smoothing to all continuous inputs ──
    this.yaw      = lerp(this.yaw,      targetYaw,      LERP_FACTOR);
    this.pitch    = lerp(this.pitch,    targetPitch,    LERP_FACTOR);
    this.roll     = lerp(this.roll,     targetRoll,     LERP_FACTOR);
    this.throttle = lerp(this.throttle, targetThrottle, LERP_FACTOR * 0.5); // throttle slower
    this.gesture  = fingerState;

    return this._output();
  }

  _output() {
    return {
      yaw:      this.yaw,
      pitch:    this.pitch,
      roll:     this.roll,
      throttle: this.throttle,
      gesture:  this.gesture,
      hasHand:  this._hasHand,
      palmCenter: this.palmCenter,
    };
  }
}

// ── Helper: detect finger open/fist state ──
function detectFingerState(landmarks, palmCenter) {
  let openCount = 0;
  let curlCount = 0;

  for (const tipIdx of FINGERTIP_INDICES) {
    const tip = landmarks[tipIdx];
    const dist = distance2D(tip, palmCenter);

    // Log distances so you can calibrate thresholds
    // console.log(`[Phase 3] Fingertip ${tipIdx} dist to palm:`, dist.toFixed(4));

    if (dist > FINGER_OPEN_THR) openCount++;
    if (dist < FINGER_CURL_THR) curlCount++;
  }

  if (openCount >= 4) return 'OPEN';   // 4+ fingers extended = open palm
  if (curlCount >= 4) return 'FIST';   // 4+ fingers curled = fist
  return 'NEUTRAL';
}

// ── Math helpers ──

/**
 * Applies a centered dead zone to a value in [-1, 1].
 * Values within ±deadZone of 0 return 0.
 * Values outside are rescaled to fill the full [-1, 1] range.
 */
function applyDeadZone(value, deadZone) {
  const abs = Math.abs(value);
  if (abs < deadZone) return 0;
  // Rescale: map [deadZone..1] → [0..1]
  const rescaled = (abs - deadZone) / (1 - deadZone);
  return Math.sign(value) * clamp(rescaled, 0, 1);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function distance2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
