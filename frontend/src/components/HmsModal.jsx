// `drawer` slides the panel in from the right, like the Appointment details view.
// Shared dialog shell for OPD/IPD: title bar with close button, scrollable body and a footer for actions.
export default function HmsModal({ title, badge, wide, drawer, onClose, footer, children }) {
  return (
    <div className={'modal-overlay' + (drawer ? ' appt-drawer-overlay' : '')} onClick={onClose}>
      <div className={'modal-card hms-modal' + (wide ? ' wide' : '') + (drawer ? ' hms-drawer' : '')} onClick={(e) => e.stopPropagation()}>
        <div className="hms-modal-header">
          <h3>{title}</h3>
          {badge}
          <button type="button" className="appt-detail-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        <div className="hms-modal-body">{children}</div>
        {footer && <div className="hms-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
