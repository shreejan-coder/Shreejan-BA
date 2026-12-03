import type { PaceSignType } from '../game/types';

interface PaceSignIconProps {
  sign: PaceSignType;
  size?: number;
}

export function PaceSignIcon({ sign, size = 56 }: PaceSignIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0 drop-shadow-md"
    >
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="7"
        fill="#facc15"
        stroke="#18181b"
        strokeWidth="3.5"
      />
      {sign === 'hairpin_left' && (
        <path
          d="M42 48 V26 C42 15 24 15 24 26 V37 M16 31 L24 41 L32 31"
          fill="none"
          stroke="#18181b"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {sign === 'hairpin_right' && (
        <path
          d="M22 48 V26 C22 15 40 15 40 26 V37 M32 31 L40 41 L48 31"
          fill="none"
          stroke="#18181b"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {(sign === 'tightens_left' || sign === 'sweeper_left') && (
        <path
          d="M39 48 V34 C39 24 31 21 21 21 M27 14 L18 21 L27 28"
          fill="none"
          stroke="#18181b"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {(sign === 'tightens_right' || sign === 'sweeper_right') && (
        <path
          d="M25 48 V34 C25 24 33 21 43 21 M37 14 L46 21 L37 28"
          fill="none"
          stroke="#18181b"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {sign === 'crest' && (
        <path
          d="M12 42 Q32 16 52 42"
          fill="none"
          stroke="#18181b"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
      )}
      {sign === 'bridge' && (
        <g stroke="#18181b" strokeWidth="4.2" fill="none" strokeLinecap="round">
          <path d="M12 44 H52" />
          <path d="M16 44 L24 24 H40 L48 44" />
          <path d="M24 24 L32 44 L40 24" />
        </g>
      )}
    </svg>
  );
}
