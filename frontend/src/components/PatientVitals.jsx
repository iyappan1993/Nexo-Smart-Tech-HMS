import { useEffect, useState } from 'react';
import api from '../api/axios';
import { calcBmi } from '../utils/bmi';

const LEVELS = {
  low: { label: 'Low', color: '#2f80ed', soft: '#e8f1fd' },
  medium: { label: 'Medium', color: '#1fa971', soft: '#e3f6ee' },
  high: { label: 'High', color: '#e5484d', soft: '#fdeaea' }
};

// Each metric has a gauge scale and bands (from -> to) that decide Low / Medium / High.
const METRICS = [
  { key: 'bp', title: 'Blood Pressure', unit: 'mmHg', scale: [70, 200], bands: [[70, 90, 'low'], [90, 120, 'medium'], [120, 200, 'high']], value: (p) => p.systolic, text: (p) => `${p.systolic}/${p.diastolic ?? '-'}`, series: [{ key: 'systolic', label: 'Systolic', color: '#0f4c81' }, { key: 'diastolic', label: 'Diastolic', color: '#e07a1f' }], level: (p) => bpLevel(p.systolic, p.diastolic) },
  { key: 'pulse', title: 'Pulse', unit: 'bpm', scale: [30, 180], bands: [[30, 60, 'low'], [60, 100, 'medium'], [100, 180, 'high']], series: [{ key: 'pulse', label: 'Pulse', color: '#d6336c' }] },
  { key: 'spo2', title: 'SpO2', unit: '%', scale: [80, 100], bands: [[80, 95, 'low'], [95, 100, 'medium']], series: [{ key: 'spo2', label: 'SpO2', color: '#1c9a6c' }] },
  { key: 'temperature', title: 'Temperature', unit: '°F', scale: [94, 106], bands: [[94, 97, 'low'], [97, 99.5, 'medium'], [99.5, 106, 'high']], series: [{ key: 'temperature', label: 'Temperature', color: '#7048e8' }] },
  { key: 'respRate', title: 'Respiratory Rate', unit: '/min', scale: [4, 40], bands: [[4, 12, 'low'], [12, 20, 'medium'], [20, 40, 'high']], series: [{ key: 'respRate', label: 'Resp. rate', color: '#0b7285' }] }
];

function bpLevel(s, d) {
  if (s == null) return null;
  if (s >= 120 || (d != null && d >= 80)) return 'high';
  if (s < 90 || (d != null && d < 60)) return 'low';
  return 'medium';
}

function levelFromBands(value, bands) {
  if (value == null) return null;
  if (value < bands[0][0]) return bands[0][2];
  for (const [from, to, level] of bands) if (value >= from && value < to) return level;
  return bands[bands.length - 1][2];
}

// ---- Three-segment Low / Medium / High meter ----
function Meter({ level }) {
  return (
    <div className="vmeter">
      <div className="vmeter-bars">
        {['low', 'medium', 'high'].map((l) => (
          <i key={l} style={l === level ? { background: LEVELS[l].color } : undefined} />
        ))}
      </div>
      <div className="vmeter-labels">
        {['low', 'medium', 'high'].map((l) => <span key={l} className={l === level ? 'on' : ''}>{LEVELS[l].label}</span>)}
      </div>
    </div>
  );
}

// ---- Small trend line under each gauge ----
const fmt = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

function Trend({ points, metric, dark }) {
  const data = points.filter((p) => metric.series.some((s) => p[s.key] != null));
  if (data.length < 2) return <div className="trend-note">Trend appears after 2 or more readings</div>;
  const W = 300, H = 90, L = 8, R2 = 8, T = 8, B = 18;
  const vals = data.flatMap((p) => metric.series.map((s) => p[s.key]).filter((v) => v != null));
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const x = (i) => L + (i * (W - L - R2)) / (data.length - 1);
  const y = (v) => T + ((max - v) * (H - T - B)) / span;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="vitals-svg">
      {metric.series.map((s) => {
        const pts = data.map((p, i) => (p[s.key] != null ? [x(i), y(p[s.key]), p] : null)).filter(Boolean);
        return (
          <g key={s.key}>
            <polyline fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" points={pts.map((q) => `${q[0]},${q[1]}`).join(' ')} />
            {pts.map((q, i) => (
              <circle key={i} cx={q[0]} cy={q[1]} r="3.5" fill={s.color}>
                <title>{`${s.label}: ${q[2][s.key]} ${metric.unit} - ${new Date(q[2].at).toLocaleString()} (${q[2].source})`}</title>
              </circle>
            ))}
          </g>
        );
      })}
      <text x={L} y={H - 4} fontSize="10" fill={dark ? '#9fb6cf' : '#9ca3af'}>{fmt(data[0].at)}</text>
      <text x={W - R2} y={H - 4} fontSize="10" fill={dark ? '#9fb6cf' : '#9ca3af'} textAnchor="end">{fmt(data[data.length - 1].at)}</text>
    </svg>
  );
}

