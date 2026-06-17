import React from 'react';

// ── Design tokens ─────────────────────────────────────────────────────────────
export const LIGHT = {
  brand:      '#d97757',
  brandDark:  '#c26243',
  brandLight: '#fff1ec',
  bg:         '#fafaf8',
  sidebarBg:  '#f3f2ee',
  border:     '#e5e3dc',
  text:       '#1a1917',
  textSub:    '#69655e',
  textMuted:  '#9b9890',
  hoverBg:    '#eceae3',
  white:      '#ffffff',
  userBg:     '#e9e8e1',
  inputBg:    '#ffffff',
  hitlBg:     '#fff1ec',
  hitlBdr:    '#fcd0bf',
  shadow:     'rgba(0,0,0,0.07)',
  shadowMd:   'rgba(0,0,0,0.12)',
} as const;

export const DARK = {
  brand:      '#d97757',
  brandDark:  '#e88866',
  brandLight: '#2a1510',
  bg:         '#141412',
  sidebarBg:  '#1b1918',
  border:     '#2d2b27',
  text:       '#f0ede6',
  textSub:    '#a09d96',
  textMuted:  '#666360',
  hoverBg:    '#232118',
  white:      '#201e1b',
  userBg:     '#272420',
  inputBg:    '#1b1918',
  hitlBg:     '#2a1510',
  hitlBdr:    '#5a2518',
  shadow:     'rgba(0,0,0,0.3)',
  shadowMd:   'rgba(0,0,0,0.5)',
} as const;

export type C = typeof LIGHT;

// Theme context (consumed by markdown sub-components)
export const ThemeContext = React.createContext<C>(LIGHT);
