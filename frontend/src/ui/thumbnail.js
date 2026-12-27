/** The small picture of a photo, else the photo itself. @param {{ url: string, thumbUrl?: string }} photo */
export function createThumbnail({ url, thumbUrl }) {
  const image = document.createElement('img');
  image.className = 'image-thumb';
  image.alt = '';
  image.loading = 'lazy';
  image.src = thumbUrl ?? url;
  image.addEventListener('load', () => image.classList.add('is-loaded'));
  image.addEventListener('error', () => {
    // Photos older than thumbnails have a signed thumbUrl to a missing blob.
    if (image.getAttribute('src') === url) image.remove();
    else image.src = url;
  });
  return image;
}
