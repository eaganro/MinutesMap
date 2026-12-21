import '../SeasonChart/SeasonChart.scss';

/** A row of choices, one of them on. Options are {value, label}. */
export default function Choices({ label, options, value, onChange }) {
  return (
    <div className="scControlGroup" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="scControl"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
