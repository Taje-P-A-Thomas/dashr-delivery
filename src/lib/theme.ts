export const colors = {
  bg: '#0B0B14',
  surface: '#151524',
  surface2: '#1E1E33',
  border: '#2A2A44',
  text: '#F4F4FB',
  textDim: '#A3A3C2',
  textMuted: '#8686A6',
  accent: '#7C5CFF',
  accent2: '#22D3EE',
  mine: '#6D4BFF',
  success: '#34D399',
  danger: '#F87171',
  warning: '#FBBF24',
};

/**
 * Colour roles (colour psychology inside the Parcelwise palette). Every pair meets WCAG AA (4.5:1 or more):
 * - primary: the one call-to-action colour, the brand cyan with deep teal text (8.8:1)
 * - success: green for confirmed and delivered (8.2:1)
 * - pending: amber for waiting and needs-attention (10:1)
 * - danger: red only for errors and destructive actions (6.7:1)
 * - neutral: calm slate for secondary actions
 */
export const tone = {
  primary: { bg: '#22D3EE', text: '#04262E' },
  success: { bg: '#34D399', text: '#06281D' },
  pending: { bg: '#FBBF24', text: '#2A1A00' },
  danger: { bg: '#F87171', text: '#2A0707' },
  neutral: { bg: '#1E1E33', text: '#F4F4FB' },
} as const;
export type Tone = keyof typeof tone;

export const gradients: [string, string][] = [
  ['#7C5CFF', '#22D3EE'],
  ['#F472B6', '#FB923C'],
  ['#34D399', '#06B6D4'],
  ['#FBBF24', '#F97316'],
  ['#60A5FA', '#A78BFA'],
  ['#F87171', '#C084FC'],
];

export const radius = { sm: 10, md: 16, lg: 22, xl: 28 };
