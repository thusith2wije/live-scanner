// Decides what counts as a number, and keeps numbers steady between frames.
// A box is { x, y, width, height } in camera pixels.

const EDGE_JUNK = /^[^A-Za-z0-9+(\-]+|[^A-Za-z0-9)]+$/g;
const CURRENCY = /^(?:RS|LKR|USD|INR|EUR|GBP)\.?(?=\d)/i;
const LABEL = /^(?:(?:NO|TEL|FAX|MOB|QTY|ACC|PIN|TOTAL)[.:]*(?=\d)|ID[.:]*(?=\d{5}))/i;
const UNIT = /(\d)(?:KWH|KW|KG|HZ|ML|MM|CM)$/i;
const DIGIT_GROUP = /^\+?\(?\d+\)?$/;
// Capitals and digits together, such as CAB-1234 or 912345678V.
const CODE = /^(?=(?:.*\d){2})[A-Z0-9]+(?:[-/][A-Z0-9]+)*$/;
const SIGNED_NUMBER = /^[-+]?\(?\d(?:[\d.,:/()\-]*\d)?\)?/;
const NUMBER_INSIDE = /\d(?:[\d.,:/()\-]*\d)?/g;
const PLATE_LETTERS = /^[A-Z]{2,3}$/;
const NOT_PLATE = new Set(('NO TEL RS LKR USD INR EUR GBP QTY ID PIN REF FAX MOB ' +
  'ACC VAT SN KWH KG AM PM').split(' '));

const countDigits = (s) => (s.match(/\d/g) ?? []).length;

// Reads O as 0 and I, l or | as 1, only when everything else is a digit.
function fixLookalikes(s) {
  const digits = countDigits(s);
  if (digits < 3) return s;
  const fixed = s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
  if (/[A-Za-z]/.test(fixed)) return s;
  return digits / countDigits(fixed) >= 0.7 ? fixed : s;
}

/** The number inside one word, or null. */
export function numberInWord(raw) {
  let s = raw.trim().replace(EDGE_JUNK, '').replace(CURRENCY, '')
    .replace(LABEL, '').replace(UNIT, '$1');
  s = fixLookalikes(s);
  if (!/\d/.test(s)) return null;
  if (CODE.test(s)) return s;
  const start = s.match(SIGNED_NUMBER);
  if (start) return start[0];
  return (s.match(NUMBER_INSIDE) ?? []).reduce((a, b) => (b.length > a.length ? b : a), '') || null;
}

/** Every number in one piece of text. Joins digit groups such as "1234 5678". */
export function findNumbers({ text, box }, minDigits = 2) {
  // The reader sometimes adds a space inside an amount: "1, 250. 00".
  text = text.replace(/(\d), (?=\d{3}\. ?\d{2}(?!\d))/g, '$1,').replace(/(\d)\. (?=\d{1,3}(?!\d))/g, '$1.');
  const hits = [];
  let current = null; // { text, start, end, group }
  const perLetter = box.width / Math.max(1, text.length);
  const add = (t, start, end) => {
    if (countDigits(t) >= minDigits) {
      hits.push({ text: t, box: { ...box, x: box.x + start * perLetter, width: (end - start) * perLetter } });
    }
  };
  const flush = () => {
    if (current) add(current.text, current.start, current.end);
    current = null;
  };

  const words = [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = words[i + 1];
    if (PLATE_LETTERS.test(w.text) && !NOT_PLATE.has(w.text) && next && /^\d{4}$/.test(next.text)) {
      flush();
      add(`${w.text} ${next.text}`, w.start, next.end);
      i++;
      continue;
    }
    const value = numberInWord(w.text);
    if (value === null) { flush(); continue; }
    const digits = DIGIT_GROUP.test(value);
    const group = digits && !/[,;]$/.test(w.text); // "100, 250" is two numbers.
    if (current?.group && digits) {
      current.text += ` ${value}`;
      current.end = w.end;
      current.group = group;
    } else {
      flush();
      current = { text: value, start: w.start, end: w.end, group };
    }
  }
  flush();
  return hits;
}

/** Shows a value only once two frames agree, so misreads do not flash up. */
export class NumberTracker {
  #tracks = [];
  #nextId = 0;

  get visible() {
    return this.#tracks.flatMap((t) => {
      const votes = new Map();
      let best = null;
      for (const r of t.readings) {
        const n = (votes.get(r) ?? 0) + 1;
        votes.set(r, n);
        if (n >= 2 && (best === null || n >= votes.get(best))) best = r;
      }
      return best === null ? [] : [{ id: t.id, text: best, box: t.box }];
    });
  }

  update(hits, now, keepMs = 700) {
    const free = new Set(this.#tracks);
    const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2];
    for (const hit of hits) {
      let match = null;
      let nearest = Infinity;
      for (const t of free) {
        const [ax, ay] = middle(t.box);
        const [bx, by] = middle(hit.box);
        const distance = Math.hypot(ax - bx, ay - by);
        const limit = hit.box.height * (t.readings.at(-1) === hit.text ? 3 : 0.8);
        if (distance <= limit && distance < nearest) { match = t; nearest = distance; }
      }
      if (match) free.delete(match);
      else this.#tracks.push(match = { id: this.#nextId++, readings: [] });
      match.box = hit.box;
      match.seen = now;
      match.readings.push(hit.text);
      if (match.readings.length > 5) match.readings.shift();
    }
    this.#tracks = this.#tracks.filter((t) => now - t.seen <= keepMs);
  }

  clear() { this.#tracks = []; }
}
