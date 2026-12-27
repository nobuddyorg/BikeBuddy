// The elements of the search; the field itself and what opens it are in dom.js.
const byId = (id) => document.getElementById(id);

export const searchForm = byId('search-form');
export const closeSearchButton = byId('btn-close-search');
export const searchClearButton = byId('btn-search-clear');
export const searchFilters = [...byId('search-filters').querySelectorAll('input')];
export const searchStatus = byId('search-status');
export const lastSearches = byId('last-searches');
export const lastSearchesTitle = byId('last-searches-title');
export const lastSearchList = byId('last-search-list');
export const searchBody = byId('search-body');
export const searchNothing = byId('search-nothing');
export const withoutFiltersButton = byId('btn-search-all');
export const emptySearchButton = byId('btn-search-empty');
export const searchLoading = byId('search-loading');
export const searchResults = byId('search-results');
export const searchFailures = byId('search-failures');
