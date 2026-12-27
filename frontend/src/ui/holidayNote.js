// A line on a day that is a public holiday where the rider is.
import { holidaysOfDay } from '../lib/holidays.js';
import { HOLIDAY_TABLE } from '../lib/holidayTable.js';
import { createParagraph } from './tripElements.js';
import { helperWords } from './tripSentences.js';

/** For the opened day. @type {typeof import('./tripDayWeather.js').weatherNotes} */
export function holidayNotes({ day }, { trip, dates }) {
  const date = dates.get(day.id);
  if (!date) return [];
  return holidaysOfDay({ trip, dayId: day.id, date }, HOLIDAY_TABLE).map((holiday) => {
    const text = helperWords().holiday(holiday);
    return {
      key: `holiday ${holiday.country}`,
      look: text,
      create() {
        const note = createParagraph({ className: 'trip-day-notes', text });
        note.dataset.testid = 'trip-holiday';
        return note;
      },
    };
  });
}