function VitalCard({ title, level, value, unit, foot, hero }) {
  const lv = LEVELS[level];
  return (
    <div className={`vcard${hero ? ' vcard-hero' : ''}`}>
      <div className="vcard-head">
        <div className="vcard-title">{title}</div>
        <span className="vcard-badge" style={hero ? undefined : { background: lv.soft, color: lv.color }}>{lv.label}</span>
      </div>
      <div className="vcard-value"><b>{value}</b><span>{unit}</span></div>
      <Meter level={level} />
      {foot}
    </div>
  );
}

export default function PatientVitals({ patientId }) {
  const [points, setPoints] = useState(null);
  const [body, setBody] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/patients/${patientId}/vitals`).then((res) => { setPoints(res.data.points); setBody(res.data); }).catch(() => setError('Failed to load vitals'));
  }, [patientId]);

  if (error) return <div className="alert-error" style={{ marginTop: 24 }}>{error}</div>;
  if (!points) return <div className="notes-section">Loading...</div>;

  const bmi = calcBmi(body.height, body.weight);
  const bmiLevel = bmi ? (bmi.value < 18.5 ? 'low' : bmi.value < 25 ? 'medium' : 'high') : null;
  const withData = METRICS.filter((m) => points.some((p) => m.series.some((s) => p[s.key] != null)));
  const bpMetric = METRICS[0];
  const bpData = withData.includes(bpMetric);
  const bpLatest = bpData ? [...points].reverse().find((p) => p.systolic != null) : null;
  const darkBp = { ...bpMetric, series: [{ key: 'systolic', label: 'Systolic', color: '#ffffff' }, { key: 'diastolic', label: 'Diastolic', color: '#ff8a7a' }] };
  const others = withData.filter((m) => m.key !== 'bp');

  return (
    <div className="notes-section vitals-page">
      <div className="vitals-top">
        <div>
          <h3 className="vitals-h">Vitals</h3>
          <p className="vitals-sub">Latest reading for each vital. Sources: registration, OPD visits and IPD progress notes.</p>
        </div>
        {(body.height || body.weight) && (
          <div className="vitals-pills">
            {body.height ? <span>Height {body.height} cm</span> : null}
            {body.weight ? <span>Weight {body.weight} kg</span> : null}
          </div>
        )}
      </div>
      {withData.length === 0 && !bmi ? (
        <div className="notes-empty"><div className="notes-empty-icon">&#128200;</div><p>No vitals recorded yet.</p></div>
      ) : (
        <div className={`vitals-board${bpData ? ' has-hero' : ''}`}>
          {bpData && (
            <VitalCard hero title={bpMetric.title} level={bpMetric.level(bpLatest)} value={bpMetric.text(bpLatest)} unit={bpMetric.unit}
              foot={
                <>
                  <div className="vcard-sub"><span>Systolic {bpLatest.systolic}</span><span>Diastolic {bpLatest.diastolic ?? '-'}</span></div>
                  <Trend points={points} metric={darkBp} dark />
                </>
              } />
          )}
          {others.map((m) => {
            const latest = [...points].reverse().find((p) => m.series.some((s) => p[s.key] != null));
            const v = latest[m.series[0].key];
            return <VitalCard key={m.key} title={m.title} level={levelFromBands(v, m.bands)} value={v} unit={m.unit} foot={<Trend points={points} metric={m} />} />;
          })}
          {bmi && (
            <VitalCard title="BMI" level={bmiLevel} value={bmi.value} unit="kg/m²"
              foot={<div className="trend-note">{bmi.category} &middot; {body.height} cm &middot; {body.weight} kg</div>} />
          )}
        </div>
      )}
    </div>
  );
}
