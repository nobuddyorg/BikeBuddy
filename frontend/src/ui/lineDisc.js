/** The number of a line in its colour, as on the map so in a list; what is only planned has a ring. */
export function createLineDisc({ number, colour, isPlanned = false }) {
  const disc = document.createElement('span');
  disc.className = 'line-disc';
  disc.classList.toggle('planned', isPlanned);
  disc.dataset.testid = 'line-disc';
  disc.style.setProperty('--line-colour', colour);
  disc.textContent = String(number);
  return disc;
}
