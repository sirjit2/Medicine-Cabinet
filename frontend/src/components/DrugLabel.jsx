import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, ExternalLink, Loader2, X } from 'lucide-react';
import * as api from '../lib/api';
import './DrugLabel.css';

const formatDate = (iso) => new Date(`${iso}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The official label for one medication, from openFDA: what it is for, warnings,
 * side effects and interactions. It shows the label's own words and its source,
 * so the app never presents its own medical advice.
 */
const DrugLabel = ({ medication, onClose }) => {
  const [state, setState] = useState({ status: 'loading' }); // loading | ready | error
  const closeBtn = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api.drugLabel({ rxcui: medication.rxcui, name: medication.name })
      .then((label) => { if (!cancelled) setState({ status: 'ready', label }); })
      .catch((err) => { if (!cancelled) setState({ status: 'error', message: err.message }); });
    return () => { cancelled = true; };
  }, [medication.rxcui, medication.name]);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const { label } = state;

  return (
    <div className="mf-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="mf dl" role="dialog" aria-modal="true" aria-labelledby="dl-title">
        <header className="mf-head">
          <div>
            <h2 id="dl-title">{medication.name} label</h2>
            <p>
              {label
                ? [label.genericName.toLowerCase(), label.manufacturer, label.updated && `updated ${formatDate(label.updated)}`].filter(Boolean).join(' · ')
                : 'Official information from the U.S. Food and Drug Administration'}
            </p>
          </div>
          <button ref={closeBtn} type="button" className="mf-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        <div className="mf-body dl-body">
          {state.status === 'loading' && (
            <p className="dl-state" role="status"><Loader2 size={18} className="mf-spin" /> Looking up the label…</p>
          )}

          {state.status === 'error' && (
            <p className="dl-state dl-state--error" role="alert"><AlertCircle size={18} /> {state.message}</p>
          )}

          {state.status === 'ready' && !label && (
            <div className="dl-none">
              <h3>No label found</h3>
              <p>
                openFDA has no label for “{medication.name}”. It only covers medicines sold in the
                United States, so local brands and some supplements are missing. Your pharmacist can
                give you the leaflet for your exact medicine.
              </p>
            </div>
          )}

          {label && (
            <>
              {label.sections.map((s) => (
                <details key={s.key} className={`dl-sec ${s.key === 'boxedWarning' ? 'dl-sec--boxed' : ''}`} open={s.key === 'boxedWarning'}>
                  <summary>
                    {s.key === 'boxedWarning' && <AlertTriangle size={16} />}
                    {s.title}
                  </summary>
                  <p>{s.text}</p>
                  {s.truncated && <p className="dl-cut">Shortened. The full text is on DailyMed.</p>}
                </details>
              ))}
              {label.sections.length === 0 && <p className="dl-state">This label has no patient sections to show.</p>}
            </>
          )}
        </div>

        <footer className="dl-foot">
          <p>
            From openFDA, U.S. Food and Drug Administration. The label may be for another
            manufacturer's version of this medicine. It is information only: ask your doctor or
            pharmacist before changing how you take it.
          </p>
          {label?.fullLabelUrl && (
            <a href={label.fullLabelUrl} target="_blank" rel="noopener noreferrer" className="dl-link">
              Full label on DailyMed <ExternalLink size={14} />
            </a>
          )}
        </footer>
      </section>
    </div>
  );
};

export default DrugLabel;
