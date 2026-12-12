export default function DetailPanel({ title, onEdit, fields }) {
  return (
    <div className="detail-panel">
      <span className="detail-panel-legend">{title}</span>
      {onEdit && (
        <button type="button" className="btn btn-outline btn-sm detail-edit-btn" onClick={onEdit}>
          &#9998; Edit
        </button>
      )}
      <div className="detail-grid">
        {fields.map((f) => (
          <div className="detail-field" key={f.label}>
            <div className="detail-field-label">{f.label}</div>
            <div className="detail-field-value">{f.value || '-'}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
