import { describe, expect, it } from 'vitest';
import { indiaCodeLastUpdate, isIndiaCodeUrl, parseIndiaCodeFiles } from './india-code';

// SYNTHETIC FIXTURE: shaped like an India Code Act page (DSpace item with bitstream links). The live
// page could not be fetched on 14 Dec 2026 (the server refused the TLS handshake); replace with a
// saved copy when it can be.
const PAGE = `<html><body>
<!-- <a href="/bitstream/123456789/2154/9/old.pdf">hidden</a> -->
<a href="/bitstream/123456789/2154/1/aa201631.pdf">Act as passed</a>
<a href='/bitstream/123456789/2154/5/A2016-31.pdf?sequence=5'>A2016-31.pdf</a>
<a href="https://example.com/x.pdf">elsewhere</a>
<a href="/bitstream/123456789/2154/1/aa201631.pdf">duplicate</a>
</body></html>`;

describe('India Code', () => {
  it('accepts only https India Code addresses', () => {
    expect(isIndiaCodeUrl('https://www.indiacode.nic.in/handle/123456789/2154')).toBe(true);
    expect(isIndiaCodeUrl('https://indiacode.nic.in/bitstream/1/2/3/a.pdf')).toBe(true);
    expect(isIndiaCodeUrl('http://www.indiacode.nic.in/a.pdf')).toBe(false);
    expect(isIndiaCodeUrl('https://www.indiacode.nic.in.evil.example/a.pdf')).toBe(false);
  });
  it('lists the PDF files on an Act page with their bitstream numbers', () => {
    const f = parseIndiaCodeFiles(PAGE, 'https://www.indiacode.nic.in/handle/123456789/2154');
    expect(f.map((x) => [x.bitstream, x.label])).toEqual([[1, 'Act as passed'], [5, 'A2016-31.pdf']]);
    expect(f[1].url).toBe('https://www.indiacode.nic.in/bitstream/123456789/2154/5/A2016-31.pdf?sequence=5');
  });
  it('reads the "Last Update" date at the head of a consolidated PDF', () => {
    expect(indiaCodeLastUpdate('1\nTHE INSOLVENCY AND BANKRUPTCY CODE, 2016\nLast Update 18-8-2021\n___')).toBe('2021-08-18');
    expect(indiaCodeLastUpdate('Last Update 01-6-2020')).toBe('2020-06-01');
    expect(indiaCodeLastUpdate('Last Update 31-13-2020')).toBeNull();
    expect(indiaCodeLastUpdate('no date here')).toBeNull();
  });
});
