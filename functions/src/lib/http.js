// @ts-check
'use strict';

/**
 * Every error body the API sends: an i18n key the frontend translates (frontend/src/locales/),
 * never prose. A parity test holds each key to all seven locales.
 */
const ERROR_KEYS = Object.freeze({
  unauthorized: 'errors.unauthorized',
  invalidId: 'errors.invalidId',
  tourNotFound: 'errors.tourNotFound',
  imageNotFound: 'errors.imageNotFound',
  invalidUpload: 'errors.invalidUpload',
  noFile: 'errors.noFile',
  fileSize: 'errors.fileSize',
  imageType: 'errors.imageType',
  imageUnreadable: 'errors.imageUnreadable',
  tourImageLimit: 'errors.tourImageLimit',
  gpxInvalid: 'errors.gpxInvalid',
  gpxNoTrack: 'errors.gpxNoTrack',
  tourName: 'errors.tourName',
  tourDescription: 'errors.tourDescription',
  tourDate: 'errors.tourDate',
  tourInvalid: 'errors.tourInvalid',
  pageInvalid: 'errors.pageInvalid',
  rateLimited: 'errors.rateLimited',
  exportRateLimited: 'errors.exportRateLimited',
  mapRateLimited: 'errors.mapRateLimited',
  tourLimit: 'errors.tourLimit',
  storageLimit: 'errors.storageLimit',
  profileInvalid: 'errors.profileInvalid',
  routeInvalid: 'errors.routeInvalid',
  routeRateLimited: 'errors.routeRateLimited',
  routeNotFound: 'errors.routeNotFound',
  routingUnavailable: 'errors.routingUnavailable',
  planInvalid: 'errors.planInvalid',
  planLimit: 'errors.planLimit',
  planNotFound: 'errors.planNotFound',
  planChanged: 'errors.planChanged',
  collectionInvalid: 'errors.collectionInvalid',
  collectionLimit: 'errors.collectionLimit',
  collectionNotFound: 'errors.collectionNotFound',
  collectionChanged: 'errors.collectionChanged',
  collectionRateLimited: 'errors.collectionRateLimited',
  collectionRouteLimit: 'errors.collectionRouteLimit',
  dayNotFound: 'errors.dayNotFound',
  dayIncomplete: 'errors.dayIncomplete',
  dayLineMissing: 'errors.dayLineMissing',
  dayUndated: 'errors.dayUndated',
  placeInvalid: 'errors.placeInvalid',
  placeRateLimited: 'errors.placeRateLimited',
  placesUnavailable: 'errors.placesUnavailable',
  busy: 'errors.busy',
  requestRateLimited: 'errors.requestRateLimited',
  ridersFull: 'errors.ridersFull',
  ridersPaused: 'errors.ridersPaused',
  notAdmin: 'errors.notAdmin',
  limitsInvalid: 'errors.limitsInvalid',
  limitsChanged: 'errors.limitsChanged',
  riderNotFound: 'errors.riderNotFound',
  accountDeleted: 'errors.accountDeleted',
  unexpected: 'errors.unexpected',
});

const error = (status, message) => ({ status, jsonBody: { error: message } });
const unauthorized = () => error(401, ERROR_KEYS.unauthorized);

module.exports = { ERROR_KEYS, error, unauthorized };
