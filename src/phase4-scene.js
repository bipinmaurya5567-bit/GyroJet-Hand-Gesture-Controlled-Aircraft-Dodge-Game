/**
 * PHASE 4 � THREE.JS 3D SCENE & SHIP
 * --------------------------------------
 * FIX 1: Direct proportional rotation (no accumulation). rotation.y = yaw * MAX_ANGLE.
 * FIX 2: Positional flight box. Ship translates left/right/up/down within bounded box.
 * GRAPHICS: Two-layer parallax stars, emissive asteroid glow, FPS counter.
 */

// FIX 1  Direct proportional rotation caps (radians)
const MAX_YAW_ANGLE   = 0.40;  // max ~23 deg bank when hand at edge
const MAX_PITCH_ANGLE = 0.35;  // max nose angle

// FIX 2 — Flight box bounds (world units)
// Wider box + lower camera tracking = ship visually reaches screen corners
const FLIGHT_BOX_X  = 8.0;   // was 5.0 — more horizontal range
const FLIGHT_BOX_Y  = 5.0;   // was 3.0 — more vertical range
const POS_LERP      = 0.25;  // snappy — ship catches up in ~0.25s
const POS_DEAD_ZONE = 0.08;  // was 0.12 — tighter dead zone for full-frame reach

// CAMERA DECOUPLING — how much camera follows ship laterally.
// 0 = fixed camera (ship slides full offset). 1 = locked to ship (appears static).
// 0.15 → camera drifts only 15%, so ship travels ~85% of its world offset on-screen.
const CAM_LATERAL_FOLLOW = 0.15;

// Forward speed
const BASE_SPEED  = 12;
const BOOST_SPEED = 22;
const BRAKE_SPEED = 2;

// Camera
const CAM_OFFSET_Y = 2.8;
const CAM_OFFSET_Z = 10;
const CAM_LERP     = 0.08;  // snappier camera

// Asteroids — pool-based continuous spawner
const ASTEROID_POOL_SIZE = 10;   // reusable mesh pool (keeps draw calls low)
const ASTEROID_SPAWN_Z   = -180; // how far ahead new rocks spawn
const ASTEROID_DRIFT_SPD = 5;    // world-units/s approach speed
const SPAWN_INTERVAL     = 0.75; // seconds between recycling one asteroid to a new spawn

import * as THREE from 'three';

export let shipMesh   = null;
export let asteroids  = [];
export let sceneRef   = null;

let camera, renderer, scene;
let starFieldNear, starFieldFar;
let engineLight;
let animFrameId;
let debugOverlay = null;

let shipTargetX = 0;
let shipTargetY = 0;

// Game-over pause gate — when true the update loop skips physics/controls
export let gamePaused = false;
export function setGamePaused(v) { gamePaused = v; }

let fpsFrameCount = 0;
let fpsAccum      = 0;
let fpsDisplay    = 0;
let debugVisible  = true;    // toggled by pressing D
let debugFrameCtr = 0;       // throttle: only write DOM text every N frames
const DEBUG_UPDATE_EVERY = 4; // update overlay every 4 render frames

