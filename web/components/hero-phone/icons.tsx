/* Small inline icons used inside the phone. All decorative. */

interface IconProps {
  className?: string;
  "data-hp"?: string;
}

export function ImageIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3.5" />
      <path d="M3.5 16.5l5-5 4 4 2.5-2.5 5.5 5.5" />
      <circle cx="15.5" cy="9" r="1.6" />
    </svg>
  );
}

export function CheckIcon({ className, strokeWidth = 2.4 }: IconProps & { strokeWidth?: number }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.6 8.4l2.9 2.9 5.9-6.4" />
    </svg>
  );
}

export function PencilIcon({ className, ...rest }: IconProps) {
  return (
    <svg className={className} data-hp={rest["data-hp"]} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.6 2.9l2.5 2.5-7.6 7.6-3.2.7.7-3.2z" />
      <path d="M9.2 4.3l2.5 2.5" />
    </svg>
  );
}

export function FilledIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="7" cy="7" r="6.5" fill="#1c9e57" />
      <path d="M4 7.2l2 2 4-4.3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StopwatchIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="9.2" r="5.3" />
      <path d="M6.3 1.8h3.4M8 1.8v2.1M8 9.2V6.6M12.4 4.4l.9-.9" />
    </svg>
  );
}
