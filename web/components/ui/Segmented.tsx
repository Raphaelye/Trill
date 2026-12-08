import s from "./Segmented.module.css";

/**
 * Two or three choices in one pill (MT4 / MT5, Percent / Amount): radio buttons underneath, so
 * arrow keys move between them and the group has a name for screen readers.
 */
export function Segmented<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  disabled = false,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className={s.group} disabled={disabled}>
      <legend className={s.legend}>{legend}</legend>
      <div className={s.segment}>
        {options.map((option) => (
          <label key={option.value} className={s.option}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
