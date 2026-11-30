import { describe, expect, it } from 'vitest';
import { csvEscape, toCsv } from './csv';

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape(null)).toBe('');
  });
  it('neutralises formula injection in text cells', () => {
    expect(csvEscape('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvEscape(-3)).toBe('-3');
  });
  it('writes a header and CRLF rows', () => {
    expect(toCsv([{ a: 1 }], [{ header: 'a', value: (r) => r.a }])).toBe('a\r\n1\r\n');
  });
});
