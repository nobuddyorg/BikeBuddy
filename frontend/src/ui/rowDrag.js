// Dragging a row of a list to another place in it.
import { dropIndex, edgeScrollSpeed, exceedsTolerance } from '../lib/gestures.js';
import { moveStop } from '../lib/planner.js';
import { createClickGuard } from './clickGuard.js';

// Less is a press on the row.
const START_TOLERANCE_PX = 4;

/**
 * @param {{
 *   list: HTMLElement,
 *   placeParts: string,
 *   scrollArea: () => { scroller: Element, top: number, bottom: number },
 * }} options `placeParts` selects what in a row belongs to its place in the list, not to what it is
 *   about; `scrollArea` answers what scrolls the list, and between which heights it is seen
 */
export function createRowDrag({ list, placeParts, scrollArea }) {
  const guardAgainstReleaseClick = createClickGuard({ scope: list });
  const listTop = () => list.getBoundingClientRect().top;

  /** Scrolls towards the edge the pointer is at, as far as there are rows. */
  function scrollAtEdge({ pointerY, seconds }) {
    const { scroller, top, bottom } = scrollArea();
    const box = list.getBoundingClientRect();
    const distance = edgeScrollSpeed({ y: pointerY, top, bottom }) * seconds;
    const furthest = distance < 0 ? Math.min(0, box.top - top) : Math.max(0, box.bottom - bottom);
    scroller.scrollBy(
      0,
      distance < 0 ? Math.max(distance, furthest) : Math.min(distance, furthest),
    );
  }

  /** Lifts a row out of the list; the others make room where it would land. */
  function liftRow({ row, startY }) {
    const rows = [...list.children];
    const parts = rows.map((each) => [...each.querySelectorAll(placeParts)]);
    const looks = parts.map((each) =>
      each.map(({ textContent, style }) => ({ textContent, css: style.cssText })),
    );
    const showPosition = (index, position) =>
      parts[index].forEach((part, which) => {
        const { textContent, css } = looks[position][which];
        part.textContent = textContent;
        part.style.cssText = css;
      });
    const from = rows.indexOf(row);
    const grabbedAt = startY - listTop();
    let pointerY = startY;
    let to = from;
    let frame;
    let drawnAt;

    function draw() {
      // Layout boxes, which the transforms below leave alone.
      const boxes = rows.map(({ offsetTop: top, offsetHeight: height }) => ({ top, height }));
      const dragged = boxes[from];
      const last = boxes.at(-1);
      const offset = Math.max(
        boxes[0].top - dragged.top,
        Math.min(
          last.top + last.height - dragged.top - dragged.height,
          pointerY - listTop() - grabbedAt,
        ),
      );
      to = dropIndex({ rows: boxes, from, offset });
      const order = moveStop([...rows.keys()], { from, to });
      order.forEach((index, position) => {
        const shift = Math.sign(position - index) * dragged.height;
        // What stands beside it in the same line goes along.
        const isDragged = boxes[index].top === dragged.top;
        rows[index].style.transform = `translateY(${isDragged ? offset : shift}px)`;
        showPosition(index, position);
      });
    }

    function follow(time) {
      scrollAtEdge({ pointerY, seconds: (time - (drawnAt ?? time)) / 1000 });
      drawnAt = time;
      draw();
      frame = requestAnimationFrame(follow);
    }

    list.classList.add('reordering');
    row.classList.add('dragged');
    frame = requestAnimationFrame(follow);

    return {
      moveTo: (y) => {
        pointerY = y;
      },
      drop: () => {
        draw();
        return { from, to };
      },
      putBack: () => {
        cancelAnimationFrame(frame);
        list.classList.remove('reordering');
        row.classList.remove('dragged');
        rows.forEach((each, index) => {
          each.style.transform = '';
          showPosition(index, index);
        });
      },
    };
  }

  function followPointer({ pressed, row, button, onMove }) {
    const start = { x: pressed.clientX, y: pressed.clientY };
    const listening = new AbortController();
    let lifted;

    const listen = (type, react) =>
      window.addEventListener(
        type,
        (event) => {
          if (event.pointerId === pressed.pointerId) react(event);
        },
        { signal: listening.signal },
      );

    function end() {
      listening.abort();
      lifted?.putBack();
    }

    listen('pointermove', ({ clientX, clientY }) => {
      const distance = { dx: clientX - start.x, dy: clientY - start.y };
      if (!lifted && !exceedsTolerance({ ...distance, tolerancePx: START_TOLERANCE_PX })) return;
      lifted ??= liftRow({ row, startY: start.y });
      lifted.moveTo(clientY);
    });
    listen('pointerup', () => {
      const move = lifted?.drop();
      end();
      if (!move) return;
      guardAgainstReleaseClick();
      onMove(move);
    });
    // A cancelled touch, or a list drawn anew under the pointer.
    listen('lostpointercapture', end);
    // Escape puts the row back; whatever holds the list stays open.
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || !lifted) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        guardAgainstReleaseClick();
        end();
      },
      { signal: listening.signal, capture: true },
    );
    button.setPointerCapture(pressed.pointerId);
  }

  /** By the grip with any pointer, and with a mouse anywhere on the button: a finger there scrolls. */
  return function bindRowDrag({ row, button, grip, onMove }) {
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      if (event.pointerType !== 'mouse' && !grip.contains(event.target)) return;
      followPointer({ pressed: event, row, button, onMove });
    });
  };
}
