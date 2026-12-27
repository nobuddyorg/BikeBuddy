import { parseLineStyle } from '../lib/lineStyle.js';
import { readStored, store } from './deviceStorage.js';

const STORAGE_KEY = 'bikebuddy-line-style';

export const loadLineStyle = () => parseLineStyle(readStored(STORAGE_KEY));

export const saveLineStyle = (style) => store(STORAGE_KEY, JSON.stringify(style));
