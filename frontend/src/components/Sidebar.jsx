import { Fragment, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  UsersRound,
  UserRound,
  ShieldCheck,
  HeartHandshake,
  Stethoscope,
  ClipboardCheck,
  CalendarDays,
  HeartPulse,
  Building2,
  BedDouble,
  CreditCard,
  Clock,
  Baby,
  Bell,
  Siren,
  Activity,
  Pill,
  Store,
  Droplets,
  FlaskConical,
  FileText,
  ChevronDown,
  ChartColumn,
  Hospital,
  TestTube,
  ShieldPlus,
  Wallet,
  PiggyBank,
  Package
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Links without `roles` are visible to every role.
const STAFF = ['admin', 'receptionist'];
const CLINICAL = [...STAFF, 'doctor', 'nurse'];

const dashboardLink = { to: '/', label: 'Dashboard', Icon: LayoutDashboard, color: '#0d9488' };

const links = [
  { to: '/nurses/attendance', label: 'Nurse Attendance', Icon: ClipboardCheck, color: '#f59e0b', roles: STAFF },
  { to: '/appointments', label: 'Appointments', Icon: CalendarDays, color: '#ec4899' },
  { to: '/opd', label: 'OPD', Icon: HeartPulse, color: '#0ea5e9', roles: CLINICAL },
  { to: '/ipd', label: 'IPD', Icon: Building2, color: '#10b981', roles: CLINICAL },
  { to: '/discharge-summary', label: 'Discharge Summary', Icon: FileText, color: '#0d9488', roles: CLINICAL },
  { to: '/emergency', label: 'Emergency Care', Icon: Siren, color: '#dc2626', roles: CLINICAL },
  { to: '/icu', label: 'ICU', Icon: Activity, color: '#0891b2', roles: CLINICAL },
  { to: '/dialysis', label: 'Dialysis', Icon: Droplets, color: '#2563eb', roles: CLINICAL },
  { to: '/beds', label: 'Bed Management', Icon: BedDouble, color: '#f97316', roles: CLINICAL },
  { to: '/lab-tests', label: 'Lab Test Master', Icon: FlaskConical, color: '#7c3aed', roles: CLINICAL },
  { to: '/lab-results', label: 'Lab Results', Icon: TestTube, color: '#9333ea', roles: CLINICAL },
  { to: '/medicine', label: 'Medicine', Icon: Pill, color: '#a855f7', roles: CLINICAL },
  { to: '/pharmacy', label: 'Pharmacy', Icon: Store, color: '#059669', roles: CLINICAL },
  { to: '/stores', label: 'Purchase & Stores', Icon: Package, color: '#b45309', roles: STAFF },
  { to: '/billing', label: 'Billing', Icon: CreditCard, color: '#8b5cf6', roles: STAFF },
  { to: '/claims', label: 'Insurance Claims', Icon: ShieldPlus, color: '#0284c7', roles: STAFF },
  { to: '/advances', label: 'Advances & Refunds', Icon: PiggyBank, color: '#db2777', roles: STAFF },
  { to: '/day-end', label: 'Day-end Cash', Icon: Wallet, color: '#15803d', roles: STAFF },
  { to: '/reports', label: 'Reports & Analytics', Icon: ChartColumn, color: '#0369a1', roles: STAFF },
  { to: '/slots', label: 'Slot Management', Icon: Clock, color: '#14b8a6', roles: ['admin', 'doctor'] },
  { to: '/mch', label: 'Mother & Child', Icon: Baby, color: '#e11d48', roles: STAFF },
  { to: '/notifications', label: 'Notifications', Icon: Bell, color: '#6366f1', roles: STAFF }
];

const facilityRoles = [
  { to: '/patients', label: 'Patients', Icon: UserRound, color: '#6366f1' },
  { to: '/users', label: 'Admin', Icon: ShieldCheck, color: '#0ea5e9', adminOnly: true },
  { to: '/nurses', label: 'Nurses', Icon: HeartHandshake, color: '#ec4899' },
  { to: '/doctors', label: 'Doctors', Icon: Stethoscope, color: '#10b981' }
];

// Shown together under the collapsible "Clinical" group, in this order.
const clinicalGroupPaths = ['/opd', '/ipd', '/icu', '/emergency'];

// Detail pages (e.g. /users/:id) should keep their parent list link highlighted.
// /nurses/attendance is its own separate sidebar item, so it's excluded from the /nurses match.
function isFacilityRoleActive(pathname, to) {
  if (pathname === to) return true;
  if (to === '/nurses' && pathname.startsWith('/nurses/attendance')) return false;
  return pathname.startsWith(`${to}/`);
}

function NavIcon({ Icon, color, size = 'md' }) {
  return (
    <span className={'nav-icon nav-icon-' + size} style={{ '--tile': color }}>
      <Icon size={size === 'sm' ? 14 : 17} strokeWidth={2} aria-hidden="true" />
    </span>
  );
}

export default function Sidebar({ collapsed, onToggle, onNavigate }) {
  const { user } = useAuth();
  const location = useLocation();
  const facilityPaths = facilityRoles.map((r) => r.to);
  const [facilityOpen, setFacilityOpen] = useState(
    facilityPaths.some((p) => isFacilityRoleActive(location.pathname, p))
  );

  const inClinicalGroup = clinicalGroupPaths.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));
  const [clinicalOpen, setClinicalOpen] = useState(inClinicalGroup);
  // Open the group when one of its pages is reached from elsewhere, e.g. a dashboard shortcut.
  useEffect(() => {
    if (inClinicalGroup) setClinicalOpen(true);
  }, [inClinicalGroup]);

  // Doctors and nurses get a flat, limited menu instead of the Facility Users group.
  const isLimitedRole = user?.role === 'doctor' || user?.role === 'nurse';
  const visibleRoles = facilityRoles.filter((r) => !r.adminOnly || user?.role === 'admin');
  const visibleLinks = links.filter((l) => !l.roles || l.roles.includes(user?.role));
  // "Nurse Attendance" belongs with the people-management links; the rest follow it.
  const peopleLinks = visibleLinks.filter((l) => l.to === '/nurses/attendance');
  const clinicalLinks = clinicalGroupPaths.map((to) => visibleLinks.find((l) => l.to === to)).filter(Boolean);
  const otherLinks = visibleLinks.filter((l) => l.to !== '/nurses/attendance' && !clinicalGroupPaths.includes(l.to));

  const renderLink = (link) => (
    <NavLink
      key={link.to}
      to={link.to}
      end={link.to === '/'}
      title={collapsed ? link.label : undefined}
      className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
      onClick={onNavigate}
    >
      <NavIcon Icon={link.Icon} color={link.color} />
      {!collapsed && <span className="nav-label">{link.label}</span>}
    </NavLink>
  );

  // The icon-only sidebar has no room for a group, so its pages are listed directly.
  const clinicalSection = collapsed ? clinicalLinks.map(renderLink) : clinicalLinks.length > 0 && (
    <>
      <button
        type="button"
        className="nav-link nav-group-toggle"
        aria-expanded={clinicalOpen}
        onClick={() => setClinicalOpen((o) => !o)}
      >
        <NavIcon Icon={Hospital} color="#0ea5e9" />
        <span className="nav-label">Clinical</span>
        <ChevronDown size={15} aria-hidden="true" className={'nav-chevron' + (clinicalOpen ? ' open' : '')} />
      </button>
      {clinicalOpen && (
        <div className="nav-subgroup">
          {clinicalLinks.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => 'nav-link nav-sublink' + (isActive ? ' active' : '')}
              onClick={onNavigate}
            >
              <NavIcon Icon={link.Icon} color={link.color} size="sm" />
              <span className="nav-label">{link.label}</span>
            </NavLink>
          ))}
        </div>
      )}
    </>
  );

  return (
    <aside className={'sidebar' + (collapsed ? ' collapsed' : '')}>
      <div className="brand">
        {!collapsed && (
          <div className="brand-text">
            <img className="brand-logo" src="/logo.svg" alt="Nexo Smart Tech" />
            <div>
              <div className="brand-title">Nexo Smart Tech</div>
              <div className="brand-subtitle">Management System</div>
            </div>
          </div>
        )}
        <button className="hamburger-btn" onClick={onToggle} aria-label="Toggle menu">
          <span />
          <span />
          <span />
        </button>
      </div>
      <nav>
        {renderLink(dashboardLink)}

        {isLimitedRole && (
          <NavLink
            to="/patients"
            title={collapsed ? 'Patients' : undefined}
            className={'nav-link' + (isFacilityRoleActive(location.pathname, '/patients') ? ' active' : '')}
            onClick={onNavigate}
          >
            <NavIcon Icon={UserRound} color="#6366f1" />
            {!collapsed && <span className="nav-label">Patients</span>}
          </NavLink>
        )}

        {user?.role === 'doctor' && (
          <NavLink
            to="/nurses"
            title={collapsed ? 'Nurses' : undefined}
            className={'nav-link' + (isFacilityRoleActive(location.pathname, '/nurses') ? ' active' : '')}
            onClick={onNavigate}
          >
            <NavIcon Icon={HeartHandshake} color="#ec4899" />
            {!collapsed && <span className="nav-label">Nurses</span>}
          </NavLink>
        )}

        {!isLimitedRole && (
          <button
            type="button"
            className="nav-link nav-group-toggle"
            title={collapsed ? 'Facility Users' : undefined}
            onClick={() => setFacilityOpen((o) => !o)}
          >
            <NavIcon Icon={UsersRound} color="#6366f1" />
            {!collapsed && (
              <>
                <span className="nav-label">Facility Users</span>
                <ChevronDown
                  size={15}
                  aria-hidden="true"
                  className={'nav-chevron' + (facilityOpen ? ' open' : '')}
                />
              </>
            )}
          </button>
        )}
        {!isLimitedRole && !collapsed && facilityOpen && (
          <div className="nav-subgroup">
            {visibleRoles.map((role) => (
              <NavLink
                key={role.to}
                to={role.to}
                className={'nav-link nav-sublink' + (isFacilityRoleActive(location.pathname, role.to) ? ' active' : '')}
                onClick={onNavigate}
              >
                <NavIcon Icon={role.Icon} color={role.color} size="sm" />
                <span className="nav-label">{role.label}</span>
              </NavLink>
            ))}
          </div>
        )}

        {peopleLinks.map(renderLink)}

        {otherLinks.map((link) => (
          <Fragment key={link.to}>
            {renderLink(link)}
            {link.to === '/appointments' && clinicalSection}
          </Fragment>
        ))}
      </nav>
    </aside>
  );
}