export function initScene(canvasEl, onFrame) {
  renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.0)); // cap at 1x for perf
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  scene = new THREE.Scene();
  sceneRef = scene;
  scene.background = new THREE.Color(0x000510);
  scene.fog = new THREE.FogExp2(0x000815, 0.006);

  camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(0, CAM_OFFSET_Y, CAM_OFFSET_Z);

  scene.add(new THREE.AmbientLight(0x334466, 4.5));   // brighter ambient so asteroid faces are lit
  const sun = new THREE.DirectionalLight(0xfff5e0, 2.8);
  sun.position.set(50, 100, -100);
  scene.add(sun);
  // Cool fill/rim light from upper-left — catches asteroid silhouette edges
  const fillLight = new THREE.DirectionalLight(0xaaccff, 1.6);
  fillLight.position.set(-80, 60, 80);
  scene.add(fillLight);

  engineLight = new THREE.PointLight(0x00aaff, 4, 18);
  engineLight.position.set(0, 0, 1.5);

  buildStarField();
  buildShip();
  buildAsteroids();
  buildNebulaPlanes();

  // Debug overlay
  debugOverlay = document.createElement('div');
  debugOverlay.id = 'debug-overlay';
  Object.assign(debugOverlay.style, {
    position: 'fixed', top: '12px', left: '12px', zIndex: '9999',
    fontFamily: 'monospace', fontSize: '12px', lineHeight: '1.65',
    color: '#00ffcc', background: 'rgba(0,0,0,0.70)',
    padding: '8px 14px', borderRadius: '6px',
    border: '1px solid rgba(0,255,200,0.25)',
    pointerEvents: 'none', userSelect: 'none', whiteSpace: 'pre',
  });
  debugOverlay.textContent = 'DEBUG: initializing... (press D to toggle)';
  document.body.appendChild(debugOverlay);

  // D key toggles the debug overlay
  window.addEventListener('keydown', (e) => {
    if (e.key === 'd' || e.key === 'D') {
      debugVisible = !debugVisible;
      debugOverlay.style.display = debugVisible ? 'block' : 'none';
    }
  });

  window.addEventListener('resize', onWindowResize);

  let lastTime = performance.now();
  let currentControls = { yaw: 0, pitch: 0, roll: 0, throttle: 0.5, gesture: 'NEUTRAL', hasHand: false };

  function animate() {
    animFrameId = requestAnimationFrame(animate);
    const now   = performance.now();
    const delta = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    fpsFrameCount++;
    fpsAccum += delta;
    if (fpsAccum >= 0.5) {
      fpsDisplay    = Math.round(fpsFrameCount / fpsAccum);
      fpsFrameCount = 0;
      fpsAccum      = 0;
    }

    updateScene(currentControls, delta);
    if (onFrame) onFrame(delta, currentControls);
    renderer.render(scene, camera);
  }

  animate();

  return {
    setControls: (c) => { currentControls = c; },
    stopScene: () => {
      cancelAnimationFrame(animFrameId);
      renderer.dispose();
      window.removeEventListener('resize', onWindowResize);
      if (debugOverlay) debugOverlay.remove();
    },
  };
}

function buildStarField() {
  starFieldNear = makeStars(600, 600, 1.2, 0.9);
  starFieldFar  = makeStars(800, 1400, 0.5, 0.6);
  scene.add(starFieldNear);
  scene.add(starFieldFar);
}

function makeStars(count, spread, size, opacity) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff, size, sizeAttenuation: true, transparent: true, opacity,
  }));
}

function buildShip() {
  const ship = new THREE.Group();

  // Bright amber body — visible against dark space, matches HUD amber accent
  const bodyMat = new THREE.MeshStandardMaterial({
    color:     0xffa040,                          // warm amber
    metalness: 0.6, roughness: 0.25,
    emissive:  new THREE.Color(0xff6000),         // orange-red inner glow
    emissiveIntensity: 0.8,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: new THREE.Color(0xffeedd), emissiveIntensity: 2.5,
    metalness: 0.2, roughness: 0.05,
  });
  const engineMat = new THREE.MeshStandardMaterial({
    color: 0x00eeff, emissive: new THREE.Color(0x00ccff), emissiveIntensity: 5.0,
  });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 3.2, 8), bodyMat);
  fuselage.rotation.x = Math.PI / 2;
  ship.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.4, 8), accentMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.3;
  ship.add(nose);

  const wingBoxGeo = new THREE.BoxGeometry(2.2, 0.08, 0.9);
  const wingBoxL = new THREE.Mesh(wingBoxGeo, bodyMat);
  wingBoxL.position.set(-1.2, 0, 0.3);
  ship.add(wingBoxL);
  const wingBoxR = wingBoxL.clone();
  wingBoxR.position.x = 1.2;
  ship.add(wingBoxR);

  const nozzleGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.4, 8);
  const nozzleL = new THREE.Mesh(nozzleGeo, engineMat);
  nozzleL.rotation.x = Math.PI / 2;
  nozzleL.position.set(-0.35, 0, 1.7);
  ship.add(nozzleL);
  const nozzleR = nozzleL.clone();
  nozzleR.position.x = 0.35;
  ship.add(nozzleR);

  const cockpitMat = new THREE.MeshStandardMaterial({
    color: 0x88ccff, transparent: true, opacity: 0.4,
    metalness: 0.1, roughness: 0,
    emissive: new THREE.Color(0x004488), emissiveIntensity: 0.5,
  });
  const cockpit = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    cockpitMat
  );
  cockpit.position.set(0, 0.28, -0.4);
  ship.add(cockpit);

  // Wing trim accent strip
  const trimMesh = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.04, 0.15), accentMat);
  trimMesh.position.set(0, -0.02, 0.3);
  ship.add(trimMesh);

  ship.add(engineLight);
  scene.add(ship);
  shipMesh = ship;
}

