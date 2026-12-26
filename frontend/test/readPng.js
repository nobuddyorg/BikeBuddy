// The pixels of a PNG as a canvas answers them, for the real pictures in weatherAnswers/.
// https://www.w3.org/TR/png-3/: only the two kinds the service sends, eight bits each of red, green,
// blue and alpha, or four bits a pixel that name a colour of a list; neither interlaced.
import { inflateSync } from 'node:zlib';

const TRUE_COLOUR = 0x08060000;
const LISTED_COLOUR = 0x04030000;

function chunksOf(png) {
  const chunks = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    chunks.push({
      type: png.toString('latin1', at + 4, at + 8),
      data: png.subarray(at + 8, at + 8 + length),
    });
    at += length + 12;
  }
  return chunks;
}

function nearestOf(left, above, corner) {
  const guess = left + above - corner;
  const [byLeft, byAbove, byCorner] = [left, above, corner].map((one) => Math.abs(guess - one));
  if (byLeft <= byAbove && byLeft <= byCorner) return left;
  return byAbove <= byCorner ? above : corner;
}

const PREDICTIONS = [
  () => 0,
  (left) => left,
  (left, above) => above,
  (left, above) => (left + above) >> 1,
  nearestOf,
];

/** The rows as they were before each byte was written as a difference. */
function unfilter(packed, { stride, height, step }) {
  const bytes = new Uint8ClampedArray(stride * height);
  for (let index = 0; index < bytes.length; index++) {
    const [row, column] = [Math.floor(index / stride), index % stride];
    const left = column < step ? 0 : bytes[index - step];
    const above = row === 0 ? 0 : bytes[index - stride];
    const corner = column < step || row === 0 ? 0 : bytes[index - stride - step];
    const start = row * (stride + 1);
    const predicted = PREDICTIONS[packed[start]](left, above, corner);
    bytes[index] = (packed[start + 1 + column] + predicted) & 255;
  }
  return bytes;
}

/** @param {Buffer} png */
export function readPng(png) {
  const chunks = chunksOf(png);
  const dataOf = (wanted) =>
    Buffer.concat(chunks.filter(({ type }) => type === wanted).map(({ data }) => data));
  const header = dataOf('IHDR');
  const [width, height, kind] = [0, 4, 8].map((at) => header.readUInt32BE(at));
  const packed = inflateSync(dataOf('IDAT'));
  if (kind === TRUE_COLOUR) return unfilter(packed, { stride: width * 4, height, step: 4 });
  if (kind !== LISTED_COLOUR) throw new Error('another kind of PNG');
  const [colours, alphas] = [dataOf('PLTE'), dataOf('tRNS')];
  const rows = unfilter(packed, { stride: width / 2, height, step: 1 });
  return Uint8ClampedArray.from(
    [...rows]
      .flatMap((pair) => [pair >> 4, pair & 15])
      .flatMap((entry) => [...colours.subarray(entry * 3, entry * 3 + 3), alphas[entry] ?? 255]),
  );
}
