// Records a canvas while it is drawn on. A browser records in the time the video runs, and only while the page
// is seen: behind another tab the recording and the drawing both stand still.
import { everyFrame } from './everyFrame.js';
import { recordedType } from './videoSupport.js';

const FRAMES_PER_SECOND = 30;
const BITS_PER_SECOND = 5_000_000;
/** In pieces, so that a phone need not hold all of it unwritten. */
const PIECE_MS = 1000;

/** Else a phone goes dark, as nobody touches it. @returns {Promise<() => void>} lets it */
async function keepScreenOn() {
  try {
    const lock = await navigator.wakeLock.request('screen');
    return () => lock.release().catch(console.warn);
  } catch (error) {
    console.warn(error); // not offered, or refused as the battery is low
    return () => {};
  }
}

/**
 * @param {{
 *   canvas: HTMLCanvasElement, seconds: number, draw: (elapsed: number) => void,
 *   onProgress: (share: number) => void, signal: AbortSignal,
 * }} video `draw` is told the seconds since the video began
 * @returns {Promise<Blob>} rejects if it was cancelled or the browser gave up
 */
function record({ canvas, seconds, draw, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    draw(0);
    const stream = canvas.captureStream(FRAMES_PER_SECOND);
    const recorder = new MediaRecorder(stream, {
      mimeType: recordedType(),
      videoBitsPerSecond: BITS_PER_SECOND,
    });
    const pieces = [];
    let elapsed = 0;

    const stopFrames = everyFrame((passed) => {
      elapsed += passed;
      draw(Math.min(elapsed, seconds));
      onProgress(Math.min(1, elapsed / seconds));
      if (elapsed >= seconds) end();
    });
    const followPage = () => {
      if (document.hidden) recorder.pause();
      else recorder.resume();
    };
    function end() {
      stopFrames();
      document.removeEventListener('visibilitychange', followPage);
      signal.removeEventListener('abort', end);
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
    }

    recorder.addEventListener('dataavailable', ({ data }) => pieces.push(data));
    recorder.addEventListener('error', ({ error }) => {
      end();
      reject(error);
    });
    recorder.addEventListener('stop', () => {
      end();
      const video = new Blob(pieces, { type: recorder.mimeType.split(';')[0] });
      if (signal.aborted) reject(signal.reason);
      // The browser may stop by itself, as when the phone needs its encoder.
      else if (elapsed < seconds || video.size === 0) reject(new Error('The video was cut short'));
      else resolve(video);
    });
    signal.addEventListener('abort', end);
    document.addEventListener('visibilitychange', followPage);
    recorder.start(PIECE_MS);
    if (document.hidden) recorder.pause();
  });
}

/** @param {Parameters<typeof record>[0]} video */
export async function recordVideo(video) {
  const letGoDark = await keepScreenOn();
  try {
    return await record(video);
  } finally {
    letGoDark();
  }
}
