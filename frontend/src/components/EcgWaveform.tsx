import React from 'react';

interface EcgWaveformProps {
  color?: string;
  className?: string;
}

export const EcgWaveform: React.FC<EcgWaveformProps> = ({
  color = '#10b981',
  className = 'h-6 w-28',
}) => {
  return (
    <svg
      viewBox="0 0 120 32"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 0 18 L 22 18 L 27 14 L 32 18 L 40 18 L 44 22 L 49 4 L 54 28 L 59 15 L 64 18 L 76 18 L 81 13 L 86 18 L 120 18"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.22"
      />
      <path
        d="M 0 18 L 22 18 L 27 14 L 32 18 L 40 18 L 44 22 L 49 4 L 54 28 L 59 15 L 64 18 L 76 18 L 81 13 L 86 18 L 120 18"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="ecg-trace-path"
      />
    </svg>
  );
};
