import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface QuestaSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface Props {
  value: string;
  options: QuestaSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  icon?: React.ReactNode;
}

export const QuestaSelect: React.FC<Props> = ({
  value,
  options,
  onChange,
  placeholder = document.documentElement.lang === 'en' ? 'Choose...' : 'اختر...',
  ariaLabel,
  className = '',
  size = 'sm',
  disabled = false,
  icon,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    flipUp: boolean;
  }>({ top: 0, left: 0, width: 180, maxHeight: 260, flipUp: false });

  const selected = options.find((o) => o.value === value);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const flipUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, flipUp ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 170);
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8)
    );
    setPos({
      top: flipUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      maxHeight,
      flipUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, value, options]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const moveFocus = (delta: number) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let step = 0; step < options.length; step++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.code === 'Escape' || e.code === 'Tab') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      moveFocus(1);
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      moveFocus(-1);
    } else if (e.code === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.code === 'End') {
      e.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt && !opt.disabled) {
        onChange(opt.value);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const isRtl =
    typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`q-select-trigger pressable inline-flex items-center justify-between gap-2 rounded-xl border text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-45 ${
          size === 'md' ? 'px-3.5 py-2.5' : 'px-2.5 py-1.5'
        } ${className}`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {icon && <span className="shrink-0 opacity-80">{icon}</span>}
          <span className="truncate">{selected?.label ?? placeholder}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={listRef}
            role="listbox"
            dir={isRtl ? 'rtl' : 'ltr'}
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              transform: pos.flipUp ? 'translateY(-100%)' : undefined,
              zIndex: 120,
            }}
            className="q-select-menu overflow-y-auto rounded-2xl p-1.5 shadow-2xl"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs transition-colors ${
                    opt.disabled
                      ? 'cursor-not-allowed opacity-40'
                      : isSelected
                        ? 'q-select-option-selected font-bold'
                        : isActive
                          ? 'q-select-option-active'
                          : 'q-select-option'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{opt.label}</p>
                    {opt.description && (
                      <p className="truncate text-[10px] opacity-65" dir="auto">{opt.description}</p>
                    )}
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};
