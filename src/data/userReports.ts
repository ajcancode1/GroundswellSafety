import { getExpiryMs } from '../utils/reportExpiry';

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

const NOW = Date.now();

function makeReport(
  base: Omit<UserReport, 'createdAt' | 'expiresAt'> & { minsAgo: number },
): UserReport {
  const { minsAgo, ...rest } = base;
  const createdAt = NOW - minsAgo * 60 * 1000;
  return { ...rest, createdAt, expiresAt: createdAt + getExpiryMs(rest.hazardKey) };
}

export const SURF_REPORTS: UserReport[] = [
  makeReport({
    id: 'sr1', spotId: 'gilgo', type: 'surf',
    emoji: '🦈', label: 'Shark Sighting', hazardKey: 'shark',
    coordinate: { latitude: 40.6188, longitude: -73.5882 },
    timestamp: '15 min ago', source: 'community', minsAgo: 15,
  }),
  makeReport({
    id: 'sr2', spotId: 'gilgo', type: 'surf',
    emoji: '🌀', label: 'Rip Current', hazardKey: 'rip_current',
    coordinate: { latitude: 40.6182, longitude: -73.5916 },
    timestamp: '32 min ago', source: 'official', minsAgo: 32,
  }),
  makeReport({
    id: 'sr3', spotId: 'long_beach', type: 'surf',
    emoji: '🪼', label: 'Jellyfish', hazardKey: 'jellyfish',
    coordinate: { latitude: 40.5710, longitude: -73.6562 },
    timestamp: '20 min ago', source: 'community', minsAgo: 20,
  }),
  makeReport({
    id: 'sr4', spotId: 'ditch_plains', type: 'surf',
    emoji: '🌀', label: 'Rip Current', hazardKey: 'rip_current',
    coordinate: { latitude: 41.0412, longitude: -71.9564 },
    timestamp: '10 min ago', source: 'official', minsAgo: 10,
  }),
  makeReport({
    id: 'sr5', spotId: 'rockaway', type: 'surf',
    emoji: '🦈', label: 'Shark Sighting', hazardKey: 'shark',
    coordinate: { latitude: 40.5608, longitude: -73.8165 },
    timestamp: '45 min ago', source: 'community', minsAgo: 45,
  }),
  makeReport({
    id: 'sr6', spotId: 'robert_moses', type: 'surf',
    emoji: '🦠', label: 'Water Quality', hazardKey: 'water_quality',
    coordinate: { latitude: 40.6008, longitude: -73.2636 },
    timestamp: '1 hr ago', source: 'community', minsAgo: 60,
  }),
];

export const HIKE_REPORTS: UserReport[] = [
  makeReport({
    id: 'hr1', spotId: 'sunken_meadow', type: 'hike',
    emoji: '🦌', label: 'Deer Ticks', hazardKey: 'deer_ticks',
    coordinate: { latitude: 40.9155, longitude: -73.2494 },
    timestamp: '1 hr ago', source: 'community', minsAgo: 60,
  }),
  makeReport({
    id: 'hr2', spotId: 'caumsett', type: 'hike',
    emoji: '🌧️', label: 'Wet Trail', hazardKey: 'wet_trail',
    coordinate: { latitude: 40.9170, longitude: -73.4942 },
    timestamp: '2 hrs ago', source: 'community', minsAgo: 120,
  }),
  makeReport({
    id: 'hr3', spotId: 'hither_hills', type: 'hike',
    emoji: '🌬️', label: 'High Wind', hazardKey: 'high_wind',
    coordinate: { latitude: 41.0040, longitude: -71.9562 },
    timestamp: '25 min ago', source: 'community', minsAgo: 25,
  }),
  makeReport({
    id: 'hr4', spotId: 'mashomack', type: 'hike',
    emoji: '🐍', label: 'Snake Sighting', hazardKey: 'snake',
    coordinate: { latitude: 41.0695, longitude: -72.3218 },
    timestamp: '3 hrs ago', source: 'community', minsAgo: 180,
  }),
  makeReport({
    id: 'hr5', spotId: 'orient_beach', type: 'hike',
    emoji: '🌬️', label: 'High Wind', hazardKey: 'high_wind',
    coordinate: { latitude: 41.1380, longitude: -72.2280 },
    timestamp: '50 min ago', source: 'community', minsAgo: 50,
  }),
  makeReport({
    id: 'hr6', spotId: 'david_sarnoff', type: 'hike',
    emoji: '🔥', label: 'Fire Risk', hazardKey: 'fire_risk',
    coordinate: { latitude: 40.9270, longitude: -72.6635 },
    timestamp: '4 hrs ago', source: 'community', minsAgo: 240,
  }),
];
