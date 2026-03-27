const colors = {
  primary: '#1e3a5f',
  primaryLight: '#2d5a87',
  primaryDark: '#152d4a',
  accent: '#10b981',
  accentLight: '#34d399',
  accentDark: '#059669',
  /** Slightly cooler base — reduces visual noise behind cards */
  background: '#eef2f7',
  surface: '#ffffff',
  surfaceSecondary: '#e8eef4',
  /** Subtle wash for chips / inputs */
  surfaceMuted: '#f8fafc',
  text: '#0f172a',
  textSecondary: '#64748b',
  textTertiary: '#94a3b8',
  error: '#ef4444',
  warning: '#f59e0b',
  success: '#10b981',
  border: '#e2e8f0',
  borderLight: '#f1f5f9',

  status: {
    pending: { bg: '#fef3c7', text: '#92400e', icon: '#f59e0b' },
    verified: { bg: '#dbeafe', text: '#1e40af', icon: '#3b82f6' },
    in_progress: { bg: '#ede9fe', text: '#5b21b6', icon: '#8b5cf6' },
    resolved: { bg: '#d1fae5', text: '#065f46', icon: '#10b981' },
    rejected: { bg: '#fee2e2', text: '#991b1b', icon: '#ef4444' },
  },

  category: {
    road: '#f97316',
    waste: '#84cc16',
    water: '#06b6d4',
    electricity: '#eab308',
    drainage: '#6366f1',
    public_safety: '#ef4444',
    other: '#8b5cf6',
  },

  light: {
    text: '#0f172a',
    background: '#eef2f7',
    tint: '#1e3a5f',
    tabIconDefault: '#94a3b8',
    tabIconSelected: '#1e3a5f',
  },

  /** Shared corner radii (px) for consistent silhouettes */
  radius: {
    sm: 10,
    md: 14,
    lg: 18,
    xl: 22,
    pill: 999,
  },
};

export default colors;

import { Platform } from 'react-native';

export const shadows = {
  sm: Platform.select({
    web: { boxShadow: '0 1px 3px rgba(0,0,0,0.07), 0 1px 2px rgba(0,0,0,0.04)' } as object,
    default: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 },
  })!,
  md: Platform.select({
    web: { boxShadow: '0 2px 8px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.05)' } as object,
    default: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 2 },
  })!,
  lg: Platform.select({
    web: { boxShadow: '0 4px 12px rgba(0,0,0,0.1), 0 2px 4px rgba(0,0,0,0.06)' } as object,
    default: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 4 },
  })!,
  accent: (hex: string) => Platform.select({
    web: { boxShadow: `0 4px 12px ${hex}40` } as object,
    default: { shadowColor: hex, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  })!,
};
