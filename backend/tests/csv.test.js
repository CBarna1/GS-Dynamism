const { test } = require('node:test');
const assert = require('node:assert/strict');
const { toCsv } = require('../lib/csv');

const body = (csv) => csv.slice(1); // drop BOM

test('starts with a BOM and uses CRLF', () => {
  const csv = toCsv(['A', 'B'], [[1, 2]]);
  assert.equal(csv[0], '﻿');
  assert.equal(body(csv), 'A,B\r\n1,2\r\n');
});

test('quotes commas, quotes and line breaks', () => {
  assert.equal(body(toCsv(['x'], [['Smith, "Jr"']])), 'x\r\n"Smith, ""Jr"""\r\n');
  assert.equal(body(toCsv(['x'], [['line1\nline2']])), 'x\r\n"line1\nline2"\r\n');
});

test('guards against spreadsheet formulas', () => {
  assert.equal(body(toCsv(['x'], [['=HYPERLINK("x")']])), 'x\r\n"\'=HYPERLINK(""x"")"\r\n');
  assert.equal(body(toCsv(['x'], [['-5']])), "x\r\n'-5\r\n");
  assert.equal(body(toCsv(['x'], [['+260 97']])), "x\r\n'+260 97\r\n");
  assert.equal(body(toCsv(['x'], [['@me']])), "x\r\n'@me\r\n");
  assert.equal(body(toCsv(['x'], [['Chilufya Mwansa-Bwalya']])), 'x\r\nChilufya Mwansa-Bwalya\r\n');
});

test('formats values and keeps accents', () => {
  const csv = body(toCsv(['a', 'b', 'c', 'd', 'e'], [[true, false, null, new Date('2026-12-10T22:30:00Z'), 'Ñoño é']]));
  assert.equal(csv, 'a,b,c,d,e\r\nYes,No,,2026-12-10,Ñoño é\r\n');
});
