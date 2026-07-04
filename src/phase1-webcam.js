/**
 * PHASE 1 — RAW WEBCAM FEED
 * ─────────────────────────
 * Standalone module. Call startWebcam(videoEl) and it will:
 *  1. Request getUserMedia (video only)
 *  2. Pipe the stream to the <video> element
 *  3. Return { stream, videoEl } on success
 *  4. Throw a human-readable Error on any failure
 *
 * This module has zero dependencies on MediaPipe or Three.js.
 * To test Phase 1 in isolation, import ONLY this file.
 */

/**
 * Starts the webcam stream on the given <video> element.
 *
 * @param {HTMLVideoElement} videoEl  - The video element to stream into
 * @returns {Promise<{stream: MediaStream, videoEl: HTMLVideoElement}>}
 * @throws {Error} with a human-readable .message on failure
 */
export async function startWebcam(videoEl) {
  // Check if the browser supports getUserMedia at all
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      'Your browser does not support webcam access (getUserMedia). ' +
      'Please use Chrome or Brave.'
    );
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width:  { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',   // front-facing camera
      },
      audio: false,
    });
  } catch (err) {
    // Map DOMException names to friendly messages
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        throw new Error(
          'Camera permission was denied. ' +
          'Click the camera icon in your browser address bar and allow access, then reload.'
        );
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        throw new Error(
          'No webcam was found on this device. ' +
          'Please connect a camera and reload.'
        );
      case 'NotReadableError':
      case 'TrackStartError':
        throw new Error(
          'Your webcam is already in use by another application. ' +
          'Close other apps using the camera and reload.'
        );
      case 'OverconstrainedError':
        throw new Error(
          'The requested video constraints could not be satisfied by your webcam. ' +
          'Try a different resolution.'
        );
      case 'SecurityError':
        throw new Error(
          'Camera access was blocked due to a security restriction. ' +
          'Make sure you are running on localhost or HTTPS.'
        );
      default:
        throw new Error(`Webcam error (${err.name}): ${err.message}`);
    }
  }

  // Attach stream to the video element
  videoEl.srcObject = stream;

  // Wait for the video to actually start playing
  await new Promise((resolve, reject) => {
    videoEl.onloadedmetadata = () => {
      videoEl.play().then(resolve).catch(reject);
    };
    videoEl.onerror = () => reject(new Error('Video element failed to load the stream.'));
    // Timeout safety — if no metadata within 8s, bail
    setTimeout(() => reject(new Error('Webcam timed out waiting for video metadata.')), 8000);
  });

  console.log('[Phase 1] ✅ Webcam started', {
    width:  videoEl.videoWidth,
    height: videoEl.videoHeight,
    stream,
  });

  return { stream, videoEl };
}

/**
 * Stops all tracks of a running webcam stream.
 * Call this on cleanup (page unload, game over, etc.)
 *
 * @param {MediaStream} stream
 */
export function stopWebcam(stream) {
  if (!stream) return;
  stream.getTracks().forEach(track => track.stop());
  console.log('[Phase 1] Webcam stream stopped.');
}
