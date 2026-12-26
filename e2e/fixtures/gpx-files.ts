// GPX files as a satnav or a tour portal writes them.
import type { TextFile } from '../pages/trip-import';

type Position = [number, number];

/** Going north from there: a point about every two hundred metres. */
export const northFrom = ([lat, lon]: Position, km: number): Position[] =>
  Array.from({ length: Math.round(km * 5) + 1 }, (_, index) => [
    Number((lat + index * 0.0018).toFixed(5)),
    Number((lon + Math.sin(index / 25) * 0.01).toFixed(5)),
  ]);

export function gpxFile({ name, points }: { name: string; points: Position[] }): TextFile {
  const track = points.map(
    ([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"><ele>300</ele></trkpt>`,
  );
  const text = `<?xml version="1.0"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${name}</name><trkseg>${track.join('')}</trkseg></trk></gpx>`;
  return {
    name: `${name}.gpx`,
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(text),
  };
}
