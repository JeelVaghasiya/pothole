import React, { useRef, useState } from 'react';

/**
 * Antigravity spatial 3D tilt card with hardware-accelerated rotateX/rotateY
 * and automatic opt-out under prefers-reduced-motion or coarse touch pointers.
 */
export default function TiltCard({ children, className = '', maxTilt = 6 }) {
  const cardRef = useRef(null);
  const [transform, setTransform] = useState('');

  const handleMouseMove = (e) => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;

    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotY = ((px - 0.5) * 2 * maxTilt).toFixed(2);
    const rotX = (-(py - 0.5) * 2 * maxTilt).toFixed(2);
    setTransform(`perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateZ(6px)`);
  };

  const handleMouseLeave = () => {
    setTransform('');
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={transform ? { transform, willChange: 'transform' } : undefined}
      className={`antigravity-card ${className}`}
    >
      {children}
    </div>
  );
}
