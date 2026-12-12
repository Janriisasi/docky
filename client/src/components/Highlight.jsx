import { Fragment } from 'react';
/**
 * Renders a ts_headline snippet. The database wraps hits in ⟦ ⟧; we split on those
 * and render React text nodes — never HTML — so OCR text can't inject markup.
 */
export function Highlight({ text }) {
  const parts = text.replace(/\s+/g, ' ').split(/(⟦[^⟧]*⟧)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('⟦') && p.endsWith('⟧') ? (
          <mark key={i} className="hit">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
