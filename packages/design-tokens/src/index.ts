/** Typed copies for code that cannot read CSS (email, charts, images). */
export const colors = {
  primary: '#2563EB',
  'primary-pressed': '#1D4ED8',
  'primary-light': '#EFF6FF',
  'primary-disabled': '#BFDBFE',
  ink: '#0F172A',
  body: '#1E293B',
  muted: '#64748B',
  'muted-soft': '#94A3B8',
  hairline: '#E2E8F0',
  'hairline-soft': '#F1F5F9',
  canvas: '#FFFFFF',
  surface: '#F8FAFC',
  'surface-sunken': '#F1F5F9',
  'surface-dark': '#0F172A',
  success: '#22C55E',
  'success-deep': '#15803D',
  'success-pale': '#DCFCE7',
  warning: '#F59E0B',
  'warning-deep': '#B45309',
  'warning-pale': '#FEF3C7',
  destructive: '#EF4444',
  'destructive-pressed': '#DC2626',
  'destructive-pale': '#FEE2E2',
  'focus-ring': '#93C5FD',
} as const;

/** The motion tokens of tokens.css, in seconds and curves, for code that animates. */
export const motion = {
  instant: 0.1,
  fast: 0.15,
  normal: 0.2,
  moderate: 0.28,
  slow: 0.36,
  stagger: 0.04,
} as const;
export const easeAk: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
