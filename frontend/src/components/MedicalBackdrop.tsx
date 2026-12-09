import React from 'react';

export const MedicalBackdrop: React.FC = () => {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <div className="bg-clinical-dots absolute inset-0" />

      <div className="animate-float-slow absolute -left-24 top-12 h-[420px] w-[420px] rounded-full bg-sky-500/10 blur-[110px]" />
      <div className="animate-float-slow-reverse absolute -right-24 top-1/4 h-[440px] w-[440px] rounded-full bg-emerald-500/10 blur-[110px]" />
      <div className="animate-float-slow absolute bottom-[-60px] left-1/3 h-[380px] w-[380px] rounded-full bg-rose-500/10 blur-[110px]" />

      {/* Upper Sweeping ECG Heartbeat Waveform */}
      <svg
        viewBox="0 0 1440 160"
        className="absolute left-0 top-14 w-full opacity-[0.28]"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 90 L160 90 L180 74 L195 90 L220 90 L232 110 L248 22 L264 138 L278 76 L294 90 L460 90 L480 74 L496 90 L520 90 L534 112 L550 20 L566 140 L582 74 L598 90 L780 90 L800 74 L816 90 L842 90 L854 110 L870 22 L886 138 L900 76 L916 90 L1100 90 L1120 74 L1136 90 L1160 90 L1174 112 L1190 22 L1206 138 L1222 74 L1238 90 L1440 90"
          stroke="#38BDF8"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="bg-ecg-sweep"
        />
      </svg>

      {/* Lower Sweeping Cardiac Pulse Waveform */}
      <svg
        viewBox="0 0 1440 140"
        className="absolute bottom-6 left-0 w-full opacity-[0.25]"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 80 L210 80 L226 66 L240 80 L265 80 L276 98 L290 24 L304 122 L316 68 L330 80 L610 80 L626 66 L640 80 L665 80 L676 98 L690 24 L704 122 L716 68 L730 80 L1020 80 L1036 66 L1050 80 L1075 80 L1086 98 L1100 24 L1114 122 L1126 68 L1140 80 L1440 80"
          stroke="#FB7185"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="bg-ecg-sweep-reverse"
        />
      </svg>
    </div>
  );
};
