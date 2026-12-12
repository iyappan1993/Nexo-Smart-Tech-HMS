const svgProps = {
  width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round'
};

const paths = {
  view: (
    <>
      <path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4L19.500 8.500a2.100 2.100 0 0 0-3-3L5 17z" />
      <path d="M14.500 7.500l3 3" />
    </>
  ),
  delete: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.500h6V7" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </>
  )
};

function make(kind, label, danger) {
  return function ActionIcon({ title, className = '', ...rest }) {
    const text = title || label;
    return (
      <button type="button" className={`icon-action${danger ? ' danger' : ''} ${className}`.trim()} title={text} aria-label={text} {...rest}>
        <svg {...svgProps}>{paths[kind]}</svg>
      </button>
    );
  };
}

export const ViewButton = make('view', 'View');
export const EditButton = make('edit', 'Edit');
export const DeleteButton = make('delete', 'Delete', true);
