import { showElement, hideElement, isHidden } from './dom.js';

// onOpen runs once the panel shows, so it can measure and position it. The panel may stand outside the
// container, as one that must not lie inside the map.
export function wirePopover({ trigger, panel, container, onOpen = () => {}, onClose = () => {} }) {
  const isInside = (node) => container.contains(node) || panel.contains(node);
  const close = () => {
    if (isHidden(panel)) return;
    if (panel.contains(document.activeElement)) trigger.focus();
    hideElement(panel);
    trigger.setAttribute('aria-expanded', 'false');
    onClose();
  };
  const open = () => {
    showElement(panel);
    trigger.setAttribute('aria-expanded', 'true');
    onOpen();
  };

  trigger.addEventListener('click', () => (isHidden(panel) ? open() : close()));
  document.addEventListener('click', (event) => {
    if (!isInside(event.target)) close();
  });
  const leave = ({ relatedTarget }) => {
    if (relatedTarget && !isInside(relatedTarget)) close();
  };
  for (const part of new Set([container, panel])) part.addEventListener('focusout', leave);
  // Capture phase, before app.js's dialog handler, which skips an Escape a menu has used.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || isHidden(panel)) return;
      event.preventDefault();
      close();
    },
    { capture: true },
  );
  return { close };
}
