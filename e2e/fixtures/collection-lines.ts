import type { Page } from '@playwright/test';
import type { MockTour } from './api-responses';

// What lines of a collection promise whoever shows them, without the collection's panel.

interface LineSelection {
  showLines: (options: {
    lines: object[];
    onSelect: (tourId: string) => void;
    onMenu: (choice: { id: string }) => void;
  }) => void;
  selectLine: (tourId: string) => void;
}

const MODULE = '/ui/lineSelection.js';
const COLOURS = ['#1d4ed8', '#a84f08', '#0a7699', '#7e22ce'];

/** The tours as numbered lines; as the panel does, a tap on one is answered by selecting it. */
export async function showCollectionLines(page: Page, tours: MockTour[]) {
  /** The lines whose menu was asked for, in order. */
  const menus: string[] = [];
  await page.exposeFunction('hearMenu', (tourId: string) => menus.push(tourId));
  const lines = tours.map(({ id, name, heatmapData }, index) => ({
    id,
    label: name,
    parts: [heatmapData],
    number: index + 1,
    colour: COLOURS[index],
    dashed: false,
  }));
  await page.evaluate(
    async ({ path, shown }) => {
      const { selectLine, showLines } = (await import(path)) as LineSelection;
      const { hearMenu } = window as unknown as { hearMenu: (tourId: string) => void };
      showLines({ lines: shown, onSelect: selectLine, onMenu: ({ id }) => hearMenu(id) });
    },
    { path: MODULE, shown: lines },
  );
  return {
    menus,
    /** What a press on its row in the list does. */
    pressRow: async (tourId: string) =>
      page.evaluate(
        async ({ path, pressed }) => {
          const { selectLine } = (await import(path)) as LineSelection;
          selectLine(pressed);
        },
        { path: MODULE, pressed: tourId },
      ),
  };
}
