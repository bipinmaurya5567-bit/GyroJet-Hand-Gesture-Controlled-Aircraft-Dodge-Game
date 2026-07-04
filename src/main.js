/**
 * MAIN ENTRY POINT — Ring Runner
 * ────────────────────────────────
 * Orchestrates all 5 phases in order:
 *
 *  Phase 1: Start webcam feed
 *  Phase 2: Initialize MediaPipe hand tracking
 *  Phase 3: Create gesture controller
 *  Phase 4: Initialize Three.js scene
 *  Phase 5: Start HUD + collision updates
 *
 * If any phase fails, an error is shown and later phases still attempt to run
 * where possible (e.g. 3D scene works without hand tracking as a fallback).
 */

import { startWebcam }        from './phase1-webcam.js';
import { initHandTracking }   from './phase2-mediapipe.js';
import { GestureController }  from './phase3-gestures.js';
import { initScene, updateScene, resetScene, gamePaused } from './phase4-scene.js';
import { updateHUD, showStatusMsg, onGameOver, resetHP } from './phase5-hud.js';

// ── DOM References ────────────────────────────────────────────────────────────
const videoEl        = document.getElementById('webcam');
const landmarkCanvas = document.getElementById('landmark-canvas');
const gameCanvas     = document.getElementById('game-canvas');
const camError       = document.getElementById('cam-error');
const camErrorMsg    = document.getElementById('cam-error-msg');
const loadingScreen  = document.getElementById('loading-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const tryAgainBtn    = document.getElementById('try-again-btn');

// ── Shared state ──────────────────────────────────────────────────────────────
const gestureCtrl = new GestureController();
let latestControls = gestureCtrl.update(null); // start with neutral controls
let sceneControls  = null; // reference to initScene return value
let currentShipSpeed = 12; // updated from scene each frame

// ─ Game-Over wiring ─
onGameOver(() => {
  gameOverScreen.classList.add('visible');
});

tryAgainBtn.addEventListener('click', () => {
  gameOverScreen.classList.remove('visible');
  resetScene();
  resetHP();
  if (sceneControls) sceneControls.setControls(gestureCtrl.update(null));
});

// ── Startup ───────────────────────────────────────────────────────────────────
async function main() {
  console.log('[Main] 🚀 Ring Runner starting...');

  // ── PHASE 4: Start Three.js scene immediately (no camera needed for 3D) ──
  // We pass an onFrame callback so Phase 5 HUD updates on every render tick
  try {
    sceneControls = initScene(gameCanvas, (delta, controls) => {
      // This runs inside the Three.js animation loop
      // currentShipSpeed is computed inside phase4 — we read it via a getter if needed
      // For now estimate from throttle
      const thr = latestControls.throttle;
      currentShipSpeed = thr < 0.1 ? 2 : thr > 0.85 ? 22 : 12;
      updateHUD(latestControls, delta, currentShipSpeed);
    });

    // Push initial controls to the scene
    sceneControls.setControls(latestControls);

    console.log('[Main] ✅ Phase 4 (Three.js scene) initialized.');
  } catch (err) {
    console.error('[Main] Phase 4 failed:', err);
  }

  // ── PHASE 1: Start webcam ──
  let webcamOk = false;
  try {
    await startWebcam(videoEl);
    webcamOk = true;
    console.log('[Main] ✅ Phase 1 (webcam) initialized.');
  } catch (err) {
    console.error('[Main] Phase 1 failed:', err.message);
    showCameraError(err.message);
    // Webcam failed — game still renders, just without gesture control
  }

  // ── Dismiss loading screen ──
  setTimeout(() => {
    loadingScreen.classList.add('fade-out');
    setTimeout(() => { loadingScreen.style.display = 'none'; }, 900);
  }, webcamOk ? 2600 : 500); // wait for loading bar animation if webcam ok

  if (!webcamOk) return; // skip MediaPipe if no camera

  // ── PHASE 2: Initialize hand tracking ──
  try {
    await initHandTracking(videoEl, landmarkCanvas, (trackingData) => {
      // This fires every frame from MediaPipe (~30fps)

      // ── PHASE 3: Map landmarks to controls ──
      latestControls = gestureCtrl.update(trackingData);

      // Push into Three.js loop — skip when paused (game-over state)
      if (sceneControls && !gamePaused) {
        sceneControls.setControls(latestControls);
      }
    });

    console.log('[Main] ✅ Phase 2 (MediaPipe) + Phase 3 (gestures) initialized.');
    showStatusMsg('SYSTEMS ONLINE');
  } catch (err) {
    console.error('[Main] Phase 2/3 failed:', err.message);
    showCameraError(
      'Hand tracking failed to initialize. ' +
      'Check your internet connection (MediaPipe loads from CDN).\n\n' +
      err.message
    );
  }
}

// ── Error display helper ───────────────────────────────────────────────────────
function showCameraError(message) {
  camErrorMsg.textContent = message;
  camError.style.display = 'block';
}

// ── Kick off ──────────────────────────────────────────────────────────────────
main().catch(err => {
  console.error('[Main] Unhandled startup error:', err);
  showCameraError(`Startup error: ${err.message}`);
});
