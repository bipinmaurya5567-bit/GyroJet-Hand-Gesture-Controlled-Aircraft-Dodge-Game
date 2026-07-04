/**
 * PHASE 2 — HAND LANDMARK DETECTION
 * ───────────────────────────────────
 * Adds MediaPipe Hands on top of the Phase 1 webcam feed.
 * Draws 21 landmark dots + skeleton connections on the overlay canvas.
 * Calls onResults(data) each frame with structured tracking data.
 *
 * Requires MediaPipe loaded via CDN in index.html BEFORE this runs:
 *   window.Hands, window.Camera, window.drawConnectors, window.drawLandmarks
 *
 * MediaPipe landmark indices reference:
 *   0  = WRIST
 *   4  = THUMB_TIP
 *   5  = INDEX_FINGER_MCP
 *   8  = INDEX_FINGER_TIP
 *   9  = MIDDLE_FINGER_MCP
 *   12 = MIDDLE_FINGER_TIP
 *   13 = RING_FINGER_MCP
 *   16 = RING_FINGER_TIP
 *   17 = PINKY_MCP
 *   20 = PINKY_TIP
 */

// MediaPipe HAND_CONNECTIONS is a predefined list of [start, end] pairs
// We'll use it from the global window.HAND_CONNECTIONS injected by the CDN script

/**
 * Initializes MediaPipe hand tracking.
 *
 * @param {HTMLVideoElement}  videoEl    - The webcam video element
 * @param {HTMLCanvasElement} canvasEl   - Overlay canvas for landmark drawing
 * @param {function}          onResults  - Callback called each frame with tracking data
 * @returns {Promise<Camera>}            - The MediaPipe Camera instance (call .stop() to clean up)
 */
export async function initHandTracking(videoEl, canvasEl, onResults) {
  // Size the overlay canvas to match the video feed display size
  const resizeCanvas = () => {
    canvasEl.width  = videoEl.offsetWidth  || 240;
    canvasEl.height = videoEl.offsetHeight || 180;
  };
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  const ctx = canvasEl.getContext('2d');

  // Wait for MediaPipe globals to be available (CDN may still be loading)
  await waitForMediaPipe();

  // ── Configure MediaPipe Hands ──
  const hands = new window.Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands:     1,     // single-hand tracking — more stable, lower latency
    modelComplexity: 0,     // 0=lite (fast) — sufficient for palm-centre steering
    minDetectionConfidence: 0.50,  // lowered from 0.65 — more reliable at arm's length
    minTrackingConfidence:  0.50,  // lowered from 0.55 — reduces tracking drop-outs
  });

  // Diagnostic counters — visible in browser DevTools console
  let _frameCount = 0;
  let _noHandCount = 0;

  hands.onResults((results) => {
    // Clear the overlay canvas each frame
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    _frameCount++;
    // Log every 60 frames so you can see the callback IS firing
    if (_frameCount % 60 === 0) {
      console.log(
        `[Phase 2] onResults firing — frame #${_frameCount}, ` +
        `handsFound=${results.multiHandLandmarks?.length ?? 0}, ` +
        `noHandFrames=${_noHandCount}`
      );
    }

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      _noHandCount++;
      // No hand detected — call with null so caller can handle "no hand" state
      onResults(null);
      return;
    }
    // Hand re-acquired — reset no-hand counter
    _noHandCount = 0;

    const landmarks = results.multiHandLandmarks[0]; // first detected hand

    // ── Draw skeleton connections ──
    if (window.drawConnectors && window.HAND_CONNECTIONS) {
      window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS, {
        color: 'rgba(0, 200, 255, 0.6)',
        lineWidth: 1.5,
      });
    }

    // ── Draw landmark dots ──
    if (window.drawLandmarks) {
      window.drawLandmarks(ctx, landmarks, {
        color: 'rgba(0, 255, 180, 0.9)',
        fillColor: 'rgba(0, 100, 80, 0.5)',
        lineWidth: 1,
        radius: 3,
      });
    }

    // ── Compute derived values ──

    // Wrist position (landmark 0) — normalized [0..1]
    const wrist = { x: landmarks[0].x, y: landmarks[0].y };

    // Palm center: average of landmarks 0 (wrist), 5, 9, 13, 17 (MCP joints)
    const palmIndices = [0, 5, 9, 13, 17];
    const palmCenter = palmIndices.reduce(
      (acc, i) => ({ x: acc.x + landmarks[i].x, y: acc.y + landmarks[i].y }),
      { x: 0, y: 0 }
    );
    palmCenter.x /= palmIndices.length;
    palmCenter.y /= palmIndices.length;

    // Hand orientation angle: wrist (0) → middle finger MCP (9) vector
    // Returns degrees; 0° = pointing up, positive = clockwise tilt
    const dx = landmarks[9].x - landmarks[0].x;
    const dy = landmarks[9].y - landmarks[0].y;
    const handAngle = Math.atan2(dx, -dy) * (180 / Math.PI); // degrees

    // (palm-center and hand-angle logged by caller if needed — omitted here for perf)

    // ── Call back with structured data ──
    onResults({
      landmarks,     // all 21 landmarks: [{x, y, z}, ...]
      wrist,         // landmark[0]
      palmCenter,    // avg of [0,5,9,13,17]
      handAngle,     // degrees, wrist→MCP9 vector angle
    });
  });

  // MediaPipe Camera — 320×240 is sufficient for landmark detection and halves GPU load
  const camera = new window.Camera(videoEl, {
    onFrame: async () => {
      await hands.send({ image: videoEl });
    },
    width:  320,
    height: 240,
  });

  await camera.start();
  console.log('[Phase 2] ✅ MediaPipe hand tracking started.');

  return camera; // caller can call camera.stop() to clean up
}

/**
 * Polls until MediaPipe globals are available on window.
 * CDN scripts load asynchronously; this prevents race conditions.
 */
function waitForMediaPipe(timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = () => {
      if (window.Hands && window.Camera) {
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        reject(new Error(
          'MediaPipe failed to load within 10 seconds. ' +
          'Check your internet connection (CDN scripts must download).'
        ));
      } else {
        setTimeout(poll, 100);
      }
    };
    poll();
  });
}
