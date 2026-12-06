/** macOS Finder–style name ordering (natural, case-insensitive). */
export const FINDER_NAME_SORT_LOCALE = 'en';

const FINDER_NAME_PART_RE = /(\d+|\D+)/g;

/**
 * Split into alternating non-digit / digit runs (case-folded for comparison).
 * @param {string} name
 * @returns {string[]}
 */
export function tokenizeFinderName(name) {
  const folded = String(name).toLocaleLowerCase(FINDER_NAME_SORT_LOCALE);
  return folded.match(FINDER_NAME_PART_RE) || [folded];
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareDigitRuns(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (na !== nb) {
    return na - nb;
  }
  if (a.length !== b.length) {
    return a.localeCompare(b, FINDER_NAME_SORT_LOCALE, { sensitivity: 'base' });
  }
  return 0;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareFinderName(a, b) {
  const aParts = tokenizeFinderName(a);
  const bParts = tokenizeFinderName(b);
  const maxLen = Math.max(aParts.length, bParts.length);

  for (let i = 0; i < maxLen; i += 1) {
    const ap = aParts[i];
    const bp = bParts[i];
    if (ap === undefined) {
      return -1;
    }
    if (bp === undefined) {
      return 1;
    }

    const aIsDigits = /^\d+$/.test(ap);
    const bIsDigits = /^\d+$/.test(bp);
    if (aIsDigits && bIsDigits) {
      const diff = compareDigitRuns(ap, bp);
      if (diff !== 0) {
        return diff;
      }
      continue;
    }

    const textCmp = ap.localeCompare(bp, FINDER_NAME_SORT_LOCALE, { sensitivity: 'base' });
    if (textCmp !== 0) {
      return textCmp;
    }
  }

  return 0;
}

/**
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} getName
 * @returns {T[]}
 */
export function sortByFinderName(items, getName) {
  return [...items].sort((left, right) => compareFinderName(getName(left), getName(right)));
}