// ── Asteroid colour palette — LIGHT moon-rock / limestone tones ─────────────
// All lightness values > 0.55 so they stand out clearly on the dark background.
const ROCK_PALETTES = [
  { h: 0.08, s: 0.08, lMin: 0.62, lMax: 0.78 },  // pale warm tan (limestone)
  { h: 0.00, s: 0.03, lMin: 0.60, lMax: 0.80 },  // cool off-white / light grey
  { h: 0.10, s: 0.10, lMin: 0.65, lMax: 0.82 },  // sandy / pale ochre
  { h: 0.06, s: 0.06, lMin: 0.58, lMax: 0.74 },  // warm grey (moon rock)
];

/**
 * Creates one rocky asteroid mesh — graphically upgraded:
 *  • Vertex colors baked in: craters dark, ridges bright → fake surface texture
 *  • Mixed base: icosahedron OR dodecahedron for shape variety
 *  • Detail level 1–2 for more faces to displace
 *  • Flat shading + matte material = convincing low-poly rock
 */
function makeRockyAsteroidMesh() {
  const size = 0.9 + Math.random() * 2.4;

  // Mix base shapes: icosahedron (triangular faces) or dodecahedron (pentagonal)
  // Dodecahedra naturally look more like lumpy potatoes/rocks
  let geo;
  const useDodc = Math.random() < 0.45;
  if (useDodc) {
    geo = new THREE.DodecahedronGeometry(size, 0); // dodec always detail-0 (12 penta-faces)
  } else {
    const detail = Math.random() < 0.5 ? 1 : 2;  // detail-2 = 320 tris for fine bumps
    geo = new THREE.IcosahedronGeometry(size, detail);
  }

  // ── Per-vertex displacement + track displacement amount for colour ──────────
  const pos        = geo.attributes.position;
  const dispAmount = new Float32Array(pos.count); // store how much each vert moved

  for (let j = 0; j < pos.count; j++) {
    let scale;
    if (Math.random() < 0.16) {
      // ~16% pushed inward = crater pit
      scale = 0.30 + Math.random() * 0.22;   // 0.30–0.52× (deep dip)
    } else {
      // Outward ridge/bump — non-uniform per axis for lumpy feel
      scale = 0.72 + Math.random() * 0.58;   // 0.72–1.30×
    }
    dispAmount[j] = scale;  // 0 = deep crater, 1+ = raised ridge
    pos.setXYZ(
      j,
      pos.getX(j) * scale,
      pos.getY(j) * (0.55 + Math.random() * 0.60),
      pos.getZ(j) * scale,
    );
  }
  geo.computeVertexNormals();

  // ── Bake per-vertex colours — dark in craters, mid on faces, bright on ridges ─
  const pal     = ROCK_PALETTES[Math.floor(Math.random() * ROCK_PALETTES.length)];
  const baseLum = pal.lMin + Math.random() * (pal.lMax - pal.lMin);

  const vColors = new Float32Array(pos.count * 3);
  const tmpCol  = new THREE.Color();
  for (let j = 0; j < pos.count; j++) {
    const d = dispAmount[j];
    // Map displacement: craters (d~0.4) → dark; ridges (d~1.2) → bright
    const lumOffset = (d - 0.85) * 0.28;          // roughly –0.12 to +0.12
    const finalLum  = Math.max(0.10, Math.min(0.95, baseLum + lumOffset));
    tmpCol.setHSL(pal.h, pal.s + 0.04, finalLum);
    vColors[j * 3 + 0] = tmpCol.r;
    vColors[j * 3 + 1] = tmpCol.g;
    vColors[j * 3 + 2] = tmpCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,    // use the per-vertex colour array above
    metalness:    0.0,
    roughness:    0.90,    // near-matte, slight specularity so ridges catch the fill light
    flatShading:  true,    // each face lit uniformly = faceted rock look
    // Tiny emissive prevents pure-black shadow faces
    emissive:          new THREE.Color().setHSL(pal.h, 0.05, 0.05),
    emissiveIntensity: 1.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.rotX = (Math.random() - 0.5) * 0.40;
  mesh.userData.rotY = (Math.random() - 0.5) * 0.40;
  mesh.userData.rotZ = (Math.random() - 0.5) * 0.20;
  mesh.userData.size = size;
  return mesh;
}


function buildAsteroids() {
  // Stagger initial positions across the tunnel ahead so rocks arrive
  // immediately (no empty gap at game-start)
  for (let i = 0; i < ASTEROID_POOL_SIZE; i++) {
    const asteroid = makeRockyAsteroidMesh();
    // Spread staggered: first third close, rest farther out
    const frac = i / ASTEROID_POOL_SIZE;
    const spawnZ = -(30 + frac * Math.abs(ASTEROID_SPAWN_Z));
    asteroid.position.set(
      (Math.random() - 0.5) * 50,
      (Math.random() - 0.5) * 24,
      spawnZ,
    );
    asteroid.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    scene.add(asteroid);
    asteroids.push(asteroid);
  }
}

function resetAsteroid(asteroid) {
  // Recycle an asteroid to a fresh spawn position ahead of the ship
  asteroid.position.set(
    (Math.random() - 0.5) * 50,
    (Math.random() - 0.5) * 24,
    shipMesh ? shipMesh.position.z + ASTEROID_SPAWN_Z : ASTEROID_SPAWN_Z,
  );
  asteroid.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
}

function buildNebulaPlanes() {
  const colors = [0x0a0025, 0x001a33, 0x000d1a];
  for (let i = 0; i < 3; i++) {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.MeshBasicMaterial({
        color: colors[i], transparent: true, opacity: 0.3,
        side: THREE.DoubleSide, depthWrite: false,
      })
    );
    plane.position.set(
      (Math.random() - 0.5) * 200,
      (Math.random() - 0.5) * 100,
      -600 - i * 200,
    );
    plane.rotation.set(Math.random() * 0.2, Math.random() * 0.3, Math.random() * 0.1);
    scene.add(plane);
  }
}

