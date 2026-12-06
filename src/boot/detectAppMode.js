import { parsePlayMediaFromLocation } from '../utils/playMediaUrl';

/** @returns {'drive' | 'player'} */
export function detectAppMode(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) {
    return 'drive';
  }
  return parsePlayMediaFromLocation(loc) ? 'player' : 'drive';
}