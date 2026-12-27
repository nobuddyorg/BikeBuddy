// Where a menu opens that lies over the whole window.
import { menuPlace } from '../lib/layout.js';

const MARGIN_PX = 8;
const OFFSET_PX = 4;

/** @param {{ menu: HTMLElement, anchor: { top: number, left: number, right: number, bottom: number } }} choice */
export function placeMenu({ menu, anchor }) {
  const { top, left } = menuPlace({
    anchor,
    menu: { width: menu.offsetWidth, height: menu.offsetHeight },
    viewport: {
      width: document.documentElement.clientWidth,
      height: window.innerHeight,
    },
    offset: OFFSET_PX,
    margin: MARGIN_PX,
  });
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
}
