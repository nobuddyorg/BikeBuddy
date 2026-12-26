import { videoType } from '../lib/videoPlan.js';

/** What this browser records a canvas as; '' where it cannot. */
export const recordedType = () =>
  'MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype
    ? videoType((type) => MediaRecorder.isTypeSupported(type))
    : '';

export const canMakeVideo = () => recordedType() !== '';
