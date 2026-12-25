import { useCallback, useState } from 'react';
import {
  House, Pill, Plus, CalendarClock, LayoutGrid, Activity, ShieldAlert, FileText,
  Users, Settings, LogOut, ChevronRight, Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { activeInteractions, daysOfSupply, REFILL_WARN_DAYS } from '../lib/schedule';
import BottomSheet from './BottomSheet';
import './BottomNav.css';

/** Pages reached from the More sheet rather than their own tab. */
const MORE_PAGES = [
  { id: 'sideeffects', label: 'Side effects', hint: 'Log how you feel', Icon: Activity },
  { id: 'interactions', label: 'Interactions', hint: 'Check medicines together', Icon: ShieldAlert, badge: 'interactions' },
  { id: 'reports', label: 'Doctor reports', hint: 'Summary for appointments', Icon: FileText },
];
const SOON = [
  { id: 'caregivers', label: 'Caregivers', Icon: Users },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

const Tab = ({ label, Icon, count, active, onClick }) => (
  <button type="button" className={`bn-tab ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}>
    <span className="bn-ic">
      <Icon size={22} strokeWidth={active ? 2.2 : 1.9} />
      {count > 0 && <span className="bn-dot" aria-label={`${count} need attention`}>{count}</span>}
    </span>
    <span className="bn-label">{label}</span>
  </button>
);

/**
 * The tab bar shown on phones in place of the sidebar: the four most used places,
 * a raised button to add a medication, and a More sheet for everything else.
 */
const BottomNav = ({ onLogout }) => {
  const { user, activePage, setActivePage, medications, openMedForm } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  const counts = {
    interactions: activeInteractions(medications).length,
    refills: medications.filter((m) => {
      const d = daysOfSupply(m);
      return m.active && d !== null && d <= REFILL_WARN_DAYS;
    }).length,
  };
  const onMorePage = MORE_PAGES.some((p) => p.id === activePage);

  const go = (id) => {
    setMoreOpen(false);
    setActivePage(id);
  };

  return (
    <>
      <nav className="bn" aria-label="Main navigation">
        <Tab label="Today" Icon={House} active={activePage === 'dashboard'} onClick={() => go('dashboard')} />
        <Tab label="Medicines" Icon={Pill} count={counts.refills} active={activePage === 'medications'} onClick={() => go('medications')} />
        <div className="bn-fab-slot">
          <button type="button" className="bn-fab" onClick={() => openMedForm()} aria-label="Add medication">
            <Plus size={26} strokeWidth={2.4} />
          </button>
        </div>
        <Tab label="History" Icon={CalendarClock} active={activePage === 'timeline'} onClick={() => go('timeline')} />
        <Tab
          label="More"
          Icon={LayoutGrid}
          count={counts.interactions}
          active={moreOpen || onMorePage}
          onClick={() => setMoreOpen(true)}
        />
      </nav>

      {moreOpen && (
        <BottomSheet title="More" onClose={closeMore}>
          <div className="bn-user">
            <span className="bn-avatar">{initials(user?.name)}</span>
            <div>
              <strong>{user?.name}</strong>
              <span>{user?.email}</span>
            </div>
          </div>

          <ul className="bn-list">
            {MORE_PAGES.map(({ id, label, hint, Icon, badge }) => (
              <li key={id}>
                <button type="button" className={`bn-row ${activePage === id ? 'is-active' : ''}`} onClick={() => go(id)}>
                  <span className="bn-row-ic"><Icon size={20} /></span>
                  <span className="bn-row-text"><strong>{label}</strong><span>{hint}</span></span>
                  {badge && counts[badge] > 0 && <span className="bn-count">{counts[badge]}</span>}
                  <ChevronRight size={18} className="bn-chev" />
                </button>
              </li>
            ))}
          </ul>

          <ul className="bn-list bn-list--quiet">
            {SOON.map(({ id, label, Icon }) => (
              <li key={id}>
                <button type="button" className="bn-row" disabled>
                  <span className="bn-row-ic"><Icon size={20} /></span>
                  <span className="bn-row-text"><strong>{label}</strong></span>
                  <span className="bn-soon">Soon</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="bn-row bn-row--danger" onClick={() => { setMoreOpen(false); onLogout(); }}>
                <span className="bn-row-ic"><LogOut size={20} /></span>
                <span className="bn-row-text"><strong>Sign out</strong></span>
              </button>
            </li>
          </ul>

          <p className="bn-note"><Info size={14} />Information only. Check with your doctor or pharmacist before changing a medication.</p>
        </BottomSheet>
      )}
    </>
  );
};

export default BottomNav;
