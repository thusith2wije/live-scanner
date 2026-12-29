import test from 'node:test';
import assert from 'node:assert/strict';
import { findNumbers, NumberTracker } from '../numbers.js';

const read = (text) => findNumbers({ text, box: { x: 0, y: 0, width: text.length * 10, height: 20 } }).map((h) => h.text);
const cases = {
  'Total: Rs.1,250.00': ['1,250.00'],
  'LKR1,250.00': ['1,250.00'],
  'Tel: 077 123 4567': ['077 123 4567'],
  'TEL0771234567': ['0771234567'],
  '+94 77 123 4567': ['+94 77 123 4567'],
  '1234 5678 9012 3456': ['1234 5678 9012 3456'],
  '01234kWh': ['01234'],
  '-12.5': ['-12.5'],
  'CAB-1234': ['CAB-1234'],
  'CAB 1234': ['CAB 1234'],
  'TEL 1234': ['1234'],
  '912345678V': ['912345678V'],
  'SN: 4C2B-88X1': ['4C2B-88X1'],
  '12O45': ['12045'],
  '29/12/2026': ['29/12/2026'],
  '12.50 13.00': ['12.50', '13.00'],
  'No:12345.': ['12345'],
  'Rs.1, 250. 00': ['1,250.00'],
  '100, 250': ['100', '250'],
  'ID912345678V': ['912345678V'],
  'Hello world': [],
  'Page 7': [],
};
for (const [line, expected] of Object.entries(cases)) {
  test(`reads "${line}"`, () => assert.deepEqual(read(line), expected));
}

test('outvotes a misread and expires', () => {
  const t = new NumberTracker();
  const box = { x: 0, y: 0, width: 60, height: 20 };
  t.update([{ text: '1284', box }], 0);
  assert.equal(t.visible.length, 0);
  t.update([{ text: '1284', box }], 100);
  t.update([{ text: '1264', box }], 200);
  assert.equal(t.visible[0].text, '1284');
  t.update([], 1000);
  assert.equal(t.visible.length, 0);
});
