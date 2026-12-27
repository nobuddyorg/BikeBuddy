/**
 * Calls back at each frame with the seconds since the one before, for as long as the page can be seen: what
 * runs by it stands still behind another tab.
 *
 * @param {(seconds: number) => void} onFrame
 * @returns {() => void} ends it
 */
export function everyFrame(onFrame) {
  let before;
  let request;
  const step = (now) => {
    const seconds = before === undefined ? 0 : (now - before) / 1000;
    before = now;
    request = requestAnimationFrame(step);
    onFrame(seconds);
  };
  const forget = () => {
    before = undefined;
  };
  document.addEventListener('visibilitychange', forget);
  request = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(request);
    document.removeEventListener('visibilitychange', forget);
  };
}
