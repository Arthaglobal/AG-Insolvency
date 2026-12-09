'use client';

import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { TopBar } from '../../../../components/ui';
import { useMe } from '../../../../lib/use-me';

type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> } }> }> };
};

function loadPdfJs(): Promise<PdfJs> {
  const w = window as unknown as { pdfjsLib?: PdfJs };
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/api/caselaw/viewer/pdf.js';
    s.onload = () => (w.pdfjsLib ? resolve(w.pdfjsLib) : reject(new Error('The PDF viewer did not load.')));
    s.onerror = () => reject(new Error('The PDF viewer did not load.'));
    document.head.appendChild(s);
  });
}

/** Read-only viewer for a case-law order: pages are drawn on screen, with no download or print, and
 *  each page carries the reader's name. */
export default function ViewOrder() {
  const { id } = useParams<{ id: string }>();
  const { me } = useMe();
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [pages, setPages] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        pdfjs.GlobalWorkerOptions.workerSrc = '/api/caselaw/viewer/pdf.worker.js';
        const r = await fetch(`/api/caselaw/${id}/pdf`, { headers: { 'x-agi-view': '1' }, credentials: 'same-origin' });
        if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(j?.message ?? 'The order could not be opened.'); }
        const doc = await pdfjs.getDocument({ data: await r.arrayBuffer() }).promise;
        if (cancelled) return;
        setPages(doc.numPages);
        const width = Math.min(900, (box.current?.clientWidth ?? 900));
        for (let n = 1; n <= doc.numPages && !cancelled; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = (width / base.width) * (window.devicePixelRatio || 1);
          const vp = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width; canvas.height = vp.height;
          canvas.style.width = `${width}px`; canvas.className = 'cl-page';
          const wrap = document.createElement('div'); wrap.className = 'cl-page-wrap';
          wrap.appendChild(canvas);
          box.current?.appendChild(wrap);
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
        }
        if (!cancelled) setState('ready');
      } catch (e) { if (!cancelled) { setMessage(e instanceof Error ? e.message : String(e)); setState('error'); } }
    })();
    return () => { cancelled = true; };
  }, [id]);

  const mark = me ? `${me.name} · ${me.email} · AG Insolvency` : 'AG Insolvency';
  return (
    <>
      <TopBar me={me} />
      <main className="wrap cl-viewer" onContextMenu={(e) => e.preventDefault()}>
        <div className="view-head"><h2 className="title">Order</h2><span className="note">{state === 'loading' ? 'Opening…' : state === 'ready' ? `${pages} page${pages === 1 ? '' : 's'} · read only` : ''}</span></div>
        <div className="note">For reading in AG Insolvency only. Copy of the order as published on ibbi.gov.in (not authenticated by the court).</div>
        {state === 'error' && <div className="banner error">{message}</div>}
        <div ref={box} className="cl-pages" data-mark={mark} style={{ ['--mark' as string]: `"${mark.replace(/"/g, '')}"` }} />
      </main>
    </>
  );
}
