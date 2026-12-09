import { describe, expect, it } from 'vitest';
import { categoryFor, cirpCornerUrl, downloadProblems, isIbbiUrl, isoFromIndian, nextAllowedAt, parseCirpCorner, parseSectionPage } from './ibbi-rules';

// SYNTHETIC FIXTURE: a hand-made page shaped like IBBI's Corporate Processes page as observed on
// 5 Dec 2026. The company, CIN and people are made up. Replace with a saved live page
// (pnpm ibbi:probe <CIN>) when one is available.
const PAGE = `<!doctype html><html><head><script>var x = '<a href="/nope.pdf">x</a>';</script></head><body>
<nav><a href="/en/legal-framework/act">Act</a><a href="/uploads/menu/brochure.pdf">Brochure</a></nav>
<ol class="breadcrumb"><li>Home</li><li>Corporate Processes</li><li>EXAMPLE TEXTILES PRIVATE LIMITED</li></ol>
<p>CIN No: U17111TG2010PTC012345</p>
<div class="tabs">
  <a href="/en/claims/details-cd/U17111TG2010PTC012345">Details About CD</a>
  <a href="/en/public-announcement?cin=U17111TG2010PTC012345">Public Announcement</a>
  <a href="/en/claims/claim-process/U17111TG2010PTC012345">Claims</a>
  <a href="/en/resolution-plans?cin=U17111TG2010PTC012345">Invitation for Resolution Plan</a>
  <a href="https://ibbi.gov.in/en/orders/nclt?cin=U17111TG2010PTC012345">Orders</a>
  <a href="/en/auction-notice?cin=U17111TG2010PTC012345">Auction Notice</a>
</div>
<h3>List of Claims</h3>
<table><tr><th>Corporate Debtor</th><th>Name of IRP / RP / Liquidator</th><th>Version</th><th>Latest Claim As On Date</th><th>View Details</th></tr>
<tr><td>Example Textiles Private Limited</td><td>Mr. Test Professional</td><td>Version 1</td><td>07-01-2026</td><td><a href="/uploads/claims/example_v1.pdf">View</a></td></tr>
<tr><td>Example Textiles Private Limited</td><td>Mr. Test Professional</td><td>Version 2</td><td>06-02-2026</td><td><a href="/uploads/claims/example_v2.pdf">View</a></td></tr>
</table>
<a href="https://evil.example/fake.pdf">Public Announcement mirror</a>
<p>Total Records : 2</p>
<div>Subscribe Us</div><a href="/uploads/footer/policy.pdf">Policy</a>
</body></html>`;

describe('address', () => {
  it('builds the English CIRP Corner page for a CIN', () => {
    expect(cirpCornerUrl(' u17111tg2010ptc012345 ')).toBe('https://ibbi.gov.in/en/claims/claim-process/U17111TG2010PTC012345');
  });
});

describe('parsing the CIRP Corner page', () => {
  const r = parseCirpCorner(PAGE, cirpCornerUrl('U17111TG2010PTC012345'));
  it('reads the CIN and debtor name', () => {
    expect(r.cin).toBe('U17111TG2010PTC012345');
    expect(r.debtorName).toBe('EXAMPLE TEXTILES PRIVATE LIMITED');
  });
  it('finds every section link', () => {
    expect(Object.keys(r.sections).sort()).toEqual(['AUCTION_NOTICE', 'CLAIMS', 'DETAILS', 'ORDERS', 'PUBLIC_ANNOUNCEMENT', 'RESOLUTION_PLAN_INVITATION']);
    expect(r.sections.PUBLIC_ANNOUNCEMENT).toBe('https://ibbi.gov.in/en/public-announcement?cin=U17111TG2010PTC012345');
  });
  it('reads claims versions, latest first, with ISO dates', () => {
    expect(r.claims.map((c) => [c.version, c.asOn])).toEqual([[2, '2026-02-06'], [1, '2026-01-07']]);
    expect(r.claims[0].professional).toBe('Mr. Test Professional');
    expect(r.claims[0].viewUrl).toBe('https://ibbi.gov.in/uploads/claims/example_v2.pdf');
  });
  it('ignores menu, footer, script and off-site links', () => {
    const urls = r.documents.map((d) => d.url);
    expect(urls).toEqual(['https://ibbi.gov.in/uploads/claims/example_v1.pdf', 'https://ibbi.gov.in/uploads/claims/example_v2.pdf']);
  });
  it('reports no problems for a complete page', () => {
    expect(r.totalRecords).toBe(2);
    expect(r.warnings).toEqual([]);
  });
  it('says so when IBBI has no process for the CIN', () => {
    const empty = parseCirpCorner('<html><body><h3>List of Claims</h3><p>Total Records : 0</p></body></html>', cirpCornerUrl('U17111TG2010PTC012345'));
    expect(empty.cin).toBeNull();
    expect(empty.warnings[0]).toMatch(/does not show a CIN/);
  });
});

