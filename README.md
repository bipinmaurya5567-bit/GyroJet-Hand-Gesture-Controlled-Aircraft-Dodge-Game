# Ring Runner — Gesture Space Shooter

Fly a 3D spaceship through asteroid fields using real-time hand gestures tracked by your webcam.

---

## Overview

Ring Runner is a browser-based 3D space flight simulation game where players steer a starship, accelerate, and brake entirely through hand movements and finger gestures. Using Three.js for responsive 3D rendering and MediaPipe Hands for client-side computer vision tracking, it processes inputs locally and runs directly inside a standard web browser. The game is structured in a five-phase modular flow, transitioning from webcam capture to interactive 3D physics and state-based HUD tracking.

---

## Demo

![Demo](path/to/demo.gif)

---

## Features

* **Hand-gesture controls**: Toggle engine states seamlessly (THRUST with open palm, BRAKE with closed fist, and CRUISE with neutral hand posture).
* **Real-time YAW/PITCH/ROLL translation**: Direct, non-accumulative mapping from palm coordinates and orientation to three-axis flight rotation and 3D flight box positioning.
* **Debug/telemetry overlay toggle (D key)**: Tap the `D` key at any point to show or hide real-time coordinate logs, target vs. current positions, gesture labels, and frame rate (FPS).
* **Decoupled chase camera**: Cinematic camera tracking that follows the ship's forward movement on the Z-axis while drifting laterally on the X/Y axes to amplify the visual flight offset.
* **Procedural asteroid pooling**: Low-poly asteroids featuring baked vertex colors (shading craters and ridges) recycled continuously through a fixed object pool.
* **State HUD and collision systems**: Real-time health tracking, red-flash hit indications, and overlay screens for loading, game over, and lost hand visibility states.

---

## Architecture

The gameplay and input processing flows through five modular scripts in sequence:

1. **Main Entry Point** ([src/main.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/main.js)): Coordinates startup, ties the 3D render loop to HUD updates, and acts as the data conduit between hand tracking and ship controls.
2. **Phase 1: Webcam Feed** ([src/phase1-webcam.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/phase1-webcam.js)): Initializes the camera hardware using `getUserMedia` and streams video to a background video element with permission and hardware error handling.
3. **Phase 2: Hand Tracking** ([src/phase2-mediapipe.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/phase2-mediapipe.js)): Integrates MediaPipe Hands via CDN, initializes a 320x240 camera worker for optimal performance, paints skeletal tracking landmarks, and extracts wrist, palm center, and rotation metrics.
4. **Phase 3: Gesture Controller** ([src/phase3-gestures.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/phase3-gestures.js)): Maps raw coordinates into flight vectors (yaw, pitch, roll, throttle) using calibrated dead zones and LERP smoothing.
5. **Phase 4: Three.js Scene** ([src/phase4-scene.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/phase4-scene.js)): Creates the 3D rendering context, procedural objects (starfields, nebulae, ship group), handles non-accumulative proportional ship rotation, and manages the asteroid spawner pool.
6. **Phase 5: HUD and State Control** ([src/phase5-hud.js](file:///c:/Users/Bipin%20Maurya/OneDrive/Documents/jet%20game/src/phase5-hud.js)): Renders structural dashboard data, monitors bounding-sphere intersections, handles damage states, flashes the ship on hits, and monitors the game over retry button.

---

## Tech Stack

* **Rendering Engine**: Three.js (`^0.185.1`)
* **Build Tool**: Vite (`^8.1.1`)
* **Computer Vision Libraries (CDN-loaded in `index.html`)**:
  * `@mediapipe/camera_utils`
  * `@mediapipe/control_utils`
  * `@mediapipe/drawing_utils`
  * `@mediapipe/hands`

---

## Installation & Setup

1. **Clone the repository**:
   ```bash
   git clone https://github.com/your-username/jet-game.git
   cd jet-game
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Run Vite development server**:
   ```bash
   npm run dev
   ```

4. **Access the application**:
   Open `http://localhost:5173` in your browser. (Note: MediaPipe requires a secure context or `localhost` to allow webcam access).

---

## Controls

| Hand Gesture / Position | Action | Description | Velocity Effect |
| :--- | :--- | :--- | :--- |
| **Open Palm** (✋) | `THRUST` | All fingers extended (4+ open) | Accelerates to **22 km/s** |
| **Closed Fist** (✊) | `BRAKE` | All fingers curled (4+ curled) | Decelerates to **2 km/s** |
| **Neutral Hand** | `CRUISE` | Relaxed hand pose | Maintains cruising speed of **12 km/s** |
| **Palm Moved Left/Right** | `YAW` | Lateral position offset | Steers ship left or right |
| **Palm Moved Up/Down** | `PITCH` | Vertical position offset | Steers ship up or down |
| **Hand Tilted Left/Right** | `ROLL` | Rotation angle from wrist to middle MCP joint | Banks the ship wings left or right |

---

## Calibration & Debug Mode

Pressing the **`D`** key toggles a detailed live telemetry overlay on screen. This contains:

* `hasHand`: Flag displaying whether a hand is currently visible.
* `palmCenter.x` & `palmCenter.y`: Normalized coordinates showing raw webcam inputs.
* `rawX` & `rawY`: Re-centered and inverted inputs.
* `deadZone?`: Active check when inputs fall in the dead zone.
* `mappedX` & `mappedY`: Calibrated coordinates applied to target translation.
* `TARGET pos` vs `ship pos`: Telemetry tracking target vs actual position.
* `ship rot.x` & `ship rot.y`: Active angular values.
* `gesture`: Identified gesture state.
* `FPS`: Current rendering frames per second.

---

## Project Folder Structure

```
jet-game/
├── public/
│   ├── favicon.svg
│   └── icons.svg
├── src/
│   ├── assets/
│   │   ├── hero.png
│   │   ├── javascript.svg
│   │   └── vite.svg
│   ├── main.js
│   ├── phase1-webcam.js
│   ├── phase2-mediapipe.js
│   ├── phase3-gestures.js
│   ├── phase4-scene.js
│   └── phase5-hud.js
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
└── README.md
```

---

## Contributing

1. Fork the project.
2. Create your feature branch (`git checkout -b feature/AmazingFeature`).
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the branch (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

---

## License

Distributed under the MIT License. See `LICENSE` for more information.
