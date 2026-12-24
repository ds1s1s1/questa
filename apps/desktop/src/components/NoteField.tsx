import React, { useEffect, useRef, useState } from 'react';

interface Props {
  value: string;
  onCommit: (text: string) => void;
  /** Rows of a multi-line field; leave out for a single line. */
  rows?: number;
  inputRef?: React.Ref<HTMLInputElement>;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Text that is saved shortly after typing stops, on leaving the field and on closing the view,
 * instead of writing the whole library on every key. Give it `key={game.id}`.
 */
export const NoteField: React.FC<Props> = ({
  value,
  onCommit,
  rows,
  inputRef,
  placeholder,
  ariaLabel,
  className,
}) => {
  const [text, setText] = useState(value);
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latestCommit = useRef(onCommit);
  latestCommit.current = onCommit;

  const save = () => {
    clearTimeout(timer.current);
    if (unsaved.current === null) return;
    const next = unsaved.current;
    unsaved.current = null;
    latestCommit.current(next);
  };
  useEffect(() => save, []);
  useEffect(() => {
    if (unsaved.current === null) setText(value);
  }, [value]);

  const shared = {
    value: text,
    placeholder,
    className,
    'aria-label': ariaLabel,
    onBlur: save,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setText(e.target.value);
      unsaved.current = e.target.value;
      clearTimeout(timer.current);
      timer.current = setTimeout(save, 600);
    },
  };
  return rows ? (
    <textarea rows={rows} {...shared} />
  ) : (
    <input ref={inputRef} type="text" {...shared} />
  );
};
