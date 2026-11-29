import {
  LayoutDashboard, Pill, CalendarClock, Activity, ShieldAlert, FileText,
  Users, Settings, PanelLeftClose, PanelLeft, X, Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { activeInteractions, daysOfSupply, REFILL_WARN_DAYS } from '../lib/schedule';
import './Sidebar.css';

const GROUPS = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard }],
  },
  {
    label: 'My medicines',
    items: [
      { id: 'medications', label: 'Medications', Icon: Pill, badge: 'refills' },
      { id: 'timeline', label: 'Dose history', Icon: CalendarClock },
      { id: 'sideeffects', label: 'Side effects', Icon: Activity },
    ],
  },
  {
    label: 'Safety & sharing',
    items: [
      { id: 'interactions', label: 'Interactions', Icon: ShieldAlert, badge: 'interactions' },
      { id: 'reports', label: 'Doctor reports', Icon: FileText },
    ],
  },
  {
    label: 'Account',
    items: [
      { id: 'caregivers', label: 'Caregivers', Icon: Users, soon: true },
      { id: 'settings', label: 'Settings', Icon: Settings, soon: true },
    ],
  },
];

const Sidebar = () => {
  const {
    activePage, setActivePage, sidebarOpen, setSidebarOpen,
    mobileNavOpen, setMobileNavOpen, medications,
  } = useApp();

  const badges = {
    interactions: activeInteractions(medications).length,
    refills: medications.filter((m) => {
      const d = daysOfSupply(m);
      return m.active && d !== null && d <= REFILL_WARN_DAYS;
    }).length,
  };

  return (
    <aside
      className={`sb ${sidebarOpen ? '' : 'sb--mini'} ${mobileNavOpen ? 'sb--drawer-open' : ''}`}
      aria-label="Main navigation"
    >
      <div className="sb-head">
        <button type="button" className="sb-logo" onClick={() => setActivePage('dashboard')}>
          <span className="sb-logo-icon"><Pill size={18} strokeWidth={2} /></span>
          <span className="sb-logo-text">Medicine Cabinet</span>
        </button>
        <button
          type="button"
          className="sb-icon-btn sb-close"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close menu"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="sb-nav">
        {GROUPS.map((g) => (
          <div className="sb-group" key={g.label}>
            <span className="sb-group-label">{g.label}</span>
            {g.items.map(({ id, label, Icon, badge, soon }) => {
              const count = badge ? badges[badge] : 0;
              const active = activePage === id;
              return (
                <button
                  key={id}
                  id={`nav-${id}`}
                  type="button"
                  className={`sb-item ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  disabled={soon}
                  onClick={() => setActivePage(id)}
                  title={sidebarOpen ? undefined : label}
                >
                  <Icon size={19} strokeWidth={1.9} className="sb-item-icon" />
                  <span className="sb-item-label">{label}</span>
                  {soon && <span className="sb-chip">Soon</span>}
                  {count > 0 && (
                    <span className="sb-count" aria-label={`${count} need attention`}>{count}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sb-foot">
        <div className="sb-note">
          <Info size={16} />
          <p>Information only. Always check with your doctor or pharmacist before changing a medication.</p>
        </div>
        <button
          type="button"
          className="sb-collapse"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
          <span>Collapse</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
