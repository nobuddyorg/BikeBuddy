/** The number of a line in its colour, as on the map so in a list. */
export function createLineDisc({ number, colour }) {
  const disc = document.createElement('span');
  disc.className = 'line-disc';
  disc.dataset.testid = 'line-disc';
  disc.style.setProperty('--line-colour', colour);
  disc.textContent = String(number);
  return disc;
}
