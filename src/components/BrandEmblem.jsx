import React from 'react';

export function BrandEmblem({ className = 'h-10 w-10' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl bg-accent-solid text-text-on-accent shadow-sm ring-1 ring-accent-border/40 ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-6 w-6"
      >
        {/* Outer shield frame */}
        <path
          d="M16 3.5L26 7.5V15.2C26 21.3 21.7 26.6 16 28.5C10.3 26.6 6 21.3 6 15.2V7.5L16 3.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Converging highway lane geometry */}
        <path
          d="M11.2 22.5L14.5 13H17.5L20.8 22.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* 100m radar signal arc */}
        <path
          d="M12.5 10.2C14.6 8.9 17.4 8.9 19.5 10.2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="16" cy="18.2" r="1.4" fill="currentColor" />
      </svg>
    </div>
  );
}

export function BrandWordmark({ compact = false }) {
  return (
    <span
      className={`inline-flex items-baseline font-extrabold tracking-tight text-text-primary ${
        compact ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'
      }`}
    >
      <span>RoadKavach</span>
      <span className="text-accent-text">India</span>
    </span>
  );
}
