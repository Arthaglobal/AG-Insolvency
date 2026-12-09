'use client';

import { CaseApi } from '../../lib/case-api';
import { PrivatePapers } from './PrivatePapers';

/** The applicant's own valuation of the company: independent reports and working papers, private to it. */
export function ValuationTab({ api, onAskHelp }: { api: CaseApi; onAskHelp: () => void }) {
  return (
    <section className="view">
      <div className="view-head"><h2 className="title">Valuation of the company</h2></div>
      <div className="note">The fair value and liquidation value found by the registered valuers appointed by the RP are kept confidential for the CoC and are not given to applicants. Applicants usually have the company valued independently to decide their bid. Keep those reports, site-visit notes and working papers here — they are private to you.</div>
      <PrivatePapers api={api} category="VALUATION" heading="Valuation reports and working papers" hint="For example: valuer's report (land and building, plant and machinery, financial assets), engagement letter, site-visit notes." />
      <p className="note" style={{ marginTop: 10 }}>Need an independent valuer? <button className="linkbtn" onClick={onAskHelp}>Ask VRC to arrange one</button>.</p>
    </section>
  );
}
