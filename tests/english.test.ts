import { expect, it } from 'vitest';
import { matchEnglish } from '../src/lib/english';

it.each([
  ['have', 'to have'],
  ['Child', 'child / children'],
  ['children', 'child / children'],
  ['the book', 'book'],
  ['books', 'book'],
  ['two', 'two (before a measure word)'],
  ['oclock', "o'clock"],
  ['studnet', 'student'],
  ['elder sister', 'older sister'],
  ['cup', 'cup / measure word for drinks'],
  ['measure word books', 'measure word for books'],
])('accepts "%s" for "%s"', (typed, want) => expect(matchEnglish(typed, [want])).toBe(true));

it.each([
  ['', 'book'],
  ['younger sister', 'older sister'],
  ['tee', 'tea'],
  ['sister', 'older sister'],
  ['is', 'I / me'],
  ['to', 'to be'],
  ['constructor', 'book'],
])('rejects "%s" for "%s"', (typed, want) => expect(matchEnglish(typed, [want])).toBe(false));

it.each([
  ['am', 'morning / a.m.'],
  ["don't have", 'to not have'],
  ['called', 'to be called'],
  ['i', 'I / me'],
  ['be', 'to be'],
  ['3', 'three'],
  ['10', 'ten'],
])('accepts "%s" for "%s"', (typed, want) => expect(matchEnglish(typed, [want])).toBe(true));
