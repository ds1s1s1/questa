import React, { useEffect, useState } from 'react';

interface Props
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}

/** A number input that can be cleared and retyped. The value is limited and saved on Enter or when leaving the field. */
export const NumberField: React.FC<Props> = ({ value, min, max, onCommit, ...rest }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const parsed = Number(text);
    const next =
      text.trim() === '' || !Number.isFinite(parsed) ? value : Math.min(max, Math.max(min, parsed));
    setText(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
};