describe('links and files', () => {
  it('allows only https ibbi.gov.in', () => {
    expect(isIbbiUrl('https://ibbi.gov.in/uploads/a.pdf')).toBe(true);
    expect(isIbbiUrl('https://www.ibbi.gov.in/uploads/a.pdf')).toBe(true);
    expect(isIbbiUrl('http://ibbi.gov.in/uploads/a.pdf')).toBe(false);
    expect(isIbbiUrl('https://ibbi.gov.in.evil.example/a.pdf')).toBe(false);
    expect(isIbbiUrl('https://user@ibbi.gov.in/a.pdf')).toBe(false);
  });
  it('accepts a real PDF and refuses an HTML page', () => {
    expect(downloadProblems({ url: 'https://ibbi.gov.in/a.pdf', contentType: 'application/pdf', size: 1000, firstBytes: Buffer.from('%PDF-1.7') })).toEqual([]);
    expect(downloadProblems({ url: 'https://ibbi.gov.in/a.pdf', contentType: 'text/html', size: 1000, firstBytes: Buffer.from('<html>') })[0]).toMatch(/web page/);
  });
  it('reads Indian dates strictly', () => {
    expect(isoFromIndian('29-02-2024')).toBe('2024-02-29');
    expect(isoFromIndian('31-02-2026')).toBeNull();
  });
  it('categorises attachments', () => {
    expect(categoryFor('Form A', 'PUBLIC_ANNOUNCEMENT')).toBe('PUBLIC_ANNOUNCEMENT');
    expect(categoryFor('View', 'CLAIMS')).toBe('CLAIMS_LIST');
    expect(categoryFor('Form G – Invitation for EOI')).toBe('EOI');
  });
});

describe('politeness', () => {
  it('spaces requests and cools down per CIN', () => {
    expect(nextAllowedAt(null, null, 1000, 5000, 600000)).toEqual({ wait: 0, reason: 'OK' });
    expect(nextAllowedAt(0, null, 1000, 5000, 600000)).toEqual({ wait: 4000, reason: 'INTERVAL' });
    expect(nextAllowedAt(0, 0, 1000, 5000, 600000).reason).toBe('CIN_COOLDOWN');
  });
});

describe('section pages', () => {
  it('lists PDFs with the date and context of their table row, and onward pages', () => {
    const html = `<html><body>CIN No: U17111TG2010PTC012345 <table>
      <tr><td>1</td><td>Order admitting the application</td><td>02-11-2026</td><td><a href="/uploads/order/abc.pdf">View</a></td></tr>
      <tr><td>2</td><td>Order extending CIRP</td><td>20-04-2027</td><td><a href="https://ibbi.gov.in/uploads/order/def.pdf">View</a></td></tr>
      </table><a href="/en/claims/orders/XYZ">Older orders</a><a href="https://evil.example/x.pdf">x</a>Subscribe Us</body></html>`;
    const r = parseSectionPage(html, 'https://ibbi.gov.in/en/claims/orders/U17111TG2010PTC012345');
    expect(r.documents).toHaveLength(2);
    expect(r.documents[0].dated).toBe('2026-11-02');
    expect(r.documents[0].context).toContain('Order admitting');
    expect(r.documents[0].url).toBe('https://ibbi.gov.in/uploads/order/abc.pdf');
    expect(r.pages).toHaveLength(1);
  });
});
