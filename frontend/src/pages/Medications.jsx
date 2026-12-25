import { useCallback, useState } from 'react';
import {
  Pill, Search, Pencil, Trash2, Clock, Stethoscope, CalendarDays, Package,
  StickyNote, Pause, Play, Plus, X, AlertTriangle, FileText,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import DrugLabel from '../components/DrugLabel';
import { CATEGORIES } from '../data/categories';
import { doseTimes, daysOfSupply, formatTime, REFILL_WARN_DAYS } from '../lib/schedule';
import './Medications.css';

const STATUS_TABS = [
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'all', label: 'All' },
];

const formatDate = (iso) => (iso
  ? new Date(`${iso}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  : 'Not set');

const Medications = () => {
  const { medications, setMedicationActive, removeMedication, addToast, openMedForm } = useApp();
  const [deleting, setDeleting] = useState(false);
  const [status, setStatus] = useState('active');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState(null);
  const [labelMed, setLabelMed] = useState(null);
  const closeLabel = useCallback(() => setLabelMed(null), []);

  const counts = {
    active: medications.filter((m) => m.active).length,
    paused: medications.filter((m) => !m.active).length,
    all: medications.length,
  };

  const q = search.trim().toLowerCase();
  const filtered = medications.filter((m) => (
    (status === 'all' || (status === 'active' ? m.active : !m.active))
    && (category === 'All' || m.category === category)
    && (!q || `${m.name} ${m.doctor} ${m.category}`.toLowerCase().includes(q))
  ));

  const usedCategories = CATEGORIES.filter((c) => medications.some((m) => m.category === c));
  const toDelete = medications.find((m) => m.id === deleteId);

  const toggleActive = async (med) => {
    if (await setMedicationActive(med, !med.active)) {
      addToast(`${med.name} ${med.active ? 'paused' : 'resumed'}`, 'info');
    }
  };

  const confirmDelete = async () => {
    if (!toDelete || deleting) return;
    setDeleting(true);
    const ok = await removeMedication(toDelete);
    setDeleting(false);
    if (ok) {
      addToast(`${toDelete.name} removed`, 'warning');
      setDeleteId(null);
    }
  };

  const clearFilters = () => { setCategory('All'); setSearch(''); setStatus('all'); };

  return (
    <div className="md">
      <header className="md-head">
        <div>
          <h2>Medications</h2>
          <p>
            {counts.active} active{counts.paused ? `, ${counts.paused} paused` : ''}.
            {' '}Every medication you add is checked against the rest of your list.
          </p>
        </div>
      </header>

      {/* ───────── Toolbar ───────── */}
      <div className="md-toolbar">
        <div className="md-tabs" role="tablist" aria-label="Status">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={status === t.id}
              className={`md-tab ${status === t.id ? 'is-on' : ''}`}
              onClick={() => setStatus(t.id)}
            >
              {t.label}
              <span className="md-tab-n">{counts[t.id]}</span>
            </button>
          ))}
        </div>

        <div className="md-tools">
          <label className="md-select">
            <span className="sr-only">Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="All">All categories</option>
              {usedCategories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="md-search">
            <Search size={16} />
            <input
              id="med-search-input"
              type="search"
              placeholder="Search by name or doctor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
      </div>

      {/* ───────── Grid ───────── */}
      {filtered.length === 0 ? (
        <div className="md-empty">
          <span className="md-empty-ic"><Pill size={26} /></span>
          {medications.length === 0 ? (
            <>
              <h3>Your cabinet is empty</h3>
              <p>Add your first medication to start getting reminders and safety checks.</p>
              <button type="button" className="md-btn md-btn--primary" onClick={() => openMedForm()}>
                <Plus size={17} /> Add medication
              </button>
            </>
          ) : (
            <>
              <h3>No medications match</h3>
              <p>Try a different search or filter.</p>
              <button type="button" className="md-btn md-btn--ghost" onClick={clearFilters}>
                <X size={16} /> Clear filters
              </button>
            </>
          )}
        </div>
      ) : (
        <ul className="md-grid">
          {filtered.map((med) => {
            const times = doseTimes(med);
            const days = daysOfSupply(med);
            const low = days !== null && days <= REFILL_WARN_DAYS;
            return (
              <li key={med.id} className={`md-card ${med.active ? '' : 'is-paused'}`}>
                <div className="md-card-top">
                  <span className="md-card-ic"><Pill size={20} /></span>
                  <div className="md-card-title">
                    <h3>{med.name}</h3>
                    <p>{med.dosage} · {med.category}</p>
                  </div>
                  <div className="md-card-actions">
                    <button type="button" className="md-icon-btn" onClick={() => openMedForm(med)} aria-label={`Edit ${med.name}`} title="Edit">
                      <Pencil size={16} />
                    </button>
                    <button type="button" className="md-icon-btn md-icon-btn--danger" onClick={() => setDeleteId(med.id)} aria-label={`Remove ${med.name}`} title="Remove">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <dl className="md-facts">
                  <div>
                    <dt><Clock size={15} /> Schedule</dt>
                    <dd>
                      {med.frequency}
                      {times.length > 0 && <span>{times.map(formatTime).join(', ')}</span>}
                    </dd>
                  </div>
                  <div>
                    <dt><Package size={15} /> Supply</dt>
                    <dd className={low ? 'is-low' : ''}>
                      {days === null ? 'Not tracked' : `${days} day${days === 1 ? '' : 's'} left`}
                      {typeof med.stock === 'number' && <span>{med.stock} doses in stock</span>}
                    </dd>
                  </div>
                  <div>
                    <dt><Stethoscope size={15} /> Prescribed by</dt>
                    <dd>{med.doctor || 'Not specified'}</dd>
                  </div>
                  <div>
                    <dt><CalendarDays size={15} /> Started</dt>
                    <dd>{formatDate(med.startDate)}</dd>
                  </div>
                </dl>

                {med.notes && (
                  <p className="md-note"><StickyNote size={15} />{med.notes}</p>
                )}

                <div className="md-card-foot">
                  <span className={`md-status ${med.active ? 'is-active' : ''}`}>
                    <i aria-hidden="true" />{med.active ? 'Active' : 'Paused'}
                  </span>
                  {low && med.active && (
                    <span className="md-refill"><AlertTriangle size={14} /> Refill soon</span>
                  )}
                  <button type="button" className="md-btn md-btn--ghost md-btn--sm" onClick={() => setLabelMed(med)} aria-label={`Label information for ${med.name}`}>
                    <FileText size={15} /> Label info
                  </button>
                  <button type="button" className="md-btn md-btn--ghost md-btn--sm" onClick={() => toggleActive(med)}>
                    {med.active ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Resume</>}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {labelMed && <DrugLabel medication={labelMed} onClose={closeLabel} />}

      {/* ───────── Delete confirm ───────── */}
      {toDelete && (
        <div className="mf-overlay" onMouseDown={(e) => e.target === e.currentTarget && setDeleteId(null)}>
          <div className="mf md-confirm" role="alertdialog" aria-modal="true" aria-labelledby="md-del-h">
            <div className="md-confirm-body">
              <span className="md-confirm-ic"><Trash2 size={20} /></span>
              <h2 id="md-del-h">Remove {toDelete.name}?</h2>
              <p>
                It will be taken off your schedule and out of future interaction checks.
                If you've only stopped for a while, pause it instead to keep its history.
              </p>
            </div>
            <footer className="mf-foot">
              <button type="button" className="mf-btn mf-btn--ghost" onClick={() => setDeleteId(null)} autoFocus>Cancel</button>
              <button id="confirm-delete-btn" type="button" className="mf-btn mf-btn--danger" onClick={confirmDelete} disabled={deleting}>{deleting ? 'Removing…' : 'Remove'}</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
};

export default Medications;
