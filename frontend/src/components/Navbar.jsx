import { useEffect, useRef, useState } from 'react';
import {
  Menu, Search, Bell, ArrowLeft, ChevronDown, LogOut, UserRound, Settings, Plus,
  ShieldAlert, Clock, Package, CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildAlerts } from '../lib/schedule';
import './Navbar.css';

const PAGES = {
  // `short` matches the tab bar label on phones.
  dashboard: { title: 'Dashboard', short: 'Today', section: 'Overview' },
  medications: { title: 'Medications', short: 'Medicines', section: 'My medicines' },
  timeline: { title: 'Dose history', short: 'History', section: 'My medicines' },
  sideeffects: { title: 'Side effects', section: 'My medicines' },
  interactions: { title: 'Interactions', section: 'Safety & sharing' },
  reports: { title: 'Doctor reports', section: 'Safety & sharing' },
};

const ALERT_ICONS = { interaction: ShieldAlert, late: Clock, refill: Package };
const ROLE_LABELS = { patient: 'Patient', caregiver: 'Caregiver', clinician: 'Clinician' };

/** Closes a popover on outside click or Escape. */
function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return ref;
}

const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

const Navbar = ({ onLogout }) => {
  const { user, activePage, setActivePage, setMobileNavOpen, medications, doseLog, openMedForm } = useApp();

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Phones show search as an icon; tapping it turns the whole bar into a search field.
  const [searching, setSearching] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  const searchRef = useDismiss(searchOpen, setSearchOpen);
  const notifRef = useDismiss(notifOpen, setNotifOpen);
  const userRef = useDismiss(userOpen, setUserOpen);

  const page = PAGES[activePage] || PAGES.dashboard;
  const alerts = buildAlerts(medications, doseLog);

  const q = query.trim().toLowerCase();
  const results = q
    ? medications.filter((m) => `${m.name} ${m.category} ${m.doctor}`.toLowerCase().includes(q)).slice(0, 6)
    : [];

  const openSearch = () => {
    setSearching(true);
    // The field only becomes visible after this render, so focus it on the next frame.
    requestAnimationFrame(() => searchRef.current?.querySelector('input')?.focus());
  };

  const go = (id) => {
    setActivePage(id);
    setSearching(false);
    setNotifOpen(false);
    setUserOpen(false);
    setSearchOpen(false);
    setQuery('');
  };

  return (
    <header className={`tb ${searching ? 'is-searching' : ''}`}>
      <div className="tb-left">
        <button
          type="button"
          className="tb-icon tb-menu"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <div className="tb-title">
          <span className="tb-crumb">{page.section}</span>
          <h1>
            <span className="tb-t-long">{page.title}</span>
            <span className="tb-t-short">{page.short || page.title}</span>
          </h1>
        </div>
      </div>

      <div className="tb-right">
        {/* Search */}
        <button type="button" className="tb-icon tb-search-btn" onClick={openSearch} aria-label="Search medications">
          <Search size={19} />
        </button>
        <div className="tb-search" ref={searchRef}>
          <button type="button" className="tb-search-back" onClick={() => { setSearching(false); setQuery(''); }} aria-label="Close search">
            <ArrowLeft size={20} />
          </button>
          <Search size={16} className="tb-search-icon" />
          <input
            id="nav-search-input"
            type="search"
            placeholder="Search medications"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q) go('medications');
              if (e.key === 'Escape') { setSearching(false); setQuery(''); }
            }}
            aria-label="Search medications"
            autoComplete="off"
          />
          {searchOpen && q && (
            <div className="tb-pop tb-pop--search" role="listbox">
              {results.length === 0 ? (
                <p className="tb-empty">No medications match “{query.trim()}”.</p>
              ) : results.map((m) => (
                <button key={m.id} type="button" className="tb-result" onClick={() => go('medications')} role="option" aria-selected="false">
                  <span className="tb-dot" style={{ background: m.color }} />
                  <span className="tb-result-main">
                    <strong>{m.name}</strong>
                    <span>{m.dosage} · {m.frequency}</span>
                  </span>
                  <span className="tb-result-tag">{m.active ? m.category : 'Paused'}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button id="add-medication-btn" type="button" className="tb-add" onClick={() => openMedForm()}>
          <Plus size={17} strokeWidth={2.2} />
          <span>Add medication</span>
        </button>

        {/* Notifications */}
        <div className="tb-anchor" ref={notifRef}>
          <button
            id="notifications-btn"
            type="button"
            className={`tb-icon ${notifOpen ? 'is-on' : ''}`}
            onClick={() => { setNotifOpen((o) => !o); setUserOpen(false); }}
            aria-label={`Notifications, ${alerts.length} need attention`}
            aria-expanded={notifOpen}
          >
            <Bell size={19} />
            {alerts.length > 0 && <span className="tb-badge">{alerts.length}</span>}
          </button>
          {notifOpen && (
            <div className="tb-pop tb-pop--notif">
              <div className="tb-pop-head">
                <strong>Needs attention</strong>
                <span>{alerts.length}</span>
              </div>
              {alerts.length === 0 ? (
                <div className="tb-allclear">
                  <CheckCircle2 size={22} />
                  <p>You're all caught up.</p>
                </div>
              ) : (
                <ul className="tb-notif-list">
                  {alerts.map((a) => {
                    const Icon = ALERT_ICONS[a.kind];
                    return (
                      <li key={a.id}>
                        <button type="button" className="tb-notif" onClick={() => go(a.page)}>
                          <span className={`tb-notif-ic tone-${a.tone}`}><Icon size={16} /></span>
                          <span className="tb-notif-body">
                            <strong>{a.title}</strong>
                            <span>{a.text}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* User */}
        <div className="tb-anchor" ref={userRef}>
          <button
            type="button"
            className={`tb-user ${userOpen ? 'is-on' : ''}`}
            onClick={() => { setUserOpen((o) => !o); setNotifOpen(false); }}
            aria-expanded={userOpen}
            aria-label="Account menu"
          >
            <span className="tb-avatar">{initials(user?.name)}</span>
            <span className="tb-user-text">
              <strong>{user?.name}</strong>
              <span>{ROLE_LABELS[user?.role] || 'Patient'}</span>
            </span>
            <ChevronDown size={16} className="tb-chev" />
          </button>
          {userOpen && (
            <div className="tb-pop tb-pop--user" role="menu">
              <div className="tb-user-card">
                <span className="tb-avatar tb-avatar--lg">{initials(user?.name)}</span>
                <div>
                  <strong>{user?.name}</strong>
                  <span>{user?.email || ROLE_LABELS[user?.role]}</span>
                </div>
              </div>
              <button type="button" className="tb-menu-item" role="menuitem" disabled>
                <UserRound size={17} /> Profile <span className="tb-soon">Soon</span>
              </button>
              <button type="button" className="tb-menu-item" role="menuitem" disabled>
                <Settings size={17} /> Settings and accessibility <span className="tb-soon">Soon</span>
              </button>
              <hr />
              <button id="logout-btn" type="button" className="tb-menu-item tb-menu-item--danger" role="menuitem" onClick={onLogout}>
                <LogOut size={17} /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Navbar;
