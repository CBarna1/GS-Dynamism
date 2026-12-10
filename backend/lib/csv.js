/**
 * CSV for Excel: UTF-8 BOM (so accents show correctly), CRLF line endings,
 * RFC 4180 quoting, and a leading ' on cells that Excel would treat as a formula.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function formatValue(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function cell(value) {
  let text = formatValue(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(header, rows) {
  const lines = [header, ...rows].map((row) => row.map(cell).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

module.exports = { toCsv };
