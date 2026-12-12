import { Link } from 'react-router-dom';

// items: [{ label, to? }] - the last item is the current page. "Home" is always first.
export default function Breadcrumb({ items }) {
  const trail = [{ label: 'Home', to: '/' }, ...items];
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      {trail.map((item, i) => {
        const last = i === trail.length - 1;
        return (
          <span key={item.label} className="breadcrumb-item">
            {last || !item.to
              ? <span className={last ? 'current' : ''}>{item.label}</span>
              : <Link to={item.to}>{item.label}</Link>}
            {!last && <span className="breadcrumb-sep">&gt;</span>}
          </span>
        );
      })}
    </nav>
  );
}