let shipSpeed   = BASE_SPEED;
let spawnTimer  = 0;  // counts up; when >= SPAWN_INTERVAL, recycle one asteroid

/**
 * Full reset — call on "Try Again" to wipe state back to round-start.
 */
export function resetScene() {
  gamePaused = false;

  // Ship back to spawn
  if (shipMesh) {
    shipMesh.position.set(0, 0, 0);
    shipMesh.rotation.set(0, 0, 0);
  }
  shipTargetX = 0;
  shipTargetY = 0;
  shipSpeed   = BASE_SPEED;
  spawnTimer  = 0;

  // Scatter all asteroids far ahead so they don't instantly hit on retry
  for (const a of asteroids) resetAsteroid(a);

  // Return camera to spawn
  if (camera) {
    camera.position.set(0, CAM_OFFSET_Y, CAM_OFFSET_Z);
  }
}

export function updateScene(controls, delta) {
  if (!shipMesh) return;

  // When paused: freeze everything except the render (scene stays visible)
  if (gamePaused) return;

  const { yaw, pitch, roll, throttle } = controls;

  // ==========================================================
  // FIX 1 � DIRECT PROPORTIONAL ROTATION (no accumulation)
  // SET not +=. rotation always reflects current hand position.
  // ==========================================================
  shipMesh.rotation.y = -yaw   * MAX_YAW_ANGLE;
  shipMesh.rotation.x =  pitch * MAX_PITCH_ANGLE;
  shipMesh.rotation.z = -roll  * (Math.PI / 4);

  // ==========================================================
  // FIX 2 � POSITIONAL FLIGHT BOX
  // palmCenter directly maps to target XY world position.
  // ==========================================================
  const pc = controls.palmCenter;
  // Hoist debug vars so they're readable by the overlay below
  let dbgRawX = 0, dbgRawY = 0, dbgMappedX = 0, dbgMappedY = 0, dbgInDeadZone = true;
  if (pc && controls.hasHand) {
    // Convert palm [0..1] to signed [-1..1], flip X so right-hand = right-ship
    dbgRawX = -(pc.x - 0.5) * 2;
    dbgRawY = -(pc.y - 0.5) * 2;
    // Apply dead zone; returns 0 inside, rescaled [0..1] outside
    dbgMappedX = applyDeadZone(dbgRawX, POS_DEAD_ZONE);
    dbgMappedY = applyDeadZone(dbgRawY, POS_DEAD_ZONE);
    dbgInDeadZone = (dbgMappedX === 0 && dbgMappedY === 0);
    // Set target fresh every frame � no accumulation, no drift
    shipTargetX = dbgMappedX * FLIGHT_BOX_X;
    shipTargetY = dbgMappedY * FLIGHT_BOX_Y;
  } else {
    // No hand � slowly return target to center (0.03 gives ~3s drift)
    shipTargetX = lerp(shipTargetX, 0, 0.03);
    shipTargetY = lerp(shipTargetY, 0, 0.03);
  }

  shipMesh.position.x = lerp(shipMesh.position.x, shipTargetX, POS_LERP);
  shipMesh.position.y = lerp(shipMesh.position.y, shipTargetY, POS_LERP);

  // Forward speed
  const targetSpeed = throttle < 0.1 ? BRAKE_SPEED
                    : throttle > 0.85 ? BOOST_SPEED
                    : BASE_SPEED;
  shipSpeed = lerp(shipSpeed, targetSpeed, 0.08);

  // Move forward along world -Z
  shipMesh.position.z -= shipSpeed * delta;

  // Engine glow
  engineLight.intensity = 2 + (shipSpeed / BOOST_SPEED) * 5;
  engineLight.color.setHSL(0.55 + throttle * 0.1, 1, 0.6);

  // ── Continuous asteroid spawner ──────────────────────────────────────────
  // All pooled asteroids move toward the ship each frame.
  // A timer recycles the farthest-past rock to a new spawn point every
  // SPAWN_INTERVAL seconds, ensuring a steady stream with no empty gaps.
  spawnTimer += delta;

  let farthestPastIdx = -1;
  let farthestPastZ   = -Infinity;

  for (let ai = 0; ai < asteroids.length; ai++) {
    const asteroid = asteroids[ai];
    asteroid.rotation.x += asteroid.userData.rotX * delta;
    asteroid.rotation.y += asteroid.userData.rotY * delta;
    asteroid.rotation.z += asteroid.userData.rotZ * delta;

    // Drift toward ship (world-space approach)
    asteroid.position.z += ASTEROID_DRIFT_SPD * delta;

    // Track which asteroid has drifted the furthest behind the ship
    if (asteroid.position.z > shipMesh.position.z + 20) {
      if (asteroid.position.z > farthestPastZ) {
        farthestPastZ   = asteroid.position.z;
        farthestPastIdx = ai;
      }
    }
  }

  // Every SPAWN_INTERVAL seconds, recycle the oldest passed rock
  if (spawnTimer >= SPAWN_INTERVAL && farthestPastIdx !== -1) {
    spawnTimer = 0;
    resetAsteroid(asteroids[farthestPastIdx]);
  }

  // Star field parallax
  starFieldNear.position.x = lerp(starFieldNear.position.x, -shipMesh.position.x * 0.08, 0.05);
  starFieldNear.position.y = lerp(starFieldNear.position.y, -shipMesh.position.y * 0.05, 0.05);
  starFieldNear.position.z = shipMesh.position.z;
  starFieldFar.position.z  = shipMesh.position.z;

  // ── DECOUPLED CHASE CAMERA ────────────────────────────────────────────
  // Camera follows ship Z (forward) normally but only weakly follows X/Y.
  // CAM_LATERAL_FOLLOW = 0.20 means camera drifts at 20% of ship offset,
  // so the ship appears to slide 80% of its world offset across the screen.
  // lookAt is fixed to a point directly ahead of the camera — NOT at ship
  // x/y — so the camera never rotates to re-centre the ship on screen.
  const idealCamX = shipMesh.position.x * CAM_LATERAL_FOLLOW;
  const idealCamY = shipMesh.position.y * CAM_LATERAL_FOLLOW * 0.6 + CAM_OFFSET_Y;
  const idealCamZ = shipMesh.position.z + CAM_OFFSET_Z;

  camera.position.x = lerp(camera.position.x, idealCamX, CAM_LERP);
  camera.position.y = lerp(camera.position.y, idealCamY, CAM_LERP);
  camera.position.z = lerp(camera.position.z, idealCamZ, 0.12);

  // Look straight ahead (along camera's own -Z axis) — NOT at ship position
  camera.lookAt(new THREE.Vector3(
    camera.position.x,          // same X → no lateral lean
    camera.position.y - 0.3,    // slight downward nose to frame the action
    camera.position.z - 20      // fixed forward depth
  ));

  // Debug overlay — throttled to every DEBUG_UPDATE_EVERY frames to save DOM cost
  debugFrameCtr++;
  if (debugOverlay && debugVisible && debugFrameCtr >= DEBUG_UPDATE_EVERY) {
    debugFrameCtr = 0;
    const f  = (n) => (n >= 0 ? ' ' : '') + n.toFixed(4);
    const f2 = (n) => (n >= 0 ? ' ' : '') + n.toFixed(2);
    debugOverlay.textContent =
      `-- GESTURE DEBUG -------------------\n` +
      `hasHand      : ${controls.hasHand ? 'YES' : 'NO '}\n` +
      `palmCenter.x : ${pc ? f(pc.x) : '  n/a   '}  (raw webcam [0..1])\n` +
      `palmCenter.y : ${pc ? f(pc.y) : '  n/a   '}  (raw webcam [0..1])\n` +
      `------------------------------------\n` +
      `rawX (flip)  : ${f2(dbgRawX)}        mapped from palm to [-1..1]\n` +
      `rawY (flip)  : ${f2(dbgRawY)}\n` +
      `deadZone?    : ${dbgInDeadZone ? 'YES (hand near center)' : 'NO  (hand offset)'}\n` +
      `mappedX      : ${f2(dbgMappedX)}        after dead zone [0..1]\n` +
      `mappedY      : ${f2(dbgMappedY)}\n` +
      `------------------------------------\n` +
      `TARGET pos.x : ${f(shipTargetX)}  (box +/-${FLIGHT_BOX_X})\n` +
      `TARGET pos.y : ${f(shipTargetY)}  (box +/-${FLIGHT_BOX_Y})\n` +
      `ship pos.x   : ${f(shipMesh.position.x)}  (lerping to target)\n` +
      `ship pos.y   : ${f(shipMesh.position.y)}  (lerping to target)\n` +
      `------------------------------------\n` +
      `ship rot.x   : ${f(shipMesh.rotation.x)}  (pitch)\n` +
      `ship rot.y   : ${f(shipMesh.rotation.y)}  (yaw)\n` +
      `gesture      : ${controls.gesture ?? '-'}\n` +
      `------------------------------------\n` +
      `FPS          :  ${String(fpsDisplay).padStart(3)}  [D] = hide`;
  }
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function applyDeadZone(value, deadZone) {
  const abs = Math.abs(value);
  if (abs < deadZone) return 0;
  const rescaled = (abs - deadZone) / (1 - deadZone);
  return Math.sign(value) * clamp(rescaled, 0, 1);
}
