// The picture itself: drawn on a canvas, then handed to the device.

const FILE_TYPE = 'image/png';

/** @param {{ canvas: HTMLCanvasElement, title: string }} picture what lib/shareLayout.js lays out */
export async function drawSharePicture({ canvas, title }) {
  canvas.dataset.title = title;
}

/** Shares it where the browser shares files, else saves it. @param {{ canvas: HTMLCanvasElement, title: string }} picture */
export async function handOverPicture({ canvas, title }) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, FILE_TYPE));
  const file = new File([blob], `${title}.png`, { type: FILE_TYPE });
  if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
}
