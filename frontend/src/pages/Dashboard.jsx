import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Breadcrumb from '../components/Breadcrumb';

const svgProps = {
  width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round'
};

const PulseIcon = () => (
  <svg {...svgProps}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>
);
const BedIcon = () => (
  <svg {...svgProps}><path d="M3 7v11M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="1.5" /></svg>
);
const SirenIcon = () => (
  <svg {...svgProps}><path d="M7 18v-6a5 5 0 0 1 10 0v6" /><path d="M5 21h14M12 3V2M4.5 6.5 3.8 5.8M19.5 6.5l.7-.7" /></svg>
);
const DropIcon = () => (
  <svg {...svgProps}><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" /></svg>
);
const CalendarIcon = () => (
  <svg {...svgProps}><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>
);
const ClockIcon = () => (
  <svg {...svgProps}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
const UsersIcon = () => (
  <svg {...svgProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.5 2.4 3.5 5.2" /></svg>
);
const StethoscopeIcon = () => (
  <svg {...svgProps}><path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v2a4 4 0 0 0 8 0v-1" /><circle cx="18" cy="12" r="2" /></svg>
);
const HeartIcon = () => (
  <svg {...svgProps}><path d="M12 20s-7.5-4.6-9-9.5C2 7 4.2 4.5 7 4.5c1.9 0 3.4 1 5 3 1.6-2 3.1-3 5-3 2.8 0 5 2.5 4 6C19.500 15.400 12 20 12 20z" /></svg>
);
const ShieldIcon = () => (
  <svg {...svgProps}><path d="M12 3l8 3v6c0 4.5-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6z" /></svg>
);
const PersonPlusIcon = () => (
  <svg {...svgProps}><circle cx="9" cy="8" r="3.5" /><path d="M2.500 20c0-3.300 2.900-5.500 6.500-5.500s6.500 2.200 6.500 5.500M19 8v6M16 11h6" /></svg>
);
const CalendarPlusIcon = () => (
  <svg {...svgProps}><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M12 13v5M9.500 15.500h5" /></svg>
);

const DEPARTMENT_TONES = [
  { color: '#0f766e', bg: '#e1f2ef' },
  { color: '#1e3a6e', bg: '#e8ecf6' },
  { color: '#c2780f', bg: '#fdf0de' },
  { color: '#4b5563', bg: '#eceff3' }
];

function formatToday() {
  const d = new Date();
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' });
  const rest = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return `${weekday}, ${rest}`;
}

function Donut({ rows, total }) {
  const size = 124, stroke = 16, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="dx-donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rows.map((x) => `${x.label} ${x.value}`).join(', ')}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5ebea" strokeWidth={stroke} />
        {total > 0 && rows.filter((x) => x.value > 0).map((x) => {
          const len = (x.value / total) * c;
          const el = (
            <circle key={x.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={x.color} strokeWidth={stroke}
              strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="dx-donut-center"><strong>{total}</strong><span>people</span></div>
    </div>
  );
}

function SplitBar({ segments }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div className="dx-bar" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join(', ')}>
      {total === 0 ? (
        <span className="dx-bar-seg" style={{ flex: 1, background: '#cbd5e1' }} />
      ) : (
        segments.filter((s) => s.value > 0).map((s) => (
          <span key={s.label} className="dx-bar-seg" style={{ flex: s.value, background: s.color }} />
        ))
      )}
    </div>
  );
}

function LegendList({ rows }) {
  return (
    <ul className="dx-legend">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="dx-dot" style={{ background: r.color }} />
          <span className="dx-legend-label">{r.label}</span>
          <span className="dx-legend-value">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [visitStats, setVisitStats] = useState({});
  const [units, setUnits] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/visits/summary').then((res) => setVisitStats(res.data)).catch(() => {});
    // Specialty units: each one is optional, so a failure just leaves its card at 0.
    api.get('/emergency/summary').then((res) => setUnits((u) => ({ ...u, emergency: res.data }))).catch(() => {});
    api.get('/icu/patients').then((res) => setUnits((u) => ({ ...u, icu: res.data.summary }))).catch(() => {});
    api.get('/dialysis/summary').then((res) => setUnits((u) => ({ ...u, dialysis: res.data }))).catch(() => {});
    api.get('/dashboard/stats')
      .then((res) => setStats(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="page">Loading dashboard...</div>;
  if (!stats) return <div className="page">Unable to load the dashboard.</div>;

  // Skip a leading "Dr."/"Dr" title so doctors see their name, not just "Dr."
  const nameParts = (user?.name || '').trim().split(/\s+/).filter(Boolean);
  const hasTitle = nameParts.length > 1 && /^dr\.?$/i.test(nameParts[0]);
  const firstName = hasTitle ? `${nameParts[0]} ${nameParts[1]}` : nameParts[0] || '';

  const glance = [
    { label: "Today's OPD", value: visitStats.opdToday ?? 0, to: '/opd', icon: <PulseIcon />, color: '#0f766e', bg: '#e1f2ef' },
    { label: 'IPD admitted', value: visitStats.ipdAdmitted ?? 0, to: '/ipd', icon: <BedIcon />, color: '#1e3a6e', bg: '#e8ecf6' },
    { label: "Today's appointments", value: stats.todaysAppointments ?? 0, to: '/appointments', icon: <CalendarIcon />, color: '#c2780f', bg: '#fdf0de' },
    { label: 'Upcoming appointments', value: stats.upcomingAppointmentsCount ?? 0, to: '/appointments', icon: <ClockIcon />, color: '#5f6b7a', bg: '#eceff3' }
  ];

  const specialty = [
    { label: 'Emergency - open cases', value: units.emergency?.open ?? 0, note: units.emergency?.critical ? `${units.emergency.critical} critical` : '', to: '/emergency', icon: <SirenIcon />, color: '#dc2626', bg: '#fee2e2' },
    { label: 'ICU patients', value: units.icu?.occupied ?? 0, note: units.icu?.critical ? `${units.icu.critical} need attention` : '', to: '/icu', icon: <PulseIcon />, color: '#0891b2', bg: '#cffafe' },
    { label: 'Dialysis in progress', value: units.dialysis?.inProgress ?? 0, note: `${units.dialysis?.scheduledToday ?? 0} scheduled today`, to: '/dialysis', icon: <DropIcon />, color: '#2563eb', bg: '#dbeafe' }
  ];

  const totals = [
    { label: 'Total patients', value: stats.totalPatients ?? 0, color: '#0f766e', bg: '#e1f2ef', icon: <UsersIcon /> },
    { label: 'Total doctors', value: stats.totalDoctors ?? 0, color: '#1e3a6e', bg: '#e8ecf6', icon: <StethoscopeIcon /> },
    { label: 'Total nurses', value: stats.totalNurses ?? 0, color: '#d98a1c', bg: '#fdf0de', icon: <HeartIcon /> },
    { label: 'Total admins', value: stats.totalAdmins ?? 0, color: '#4b5563', bg: '#eceff3', icon: <ShieldIcon /> }
  ];

  const today = stats.todaysAppointments ?? 0;
  const upcoming = stats.upcomingAppointmentsCount ?? 0;
  const history = stats.historyAppointmentsCount ?? 0;
  const apptRows = [
    { label: 'Today', value: today, color: '#0f766e' },
    { label: 'Upcoming', value: upcoming, color: '#d98a1c' },
    { label: 'History', value: history, color: '#b8c2cc' }
  ];
  // Today's appointments are also counted in upcoming/history, so the headline total comes from the API.
  const apptTotal = stats.totalAppointments ?? today + upcoming + history;

  const teamRows = [
    { label: 'Doctors', value: stats.totalDoctors ?? 0, color: '#0f766e' },
    { label: 'Nurses', value: stats.totalNurses ?? 0, color: '#d98a1c' },
    { label: 'Admins', value: stats.totalAdmins ?? 0, color: '#1e3a6e' }
  ];
  const teamTotal = teamRows.reduce((s, r) => s + r.value, 0);

  const go = (to) => navigate(to, { state: { openForm: true } });

  const departments = stats.doctorsByDepartment || [];

  return (
    <div className="page dx">
      <Breadcrumb items={[{ label: "Dashboard" }]} />
      <div className="dx-head">
        <div>
          <h2 className="dx-title">Welcome back{firstName ? `, ${firstName}` : ''}</h2>
          <p className="dx-subtitle">Overview of Nexo Smart Tech operations</p>
        </div>
        <span className="dx-date"><CalendarIcon />{formatToday()}</span>
      </div>

      <h3 className="dx-section">Today at a glance</h3>
      <div className="dx-hero-grid">
        {glance.map((g) => (
          <div className="dx-hero-card dx-hero-link" key={g.label} role="link" tabIndex={0} onClick={() => navigate(g.to)} onKeyDown={(e) => e.key === 'Enter' && navigate(g.to)}>
            <div className="dx-hero-label">
              <span className="dx-hero-icon" style={{ background: g.bg, color: g.color }}>{g.icon}</span>
              <span>{g.label}</span>
            </div>
            <div className="dx-hero-value">{g.value}</div>
          </div>
        ))}
      </div>

      <h3 className="dx-section">Specialty units</h3>
      <div className="dx-hero-grid dx-hero-grid-3">
        {specialty.map((g) => (
          <div className="dx-hero-card dx-hero-link" key={g.label} role="link" tabIndex={0} onClick={() => navigate(g.to)} onKeyDown={(e) => e.key === 'Enter' && navigate(g.to)}>
            <div className="dx-hero-label">
              <span className="dx-hero-icon" style={{ background: g.bg, color: g.color }}>{g.icon}</span>
              <span>{g.label}</span>
            </div>
            <div className="dx-hero-value">{g.value}</div>
            {g.note && <div className="dx-hero-note">{g.note}</div>}
          </div>
        ))}
      </div>

      <section className="dx-card dx-directory">
        <div className="dx-totals">
          {totals.map((t) => (
            <div className="dx-total-card" key={t.label}>
              <div className="dx-total-icon" style={{ background: t.bg, color: t.color }}>{t.icon}</div>
              <div>
                <div className="dx-total-value">{t.value}</div>
                <div className="dx-total-label">{t.label}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="dx-card" style={{ marginBottom: 16 }}>
        <div className="dx-card-head">
          <h3>Doctors by department</h3>
          <span>{stats.totalDoctors ?? 0} doctors</span>
        </div>
        {departments.length === 0 ? (
          <p className="dx-empty">No doctors added yet.</p>
        ) : (
          <ul className="dx-depts">
            {departments.map((d, i) => {
              const tone = DEPARTMENT_TONES[i % DEPARTMENT_TONES.length];
              return (
                <li className="dx-dept" key={d.department}>
                  <span className="dx-total-icon" style={{ background: tone.bg, color: tone.color }}><StethoscopeIcon /></span>
                  <div>
                    <div className="dx-dept-name">{d.department}</div>
                    <div className="dx-dept-count">{d.count} {d.count === 1 ? 'doctor' : 'doctors'}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="dx-panels">
        <section className="dx-card dx-col">
          <div className="dx-card-head">
            <h3>Appointments</h3>
            <span>{apptTotal} in total</span>
          </div>
          <SplitBar segments={apptRows} />
          <LegendList rows={apptRows} />
        </section>

        <section className="dx-card dx-col">
          <div className="dx-card-head">
            <h3>Team</h3>
            <span>{teamTotal} on record</span>
          </div>
          <div className="dx-team">
            <Donut rows={teamRows} total={teamTotal} />
            <LegendList rows={teamRows} />
          </div>
        </section>

        <section className="dx-card dx-col">
          <div className="dx-card-head">
            <h3>Quick actions</h3>
          </div>
          <div className="dx-actions">
            <button type="button" className="dx-action" onClick={() => go('/patients')}>
              <span className="dx-action-icon" style={{ background: '#e1f2ef', color: '#0f766e' }}><PersonPlusIcon /></span> Onboard patient
            </button>
            <button type="button" className="dx-action" onClick={() => go('/appointments')}>
              <span className="dx-action-icon" style={{ background: '#fdf0de', color: '#c2780f' }}><CalendarPlusIcon /></span> Book appointment
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
