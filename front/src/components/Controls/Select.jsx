import ExpandMore from '@mui/icons-material/esm/ExpandMore';
import './Controls.scss';

/** A dropdown of {value, label} options; the list itself is the browser's own. */
export default function Select({ label, options, value, onChange }) {
  return (
    <span className="selectControl">
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ExpandMore aria-hidden="true" />
    </span>
  );
}
