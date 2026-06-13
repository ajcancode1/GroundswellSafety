export type ReportSource = 'official' | 'community' | 'confirmed';

export interface UserReport {
  id: string;
  spotId: string;
  type: 'surf' | 'hike';
  emoji: string;
  label: string;
  hazardKey: string;
  coordinate: { latitude: number; longitude: number };
  timestamp: string;
  createdAt: number;
  expiresAt: number;
  source: ReportSource;
  note?: string;
  confirmationCount?: number;
  sessionId?: string;
  userId?: string;
}

export const SURF_REPORTS: UserReport[] = [];

export const HIKE_REPORTS: UserReport[] = [];
