// @ts-check

import { linesNear, sectionsOf } from './linePicking.js';
import { flattening } from './tourMatching.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {import('./routeSection.js').Point} Point on a flat map, in kilometres */
/** @typedef {Point & { km: number, along: number }} Piece the middle of a short piece of a line, its length and how far into the line it is */

/** Two ways along one road are never drawn quite alike. */
const SAME_ROAD_KM = 0.03;
/** Nearer than that along the line it is a hairpin, not the way back. */
const HAIRPIN_KM = 1;
/** The outline of a ride leaves out more than a route does. */
const KNOWN_ROAD_KM = 0.1;

/** @param {Point[]} line @param {number} mostKm of a piece @returns {Piece[]} */
function piecesOf(line, mostKm) {
  let passedKm = 0;
  return line.slice(1).flatMap((to, index) => {
    const from = line[index];
    const lengthKm = Math.hypot(to.x - from.x, to.y - from.y);
    const startsAt = passedKm;
    passedKm += lengthKm;
    const count = Math.ceil(lengthKm / mostKm);
    return Array.from({ length: count }, (_, piece) => {
      const share = (piece + 0.5) / count;
      return {
        x: from.x + share * (to.x - from.x),
        y: from.y + share * (to.y - from.y),
        km: lengthKm / count,
        along: startsAt + share * lengthKm,
      };
    });
  });
}

/** How much of a line this holds for, from 0 to 1. @param {Piece[]} pieces @param {(piece: Piece) => boolean} holds */
function shareOf(pieces, holds) {
  const sumKm = (/** @type {Piece[]} */ some) => some.reduce((sum, { km }) => sum + km, 0);
  // One that stays in its place has no length.
  return sumKm(pieces.filter(holds)) / (sumKm(pieces) || 1);
}

/** A line is no more exact than that. */
const inMetres = (/** @type {number} */ km) => Math.round(1000 * km);
const squareOf = (/** @type {number} */ km) => Math.floor(km / SAME_ROAD_KM);

/** By squares as wide as two ways along one road are apart: only those around a place are looked at. @param {Piece[]} pieces */
function inSquares(pieces) {
  /** @type {Map<string, Piece[]>} */
  const squares = new Map();
  for (const piece of pieces) {
    const key = `${squareOf(piece.x)},${squareOf(piece.y)}`;
    const square = squares.get(key);
    if (square) square.push(piece);
    else squares.set(key, [piece]);
  }
  return squares;
}

/** How much of a loop leads along a road it takes twice. @param {LatLon[]} points */
export function shareTwice(points) {
  const pieces = piecesOf(points.map(flattening(points[0][0])), SAME_ROAD_KM);
  const squares = inSquares(pieces);
  return shareOf(pieces, ({ x, y, along }) => {
    const isOtherWay = (/** @type {Piece} */ other) =>
      inMetres(Math.abs(other.along - along)) > inMetres(HAIRPIN_KM) &&
      inMetres(Math.hypot(other.x - x, other.y - y)) <= inMetres(SAME_ROAD_KM);
    const [column, row] = [squareOf(x), squareOf(y)];
    return [column - 1, column, column + 1].some((east) =>
      [row - 1, row, row + 1].some((north) => squares.get(`${east},${north}`)?.some(isOtherWay)),
    );
  });
}

/** How much of a loop leads along these lines. @param {LatLon[]} points @param {LatLon[][]} ridden */
export function shareRidden(points, ridden) {
  const flatten = flattening(points[0][0]);
  const lines = ridden.map((line, index) => ({
    id: String(index),
    sections: sectionsOf(line.map(flatten)),
  }));
  return shareOf(
    piecesOf(points.map(flatten), KNOWN_ROAD_KM),
    (point) => linesNear({ lines, point, reachPx: KNOWN_ROAD_KM }).length > 0,
  );
}
