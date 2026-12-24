import React, { useEffect, useState } from 'react';

interface Props
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'step'> {
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (value: number) => void;
}

/** Reads what was typed, in Latin or Arabic digits. Empty or unreadable text gives NaN. */
export function parseNumber(text: string): number {
  const latin = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[٫,]/g, '.');
  return latin === '' ? NaN : Number(latin);
}

/**
 * A number input that can be cleared and retyped. The value is limited and saved on Enter or when leaving the field.
 * It is a text input because type="number" shows its digits in the language of Windows, not of the app.
 */
export const NumberField: React.FC<Props> = ({ value, min, max, step = 1, onCommit, ...rest }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = (change = 0) => {
    const parsed = parseNumber(text) + change;
    const next = Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : value;
    setText(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          commit(e.key === 'ArrowUp' ? step : -step);
        }
      }}
    />
  );
};
