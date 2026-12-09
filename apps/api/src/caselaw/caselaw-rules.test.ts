import { describe, expect, it } from 'vitest';
import { listingUrl, parseListing, parseOrderDate, sectionsMentioned, splitSubject } from './caselaw-rules';

const page = `<html><body><table>
<tr><th>Orders Date</th><th>Subject</th><th>Orders</th><th>Remarks</th></tr>
<tr><td>15 Jul, 2025</td><td>In the matter of Pancham Studios Pvt. Ltd. vs. Konark Aquatics &amp; Exports Pvt. Ltd. [CA (AT) (Ins) No. 406 of 2024]</td><td><a href="/uploads/order/2025/abc123.pdf">Download</a> (151.24 KB)</td><td>Allowed</td></tr>
<tr><td>07 Oct, 2025</td><td>In the matter of United Bank of India vs. Concast Morena Road Projects Pvt. Ltd. [CA (AT) (Ins) No. 805 of 2025]</td><td><a href="https://ibbi.gov.in/uploads/order/def.pdf">View</a> (1.2 MB)</td><td>Limitation</td></tr>
<tr><td>27 Feb, 2020</td><td>In the matter of Biotech Lifespan Pvt. Ltd. TP 198-2019 {CP(IB) 370-2019}</td><td></td><td>WITHDRAWN</td></tr>
</table><ul class="pagination"><li><a href="?page=2" rel="next">›</a></li></ul></body></html>`;

describe('IBBI orders listing', () => {
  it('reads dates in IBBI\'s format', () => {
    expect(parseOrderDate('10 Oct, 2025')).toBe('2025-10-10');
    expect(parseOrderDate('1 Sept 2024')).toBe('2024-09-01');
    expect(parseOrderDate('02-11-2026')).toBe('2026-11-02');
    expect(parseOrderDate('04 November, 2026')).toBe('2026-11-04');
    expect(parseOrderDate('Allowed')).toBeNull();
  });
  it('splits parties and case number', () => {
    expect(splitSubject('In the matter of A Ltd. vs. B & Ors. [CA (AT) (Ins) No. 1 of 2025]')).toEqual({ parties: 'A Ltd. vs. B & Ors.', caseNo: 'CA (AT) (Ins) No. 1 of 2025' });
    expect(splitSubject('In the matter of X Pvt. Ltd. TP 1-2019').caseNo).toBeNull();
  });
  it('parses rows with PDF, size and remarks, and sees the next page', () => {
    const r = parseListing(page, 'https://ibbi.gov.in/en/orders/nclat?page=1');
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toMatchObject({ orderDate: '2025-07-15', caseNo: 'CA (AT) (Ins) No. 406 of 2024', pdfUrl: 'https://ibbi.gov.in/uploads/order/2025/abc123.pdf', pdfSizeKb: 151, remarks: 'Allowed' });
    expect(r.rows[0].parties).toBe('Pancham Studios Pvt. Ltd. vs. Konark Aquatics & Exports Pvt. Ltd.');
    expect(r.rows[1].pdfSizeKb).toBe(1229);
    expect(r.rows[2].pdfUrl).toBeNull();
    expect(r.rows[2].remarks).toBe('WITHDRAWN');
    expect(r.hasNext).toBe(true);
    expect(r.warnings).toEqual([]);
  });
  it('refuses PDF links off ibbi.gov.in and warns on an empty page', () => {
    const r = parseListing('<table><tr><td>01 Jan, 2024</td><td>X vs Y</td><td><a href="https://evil.example/a.pdf">d</a></td><td>Others</td></tr></table>', 'https://ibbi.gov.in/en/orders/nclt');
    expect(r.rows[0].pdfUrl).toBeNull();
    expect(parseListing('<html></html>', 'https://ibbi.gov.in/en/orders/nclt').warnings).toHaveLength(1);
  });
  it('builds listing addresses and finds sections mentioned', () => {
    expect(listingUrl('nclat', 1)).toBe('https://ibbi.gov.in/en/orders/nclat');
    expect(listingUrl('nclt', 7)).toBe('https://ibbi.gov.in/en/orders/nclt?page=7');
    expect(sectionsMentioned('Appeal under Section 61 against admission u/s 7; s. 12A withdrawal; Section 30(2)')).toEqual(['61', '7', '12A', '30(2)']);
  });
});

describe('PDF link outside href', () => {
  it('finds a .pdf address in an onclick', () => {
    const html = `<table><tr><td>1</td><td>05 Nov, 2026</td><td><a href="javascript:void(0)" onclick="newwindow1('https://ibbi.gov.in/uploads/order/abc123.pdf')">In the matter of A vs. B [CA (AT) (Ins) No. 1 of 2026]</a> (386 KB)</td><td>Dismissed</td></tr></table>`;
    const r = parseListing(html, 'https://ibbi.gov.in/en/orders/nclat');
    expect(r.rows[0].pdfUrl).toBe('https://ibbi.gov.in/uploads/order/abc123.pdf');
  });
});

