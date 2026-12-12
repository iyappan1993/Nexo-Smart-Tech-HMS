import DatePicker from './DatePicker.jsx';

// Date field shown as DD/MM/YYYY and picked from the calendar popover.
// `value` and `onChange` use YYYY-MM-DD; onChange receives the plain string.
export default function DateTextInput({ value, onChange, max }) {
  return <DatePicker value={value} max={max} onChange={(e) => onChange(e.target.value)} />;
}
