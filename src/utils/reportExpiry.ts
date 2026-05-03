export const HAZARD_EXPIRY_HOURS: Record<string, number> = {
  shark: 4,
  rip_current: 2,
  jellyfish: 3,
  water_quality: 24,
  beach_closed: 168,
  beach_patrol: 8,
  choppy: 1,
  deer_ticks: 48,
  snake: 6,
  wet_trail: 4,
  icy_path: 6,
  lightning: 1,
  fire_risk: 24,
  high_wind: 2,
  crowded: 2,
  parking_full: 4,
  general: 4,
};

export function getExpiryMs(hazardKey: string): number {
  return (HAZARD_EXPIRY_HOURS[hazardKey] ?? 4) * 60 * 60 * 1000;
}

export function isReportExpired(report: { expiresAt: number }): boolean {
  return Date.now() > report.expiresAt;
}

export function getTimeUntilExpiry(report: { expiresAt: number }): {
  totalMs: number;
  hours: number;
  minutes: number;
  isExpiringSoon: boolean;
  isExpired: boolean;
} {
  const totalMs = report.expiresAt - Date.now();
  if (totalMs <= 0) {
    return { totalMs: 0, hours: 0, minutes: 0, isExpiringSoon: false, isExpired: true };
  }
  const totalMinutes = Math.floor(totalMs / 60000);
  return {
    totalMs,
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
    isExpiringSoon: totalMs < 30 * 60 * 1000,
    isExpired: false,
  };
}

export function formatTimeUntilExpiry(report: { expiresAt: number }): string | null {
  const { isExpired, hours, minutes, isExpiringSoon } = getTimeUntilExpiry(report);
  if (isExpired) return null;
  if (hours > 0) return `Expires in ${hours}h`;
  if (minutes === 0) return isExpiringSoon ? 'Expires soon' : null;
  return `Expires in ${minutes}m`;
}
