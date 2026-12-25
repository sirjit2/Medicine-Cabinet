import { useEffect, useRef, useState } from 'react';
import { X, AlertCircle, Clock } from 'lucide-react';
import { FREQUENCIES, defaultTimes } from '../lib/schedule';
import DrugSearch from './DrugSearch';
import { toDosage } from '../lib/drugText';
import './MedicationForm.css';

import { CATEGORIES } from '../data/categories';

/** Muted swatches used for the small identifier dot on the dashboard schedule. */
const SWATCHES = ['#0f7b6c', '#2563eb', '#7c3aed', '#d97706', '#db2777', '#0891b2', '#65a30d'];

const blank = {
  name: '', rxcui: '', dosage: '', frequency: 'Once daily', times: defaultTimes('Once daily'),
  startDate: '', endDate: '', doctor: '', category: 'Other', stock: '', notes: '', active: true,
};

const validate = (f) => {
  const e = {};
  if (!f.name.trim()) e.name = 'Enter the medication name.';
  if (!f.dosage.trim()) e.dosage = 'Enter the strength, for example 500mg.';
  if (f.endDate && f.startDate && f.endDate < f.startDate) e.endDate = 'End date is before the start date.';
  if (f.stock !== '' && (Number.isNaN(Number(f.stock)) || Number(f.stock) < 0)) e.stock = 'Enter a number of 0 or more.';
  return e;
};

/**
 * Add / edit medication dialog. Rendered once by App so it can be opened from
 * the top bar, the dashboard or the Medications page.
 */
const MedicationForm = ({ medication, existingCount, onSave, onClose }) => {
  const editing = Boolean(medication);
  const [form, setForm] = useState(() => (editing
    ? { ...blank, ...medication, times: medication.times?.length ? [...medication.times] : defaultTimes(medication.frequency), stock: medication.stock ?? '' }
    : blank));
  const [touched, setTouched] = useState(false);
  const firstField = useRef(null);

  useEffect(() => {
    firstField.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const errors = validate(form);
  const err = (k) => (touched ? errors[k] : undefined);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Typing a different name drops the RxNorm link, so it never points at the wrong medicine.
  const typeName = (name) => setForm((f) => ({ ...f, name, rxcui: '' }));
  const pickProduct = (p) => setForm((f) => (p
    ? { ...f, rxcui: p.rxcui, dosage: toDosage(p.strength) || f.dosage }
    : { ...f, rxcui: '' }));

  const setFrequency = (e) => {
    const frequency = e.target.value;
    setForm((f) => ({ ...f, frequency, times: defaultTimes(frequency) }));
  };
  const setTime = (i) => (e) => setForm((f) => {
    const times = [...f.times];
    times[i] = e.target.value;
    return { ...f, times };
  });

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) return;
    onSave({
      ...form,
      name: form.name.trim(),
      dosage: form.dosage.trim(),
      doctor: form.doctor.trim() || 'Not specified',
      times: [...form.times].sort(),
      stock: form.stock === '' ? undefined : Number(form.stock),
      color: medication?.color || SWATCHES[existingCount % SWATCHES.length],
    });
  };

  return (
    <div className="mf-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="mf" role="dialog" aria-modal="true" aria-labelledby="mf-title" onSubmit={submit} noValidate>
        <header className="mf-head">
          <div>
            <h2 id="mf-title">{editing ? `Edit ${medication.name}` : 'Add a medication'}</h2>
            <p>{editing ? 'Changes apply from today.' : 'Prescriptions, over-the-counter medicines and supplements.'}</p>
          </div>
          <button type="button" className="mf-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        <div className="mf-body">
          <fieldset className="mf-section">
            <legend>Medication</legend>
            <div className="mf-grid">
              <DrugSearch
                inputRef={firstField}
                name={form.name}
                rxcui={form.rxcui}
                error={err('name')}
                onType={typeName}
                onPickName={typeName}
                onPickProduct={pickProduct}
              />
              <Field id="mf-dosage" label="Strength" error={err('dosage')}>
                <input id="mf-dosage" value={form.dosage} onChange={set('dosage')} placeholder="e.g. 500mg" />
              </Field>
              <Field id="mf-category" label="Category">
                <select id="mf-category" value={form.category} onChange={set('category')}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
            </div>
          </fieldset>

          <fieldset className="mf-section">
            <legend>Schedule</legend>
            <div className="mf-grid">
              <Field id="mf-frequency" label="How often" wide>
                <select id="mf-frequency" value={form.frequency} onChange={setFrequency}>
                  {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
                </select>
              </Field>
              {form.times.length > 0 && (
                <div className="mf-field mf-wide">
                  <span className="mf-label">Dose times</span>
                  <div className="mf-times">
                    {form.times.map((t, i) => (
                      <label key={i} className="mf-time">
                        <Clock size={15} />
                        <input type="time" value={t} onChange={setTime(i)} aria-label={`Dose ${i + 1} time`} required />
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <Field id="mf-start" label="Start date">
                <input id="mf-start" type="date" value={form.startDate} onChange={set('startDate')} />
              </Field>
              <Field id="mf-end" label="End date" hint="Optional" error={err('endDate')}>
                <input id="mf-end" type="date" value={form.endDate} onChange={set('endDate')} />
              </Field>
            </div>
          </fieldset>

          <fieldset className="mf-section">
            <legend>Details</legend>
            <div className="mf-grid">
              <Field id="mf-doctor" label="Prescribed by" hint="Optional">
                <input id="mf-doctor" value={form.doctor === 'Not specified' ? '' : form.doctor} onChange={set('doctor')} placeholder="e.g. Dr. Sarah Chen" />
              </Field>
              <Field id="mf-stock" label="Doses in stock" hint="For refill reminders" error={err('stock')}>
                <input id="mf-stock" type="number" min="0" inputMode="numeric" value={form.stock} onChange={set('stock')} placeholder="e.g. 60" />
              </Field>
              <Field id="mf-notes" label="Notes" hint="Optional" wide>
                <textarea id="mf-notes" rows={3} value={form.notes} onChange={set('notes')} placeholder="e.g. Take with food" />
              </Field>
            </div>
          </fieldset>
        </div>

        <footer className="mf-foot">
          <button type="button" className="mf-btn mf-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="mf-btn mf-btn--primary">{editing ? 'Save changes' : 'Add medication'}</button>
        </footer>
      </form>
    </div>
  );
};

const Field = ({ id, label, hint, error, wide, children }) => (
  <div className={`mf-field ${wide ? 'mf-wide' : ''} ${error ? 'has-error' : ''}`}>
    <label className="mf-label" htmlFor={id}>
      {label}
      {hint && <span className="mf-hint">{hint}</span>}
    </label>
    {children}
    {error && <p className="mf-error" role="alert"><AlertCircle size={13} />{error}</p>}
  </div>
);

export default MedicationForm;
