import React, { useRef } from 'react';

interface Props {
  children: React.ReactNode;
  className?: string;
}

export const SpotlightCard: React.FC<Props> = ({ children, className = '' }) => {
  const rafRef = useRef<number | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${clientX - rect.left}px`);
      el.style.setProperty('--my', `${clientY - rect.top}px`);
    });
  };

  return (
    <div onPointerMove={handlePointerMove} className={`q-spotlight-card ${className}`}>
      <div className="relative z-10">{children}</div>
    </div>
  );
};
