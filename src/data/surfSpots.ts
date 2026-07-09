import type { ReportSource } from './userReports';

export type SurfRating = 'PUMPING' | 'FAIR' | 'POOR' | 'CLOSED';
export type SurfHazard =
  | 'rip_current'
  | 'shark'
  | 'jellyfish'
  | 'water_quality'
  | 'beach_closed'
  | 'beach_patrol'
  | 'choppy';

export interface SurfSpot {
  id: string;
  name: string;
  location: string;
  coordinate: { latitude: number; longitude: number };
  waveHeight: string;
  windSpeed: string;
  windDirection: string;
  waterTemp: string;
  tide: string;
  tideDirection: 'rising' | 'falling' | 'high' | 'low';
  crowdLevel: 'light' | 'moderate' | 'packed';
  rating: SurfRating;
  hazards: SurfHazard[];
  hypeCount: number;
  lastUpdated: string;
  swellDirection: string;
  swellPeriod?: string;
  ripCurrentRisk: 'low' | 'medium' | 'high';
}

export const HAZARD_META: Record<SurfHazard, { emoji: string; label: string; source: ReportSource }> = {
  rip_current: { emoji: '🌀', label: 'Rip Current', source: 'official' },
  shark: { emoji: '🦈', label: 'Shark Sighting', source: 'community' },
  jellyfish: { emoji: '🪼', label: 'Jellyfish', source: 'community' },
  water_quality: { emoji: '🦠', label: 'Water Quality', source: 'community' },
  beach_closed: { emoji: '🚫', label: 'Beach Closed', source: 'official' },
  beach_patrol: { emoji: '⚠️', label: 'Beach Patrol', source: 'official' },
  choppy: { emoji: '🌬️', label: 'Choppy', source: 'community' },
};

export const SURF_SPOTS: SurfSpot[] = [
  {
    id: 'gilgo',
    name: 'Gilgo Beach',
    location: 'Babylon, NY',
    coordinate: { latitude: 40.6143, longitude: -73.4060 },
    waveHeight: '3–5 ft',
    windSpeed: '12 mph',
    windDirection: 'SW',
    waterTemp: '62°F',
    tide: 'Mid — Rising',
    tideDirection: 'rising',
    crowdLevel: 'moderate',
    rating: 'PUMPING',
    hazards: [],
    hypeCount: 0,
    lastUpdated: '8 min ago',
    swellDirection: 'S',
    ripCurrentRisk: 'high',
  },
  {
    id: 'long_beach',
    name: 'Long Beach',
    location: 'City of Long Beach, NY',
    coordinate: { latitude: 40.5834, longitude: -73.6660 },
    waveHeight: '2–3 ft',
    windSpeed: '8 mph',
    windDirection: 'SE',
    waterTemp: '61°F',
    tide: 'High — Falling',
    tideDirection: 'falling',
    crowdLevel: 'packed',
    rating: 'FAIR',
    hazards: [],
    hypeCount: 0,
    lastUpdated: '14 min ago',
    swellDirection: 'SSW',
    ripCurrentRisk: 'medium',
  },
  {
    id: 'jones_beach',
    name: 'Jones Beach',
    location: 'Wantagh, NY',
    coordinate: { latitude: 40.5963, longitude: -73.5154 },
    waveHeight: '2–3 ft',
    windSpeed: '8 mph',
    windDirection: 'SE',
    waterTemp: '61°F',
    tide: 'High — Falling',
    tideDirection: 'falling',
    crowdLevel: 'packed',
    rating: 'FAIR',
    hazards: [],
    hypeCount: 0,
    lastUpdated: 'Checking...',
    swellDirection: 'SSW',
    ripCurrentRisk: 'medium',
  },
  {
    id: 'tobay',
    name: 'TOBAY Beach',
    location: 'Massapequa, NY',
    coordinate: { latitude: 40.6087, longitude: -73.4316 },
    waveHeight: '2–3 ft',
    windSpeed: '8 mph',
    windDirection: 'SE',
    waterTemp: '61°F',
    tide: 'High — Falling',
    tideDirection: 'falling',
    crowdLevel: 'moderate',
    rating: 'FAIR',
    hazards: [],
    hypeCount: 0,
    lastUpdated: 'Checking...',
    swellDirection: 'SSW',
    ripCurrentRisk: 'medium',
  },
  {
    id: 'robert_moses',
    name: 'Robert Moses State Park',
    location: 'Islip, NY',
    coordinate: { latitude: 40.6252, longitude: -73.2666 },
    waveHeight: '1–2 ft',
    windSpeed: '18 mph',
    windDirection: 'NE',
    waterTemp: '60°F',
    tide: 'Low — Rising',
    tideDirection: 'rising',
    crowdLevel: 'light',
    rating: 'POOR',
    hazards: [],
    hypeCount: 0,
    lastUpdated: '22 min ago',
    swellDirection: 'SW',
    ripCurrentRisk: 'low',
  },
  {
    id: 'ditch_plains',
    name: 'Ditch Plains',
    location: 'East Hampton, NY',
    coordinate: { latitude: 41.0407, longitude: -71.9178 },
    waveHeight: '4–6 ft',
    windSpeed: '6 mph',
    windDirection: 'W',
    waterTemp: '58°F',
    tide: 'Mid — Falling',
    tideDirection: 'falling',
    crowdLevel: 'moderate',
    rating: 'PUMPING',
    hazards: [],
    hypeCount: 0,
    lastUpdated: '5 min ago',
    swellDirection: 'SE',
    ripCurrentRisk: 'high',
  },
  {
    id: 'rockaway',
    name: 'Rockaway Beach',
    location: 'Queens, NY',
    coordinate: { latitude: 40.5843, longitude: -73.8197 },
    waveHeight: '0–1 ft',
    windSpeed: '22 mph',
    windDirection: 'N',
    waterTemp: '60°F',
    tide: 'High',
    tideDirection: 'high',
    crowdLevel: 'light',
    rating: 'CLOSED',
    hazards: [],
    hypeCount: 0,
    lastUpdated: '1 hr ago',
    swellDirection: 'S',
    ripCurrentRisk: 'medium',
  },
];
