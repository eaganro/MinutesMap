import './Controls.scss';

/**
 * A row of choices, one of them on. Options are {value, label}, with a `shortLabel` where
 * phones need one and a `name` for screen readers where the label alone says too little.
 * `prefix` is shown before them, to say what they choose.
 */
export default function Choices({ label, prefix = null, options, value, onChange }) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {prefix && (
        <span className="choicesPrefix" aria-hidden="true">
          {prefix}
        </span>
      )}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="choice"
          aria-label={option.name}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.shortLabel ? (
            <>
              <span className="fullLabel">{option.label}</span>
              <span className="shortLabel">{option.shortLabel}</span>
            </>
          ) : (
            option.label
          )}
        </button>
      ))}
    </div>
  );
}
