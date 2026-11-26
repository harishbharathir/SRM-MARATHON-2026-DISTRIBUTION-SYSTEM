/**
 * Shared normalization helpers for Bib IDs, mobile numbers, sizes, and values.
 */

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\u00A0/g, ' ').trim();
}

function normalizeBib(value) {
  const raw = cleanText(value);
  if (!raw) return '';
  // Strip trailing ".0" if Excel read a numeric Bib ID as float string
  const withoutDotZero = raw.replace(/\.0+$/, '');
  return withoutDotZero.replace(/\s+/g, '').toUpperCase();
}

function formatBibDisplay(value) {
  const raw = cleanText(value);
  if (!raw) return '';
  return raw.replace(/\.0+$/, '');
}

function cleanMobileRaw(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return Math.trunc(value).toString();
  }
  const str = cleanText(value);
  // Handle Excel scientific notation like 9.87654321E+09
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(str)) {
    const num = Number(str);
    if (Number.isFinite(num)) return Math.round(num).toString();
  }
  return str.replace(/\.0+$/, '');
}

function normalizeMobile(value) {
  const raw = cleanMobileRaw(value);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Match standard 10-digit mobile regardless of +91 / 91 / 0 prefix
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

const SIZE_MAP = new Map([
  ['EXTRA SMALL', 'XS'],
  ['X-SMALL', 'XS'],
  ['XSMALL', 'XS'],
  ['SMALL', 'S'],
  ['MEDIUM', 'M'],
  ['MED', 'M'],
  ['LARGE', 'L'],
  ['EXTRA LARGE', 'XL'],
  ['X-LARGE', 'XL'],
  ['XLARGE', 'XL'],
  ['2XL', 'XXL'],
  ['2X', 'XXL'],
  ['XX-LARGE', 'XXL'],
  ['3XL', 'XXXL'],
  ['3X', 'XXXL'],
  ['XXX-LARGE', 'XXXL'],
]);

function normalizeSize(value) {
  const raw = cleanText(value).toUpperCase().replace(/\s+/g, ' ');
  if (!raw) return 'Unspecified';
  return SIZE_MAP.get(raw) || raw.replace(/\s+/g, '');
}

const SIZE_ORDER = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '2XL',
  'XXXL',
  '3XL',
  '4XL',
  '5XL',
  'FREE',
  'UNSPECIFIED',
];

function sizeSortRank(value) {
  const upper = String(value || '').trim().toUpperCase();
  const exactIdx = SIZE_ORDER.indexOf(upper);
  if (exactIdx !== -1) return exactIdx;

  // Handle formatted sizes like "XS-34", "S-36", "M-38", "4XL-48"
  const prefix = upper.split(/[\s-]+/)[0];
  const prefixIdx = SIZE_ORDER.indexOf(prefix);
  if (prefixIdx !== -1) return prefixIdx;

  return -1;
}

function compareSizes(a, b) {
  const ia = sizeSortRank(a);
  const ib = sizeSortRank(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return String(a).localeCompare(String(b));
}

const MONTHS_SHORT = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseFlexibleTimestampToIso(value) {
  const raw = cleanText(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? raw : d.toISOString();
  }
  const m = raw.match(
    /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s+(\d{1,2}):(\d{2}):(\d{2})\s*(am|pm)$/i
  );
  if (m) {
    const day = Number(m[1]);
    const month = MONTHS_SHORT[m[2].toLowerCase()];
    const year = Number(m[3]);
    let hour = Number(m[4]);
    const minute = Number(m[5]);
    const second = Number(m[6]);
    const ampm = m[7].toLowerCase();
    if (month !== undefined) {
      if (ampm === 'pm' && hour !== 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
      return new Date(Date.UTC(year, month, day, hour, minute, second, 0)).toISOString();
    }
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function isTruthyClaimStatus(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const norm = cleanText(value).toUpperCase();
  return norm === 'CLAIMED' || norm === 'YES' || norm === 'TRUE' || norm === '1';
}

module.exports = {
  cleanText,
  normalizeBib,
  formatBibDisplay,
  cleanMobileRaw,
  normalizeMobile,
  normalizeSize,
  compareSizes,
  parseFlexibleTimestampToIso,
  isTruthyClaimStatus,
};
