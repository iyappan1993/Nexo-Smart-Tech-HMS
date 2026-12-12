// Header summary tiles (same look as the OPD / IPD pages). cards: [{ label, value, color, icon }]
export default function StatCards({ cards }) {
  return (
    <div className="dash-stat-grid">
      {cards.map((c) => (
        <div className="dash-stat-card" key={c.label}>
          <div className="dash-stat-icon" style={{ background: `${c.color}1f`, color: c.color }}>{c.icon}</div>
          <div>
            <div className="dash-stat-value">{c.value}</div>
            <div className="dash-stat-label">{c.label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
