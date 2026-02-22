export type IssueCategory = 'road' | 'waste' | 'water' | 'electricity' | 'drainage' | 'public_safety' | 'other';
export type IssueStatus = 'pending' | 'verified' | 'in_progress' | 'resolved' | 'rejected';

export interface CategoryInfo {
  key: IssueCategory;
  label: string;
  icon: string;
  description: string;
}

export const CATEGORIES: CategoryInfo[] = [
  { key: 'road', label: 'Roads', icon: 'road-variant', description: 'Potholes, broken roads, speed bumps' },
  { key: 'waste', label: 'Waste', icon: 'trash-can', description: 'Garbage, littering, waste disposal' },
  { key: 'water', label: 'Water', icon: 'water', description: 'Water supply, leakage, contamination' },
  { key: 'electricity', label: 'Electricity', icon: 'flash', description: 'Power cuts, broken streetlights' },
  { key: 'drainage', label: 'Drainage', icon: 'waves', description: 'Blocked drains, flooding, sewage' },
  { key: 'public_safety', label: 'Safety', icon: 'shield-alert', description: 'Unsafe areas, broken railings' },
  { key: 'other', label: 'Other', icon: 'help-circle', description: 'Other civic issues' },
];

export const STATUS_LABELS: Record<IssueStatus, string> = {
  pending: 'Pending',
  verified: 'Verified',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

export const STATUS_ORDER: IssueStatus[] = ['pending', 'verified', 'in_progress', 'resolved', 'rejected'];

export function getCategoryInfo(key: IssueCategory): CategoryInfo {
  return CATEGORIES.find(c => c.key === key) || CATEGORIES[CATEGORIES.length - 1];
}
