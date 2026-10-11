// Development-only test cases for the alert-validation logic in
// src/lib/liveData.ts (isDisplayableAlert, buildAlertCacheWrite,
// extractZoneCodes).
//
// This project has no test framework installed (no Jest/RTL in package.json)
// and none was added for this task. This file is never imported by the app
// — Metro only bundles files reachable from App.tsx, so this has zero effect
// on the shipped bundle. It exists purely as a deterministic, documented
// record of the cases these functions are expected to handle, with runner
// functions any dev tool can call. Verified manually during development the
// same way as textModeration.devtests.ts (see that file's header for the
// exact method) — all cases below passed at time of writing; re-run the same
// way after any change to liveData.ts's alert logic.
//
// Written for the fix where Groundswell displayed a "Tsunami Warning" for
// Long Island despite no active official warning. Root cause:
// fetchAndCacheAlerts accepted any NWS CAP record regardless of
// status/expiry/geographic relevance (including Test/Exercise products and
// already-expired alerts), and getCachedAlerts never re-validated cached
// entries at all — so a bad record, once cached, could keep displaying
// indefinitely even after it stopped being live.
//
// Extended for the follow-up fix that broadened zone coverage from
// marine-only (ANZ) to also include Long Island land/coastal zones (NYZ),
// so trails and beach towns get applicable land alerts (heat, flood, winter
// storm, etc.), not just marine hazards. All 8 added NYZ codes were verified
// against the live NWS API (api.weather.gov) — both individual zone lookups
// (api.weather.gov/zones/forecast/{id}) and the current OKX Zone Forecast
// Product text bulletin (api.weather.gov/products/types/ZFP/locations/OKX),
// which lists every zone's plain-English name banner directly from NWS:
//   NYZ176 Northern Queens   NYZ178 Southern Queens
//   NYZ177 Northern Nassau   NYZ179 Southern Nassau
//   NYZ078 Northwest Suffolk NYZ079 Northeast Suffolk
//   NYZ080 Southwest Suffolk NYZ081 Southeast Suffolk
// (Cross-checked against this codebase's pre-existing SURF_SPOT_TO_NWS_ZONE
// mapping in this same file, which turned out to already be using several of
// these same codes correctly: NYZ178→Rockaway/Queens, NYZ179→Long Beach/
// Jones Beach/TOBAY/Nassau, NYZ080→Gilgo/Robert Moses, NYZ081→Ditch Plains.)

import {
  isDisplayableAlert,
  buildAlertCacheWrite,
  dedupeAlertsById,
  extractZoneCodes,
  AlertValidationInput,
  LiveAlert,
  parseOkxSurfZoneForecast,
  isSurfZoneCacheFresh,
  parseBulletinIssuedAt,
} from './liveData';

const FUTURE_ISO = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
const PAST_ISO = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

// Deliberately outside Groundswell's configured zone list (see config.ts
// NOAA_ZONE_ALERTS) — used for the "unrelated area" cases.
const UNRELATED_PACIFIC_ZONE = 'PZZ130';
const UNRELATED_ALASKA_ZONE = 'AKZ001';
const UNRELATED_HAWAII_ZONE = 'HIZ001';
const UNRELATED_NEW_JERSEY_ZONE = 'NJZ015';
// A real, verified NWS zone — but upstate NY (Orange County), not Nassau/
// Suffolk/Queens/Long Island, so it must still be rejected.
const UNRELATED_UPSTATE_NY_ZONE = 'NYZ067';

interface AlertValidationDevCase {
  description: string;
  input: AlertValidationInput;
  expectedDisplayable: boolean;
}

// The 8 required cases from the task are listed first, in the order given;
// bonus cases (marked "(bonus)") cover additional edge cases the same fix
// touches.
export const ALERT_VALIDATION_DEV_CASES: AlertValidationDevCase[] = [
  {
    description: 'Actual, unexpired Long Island marine warning → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.actual-marine-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory in effect for Long Island Sound',
      zoneCodes: ['ANZ335'],
    },
    expectedDisplayable: true,
  },
  {
    description: 'Test tsunami warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.test-tsunami-1',
      status: 'Test',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'THIS IS A TEST MESSAGE. Tsunami Warning Test.',
      zoneCodes: ['ANZ335'],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Exercise tsunami warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.exercise-tsunami-1',
      status: 'Exercise',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Exercise Tsunami Warning — drill only',
      zoneCodes: ['ANZ338'],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Expired warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.expired-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: PAST_ISO,
      event: 'Coastal Flood Warning',
      headline: 'Coastal Flood Warning',
      zoneCodes: ['ANZ331'],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Cancel message → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.cancel-1',
      status: 'Actual',
      messageType: 'Cancel',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory has been cancelled',
      zoneCodes: ['ANZ340'],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Unrelated-area tsunami warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.pacific-tsunami-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Tsunami Warning for the Pacific coast',
      zoneCodes: [UNRELATED_PACIFIC_ZONE],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Actual, unexpired tsunami warning explicitly affecting New York/Long Island → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.ny-tsunami-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Tsunami Warning issued for coastal New York including Long Island',
      // Deliberately also includes an unrelated zone — confirms a genuine
      // multi-zone warning isn't rejected just because it covers areas
      // beyond Groundswell's own zone list too.
      zoneCodes: ['ANZ335', 'ANZ338', UNRELATED_PACIFIC_ZONE],
    },
    expectedDisplayable: true,
  },

  // ── Required cases for the land/coastal zone-coverage follow-up fix ──
  {
    description: 'Actual Nassau land warning → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.nassau-land-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Heat Advisory',
      headline: 'Heat Advisory in effect for Southern Nassau',
      zoneCodes: ['NYZ179'], // Southern Nassau
    },
    expectedDisplayable: true,
  },
  {
    description: 'Actual Suffolk land warning → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.suffolk-land-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Flood Warning',
      headline: 'Flood Warning in effect for Southwest Suffolk',
      zoneCodes: ['NYZ080'], // Southwest Suffolk
    },
    expectedDisplayable: true,
  },
  {
    description: 'Actual Queens/coastal warning → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.queens-coastal-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Coastal Flood Advisory',
      headline: 'Coastal Flood Advisory in effect for Southern Queens',
      zoneCodes: ['NYZ178'], // Southern Queens
    },
    expectedDisplayable: true,
  },
  {
    description: 'Actual Long Island marine warning → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.li-marine-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory in effect',
      zoneCodes: ['ANZ353'],
    },
    expectedDisplayable: true,
  },
  {
    description: 'Genuine actual tsunami warning affecting a verified Long Island land/coastal zone → accepted',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.ny-land-tsunami-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Tsunami Warning issued for coastal Nassau County including Long Beach',
      zoneCodes: ['NYZ179'], // Southern Nassau — a land/coastal zone, not marine
    },
    expectedDisplayable: true,
  },
  {
    description: 'Unrelated upstate NY zone (Orange County — not Nassau/Suffolk/Queens/LI) → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.upstate-ny-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Winter Storm Warning',
      headline: 'Winter Storm Warning for Orange County',
      zoneCodes: [UNRELATED_UPSTATE_NY_ZONE],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Unrelated New Jersey alert → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.nj-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Coastal Flood Advisory',
      headline: 'Coastal Flood Advisory for the Jersey Shore',
      zoneCodes: [UNRELATED_NEW_JERSEY_ZONE],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Unrelated Alaska tsunami warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.ak-tsunami-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Tsunami Warning for the Alaska coast',
      zoneCodes: [UNRELATED_ALASKA_ZONE],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Unrelated Hawaii tsunami warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.hi-tsunami-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Tsunami Warning for the Hawaiian Islands',
      zoneCodes: [UNRELATED_HAWAII_ZONE],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Expired land-zone warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.expired-land-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: PAST_ISO,
      event: 'Heat Advisory',
      headline: 'Heat Advisory for Northeast Suffolk',
      zoneCodes: ['NYZ079'],
    },
    expectedDisplayable: false,
  },
  {
    description: 'Cancelled land-zone warning → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.cancel-land-1',
      status: 'Actual',
      messageType: 'Cancel',
      expires: FUTURE_ISO,
      event: 'Flood Warning',
      headline: 'Flood Warning has been cancelled for Northwest Suffolk',
      zoneCodes: ['NYZ078'],
    },
    expectedDisplayable: false,
  },

  // Bonus coverage beyond the required cases.
  {
    description: '(bonus) Record with no stable official id → rejected',
    input: {
      id: null,
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory',
      zoneCodes: ['ANZ335'],
    },
    expectedDisplayable: false,
  },
  {
    description: '(bonus) System status → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.system-1',
      status: 'System',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'System message',
      zoneCodes: ['ANZ335'],
    },
    expectedDisplayable: false,
  },
  {
    description: '(bonus) Draft status → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.draft-1',
      status: 'Draft',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Tsunami Warning',
      headline: 'Draft message',
      zoneCodes: ['ANZ335'],
    },
    expectedDisplayable: false,
  },
  {
    description: '(bonus) Legitimate Update message (not a cancellation) → preserved',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.update-1',
      status: 'Actual',
      messageType: 'Update',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory updated — now in effect through Tuesday',
      zoneCodes: ['ANZ350'],
    },
    expectedDisplayable: true,
  },
  {
    description: '(bonus) Update message whose headline text announces a cancellation → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.text-cancel-1',
      status: 'Actual',
      messageType: 'Update',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory has been cancelled for Long Island Sound',
      zoneCodes: ['ANZ350'],
    },
    expectedDisplayable: false,
  },
  {
    description: '(bonus) Missing expires field alone is not a rejection reason',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.no-expiry-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: null,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory',
      zoneCodes: ['ANZ353'],
    },
    expectedDisplayable: true,
  },
  {
    description: '(bonus) No zone overlap at all (empty zoneCodes) → rejected',
    input: {
      id: 'urn:oid:2.49.0.1.840.0.no-zones-1',
      status: 'Actual',
      messageType: 'Alert',
      expires: FUTURE_ISO,
      event: 'Small Craft Advisory',
      headline: 'Small Craft Advisory',
      zoneCodes: [],
    },
    expectedDisplayable: false,
  },
];

export function runAlertValidationDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of ALERT_VALIDATION_DEV_CASES) {
    // Uses isDisplayableAlert's own defaults (RELEVANT_ALERT_ZONE_CODES,
    // Date.now()) — the exact same config the real fetch/cache-read paths use.
    const result = isDisplayableAlert(testCase.input);
    if (result === testCase.expectedDisplayable) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected displayable=${testCase.expectedDisplayable}, got displayable=${result}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}

// Case 8 from the task: "Successful empty response → clears cached alert."
// buildAlertCacheWrite is the pure function fetchAndCacheAlerts uses to
// decide what to persist — testing it directly exercises the real
// production decision without needing to mock AsyncStorage/fetch.
interface CacheWriteDevCase {
  description: string;
  input: LiveAlert[];
  expectedLength: number;
}

const SAMPLE_ALERT: LiveAlert = {
  id: 'urn:oid:2.49.0.1.840.0.sample-1',
  title: 'Small Craft Advisory',
  body: 'Small Craft Advisory in effect',
  category: 'surf',
  severity: 'moderate',
  time: '9:00 AM',
  source: 'NWS New York',
};

export const ALERT_CACHE_WRITE_DEV_CASES: CacheWriteDevCase[] = [
  { description: 'Successful empty response (zero valid alerts) clears the cache', input: [], expectedLength: 0 },
  { description: 'Successful non-empty response writes exactly its own alerts', input: [SAMPLE_ALERT], expectedLength: 1 },
];

export function runAlertCacheWriteDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of ALERT_CACHE_WRITE_DEV_CASES) {
    const result = buildAlertCacheWrite(testCase.input);
    if (result.length === testCase.expectedLength && result === testCase.input) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected length=${testCase.expectedLength}, got length=${result.length}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}

// "One alert affecting several included zones appears once" — Groundswell
// now queries both marine (ANZ) and land (NYZ) zones, so a single NWS alert
// spanning a beach's marine zone and its adjoining land zone must still
// display exactly once.
interface DedupeDevCase {
  description: string;
  input: LiveAlert[];
  expectedIds: string[];
}

const MULTI_ZONE_ALERT: LiveAlert = {
  id: 'urn:oid:2.49.0.1.840.0.multi-zone-1',
  title: 'Coastal Flood Warning',
  body: 'Coastal Flood Warning affecting Southern Nassau and adjoining marine waters',
  category: 'surf',
  severity: 'severe',
  time: '9:00 AM',
  source: 'NWS New York',
  zoneCodes: ['NYZ179', 'ANZ355'],
};

export const ALERT_DEDUPE_DEV_CASES: DedupeDevCase[] = [
  {
    description: 'One alert affecting several included zones (land + marine) appears once',
    // Simulates the alert being encountered twice (once per matching zone) —
    // dedupeAlertsById must still yield a single entry.
    input: [MULTI_ZONE_ALERT, { ...MULTI_ZONE_ALERT }],
    expectedIds: ['urn:oid:2.49.0.1.840.0.multi-zone-1'],
  },
  {
    description: 'Distinct alerts (different ids) are all kept',
    input: [MULTI_ZONE_ALERT, { ...SAMPLE_ALERT }],
    expectedIds: [MULTI_ZONE_ALERT.id, SAMPLE_ALERT.id],
  },
];

export function runAlertDedupeDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of ALERT_DEDUPE_DEV_CASES) {
    const resultIds = dedupeAlertsById(testCase.input).map(a => a.id);
    const ok = resultIds.length === testCase.expectedIds.length
      && resultIds.every((id, i) => id === testCase.expectedIds[i]);
    if (ok) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected [${testCase.expectedIds}], got [${resultIds}]`);
    }
  }
  return { passed, failed: failures.length, failures };
}

// Small bonus coverage for extractZoneCodes (URL/UGC parsing feeding the
// geographic check above).
interface ZoneExtractDevCase {
  description: string;
  affectedZones?: string[];
  geocodeUGC?: string[];
  expected: string[];
}

export const ZONE_EXTRACT_DEV_CASES: ZoneExtractDevCase[] = [
  {
    description: 'Extracts zone codes from affectedZones URLs',
    affectedZones: ['https://api.weather.gov/zones/forecast/ANZ335', 'https://api.weather.gov/zones/forecast/NYZ178'],
    expected: ['ANZ335', 'NYZ178'],
  },
  {
    description: 'Extracts zone codes from geocode.UGC directly',
    geocodeUGC: ['ANZ338'],
    expected: ['ANZ338'],
  },
  {
    description: 'Missing/malformed input yields no zone codes',
    affectedZones: undefined,
    geocodeUGC: undefined,
    expected: [],
  },
];

export function runZoneExtractDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of ZONE_EXTRACT_DEV_CASES) {
    const result = extractZoneCodes(testCase.affectedZones, testCase.geocodeUGC).sort();
    const expected = [...testCase.expected].sort();
    const ok = result.length === expected.length && result.every((v, i) => v === expected[i]);
    if (ok) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected [${expected}], got [${result}]`);
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Surf-zone forecast parsing (parseOkxSurfZoneForecast) ────────────────
//
// Fix for: afternoon NWS OKX surf-zone bulletins re-head the current period
// as ".REST OF TODAY..." instead of ".TODAY...". The parser previously only
// recognized ".TODAY...", so in the afternoon it silently dropped the zone's
// current-conditions block entirely — missing a current High rip-current
// risk and, since fetchAndCacheSurfZoneForecast then had nothing to write
// for that zone, letting whatever rip-risk value was already cached (e.g. a
// stale Medium from the morning) keep being presented as current.
//
// The two sample bulletins below are synthetic but follow the real OKX
// zone-forecast product's field layout (dot-leader labels, Tides block,
// Sunrise/Sunset terminating the tides block, "&&" terminating the zone).

const MORNING_BULLETIN = `NYZ178-281200-
Southern Queens-
315 AM EDT Tue Jul 28 2026

.TODAY...
Rip Current Risk............Moderate.
Surf Height..................1 to 2 ft.
Surf Temperature.............74 F.
Weather......................Sunny.
Winds........................SW 10 to 15 kt.
Tides........................High.....4:32 AM.
                              Low......10:48 AM.
Sunrise......................5:45 AM.
Sunset.......................8:15 PM.

.TONIGHT...
Rip Current Risk............Low.
Surf Height..................1 ft or less.
&&

NYZ179-281200-
Southern Nassau-
315 AM EDT Tue Jul 28 2026

.TODAY...
Rip Current Risk............Low.
Surf Height..................1 to 2 ft.
&&`;

// Same product re-issued in the afternoon: the current period is now headed
// ".REST OF TODAY..." and NYZ179's rip risk has jumped to High.
const AFTERNOON_BULLETIN = `NYZ178-281200-
Southern Queens-
115 PM EDT Tue Jul 28 2026

.REST OF TODAY...
Rip Current Risk............Moderate.
Surf Height..................1 to 2 ft.
Surf Temperature.............74 F.
Weather......................Sunny.
Winds........................SW 10 to 15 kt.
Tides........................High.....4:32 PM.
Sunrise......................5:45 AM.
Sunset.......................8:15 PM.

.TONIGHT...
Rip Current Risk............Low.
&&

NYZ179-281200-
Southern Nassau-
115 PM EDT Tue Jul 28 2026

.REST OF TODAY...
Rip Current Risk............High.
Surf Height..................3 to 4 ft.
Surf Temperature.............72 F.
Weather......................Partly Cloudy.
Winds........................SE 15 to 20 kt.
Tides........................High.....4:32 PM.
Sunrise......................5:45 AM.
Sunset.......................8:15 PM.

.TONIGHT...
Rip Current Risk............Moderate.
&&`;

// Both fixture bulletins are issued "...Tue Jul 28 2026" — a fixed `now` a
// few hours after issuance keeps these parsing-focused cases exercising
// TODAY/REST OF TODAY parsing only, independent of the freshness check added
// below (and independent of the real wall-clock date the suite happens to
// run on).
const FRESH_NOW = Date.UTC(2026, 6, 28, 20, 0); // 4 PM EDT Jul 28 2026

interface SurfZoneParseDevCase {
  description: string;
  text: string;
  zoneId: 'NYZ178' | 'NYZ179';
  now?: number;
  expectedRipRisk: 'low' | 'medium' | 'high' | undefined;
  expectedWaveHeight?: string;
}

export const SURF_ZONE_PARSE_DEV_CASES: SurfZoneParseDevCase[] = [
  {
    description: 'Morning bulletin: ".TODAY..." heading is parsed (Moderate → medium)',
    text: MORNING_BULLETIN,
    zoneId: 'NYZ178',
    now: FRESH_NOW,
    expectedRipRisk: 'medium',
    expectedWaveHeight: '1 to 2 ft',
  },
  {
    description: 'Afternoon bulletin: ".REST OF TODAY..." heading is parsed (required case: High → high)',
    text: AFTERNOON_BULLETIN,
    zoneId: 'NYZ179',
    now: FRESH_NOW,
    expectedRipRisk: 'high',
    expectedWaveHeight: '3 to 4 ft',
  },
  {
    description: 'Afternoon bulletin, other zone: ".REST OF TODAY..." still parses a Moderate risk correctly',
    text: AFTERNOON_BULLETIN,
    zoneId: 'NYZ178',
    now: FRESH_NOW,
    expectedRipRisk: 'medium',
  },
  {
    description: 'Parsing stops at the next period ("TONIGHT") — does not bleed Tonight\'s Low into Today\'s result',
    text: MORNING_BULLETIN,
    zoneId: 'NYZ178',
    now: FRESH_NOW,
    expectedRipRisk: 'medium', // not 'low' (Tonight's value)
  },
];

export function runSurfZoneParseDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of SURF_ZONE_PARSE_DEV_CASES) {
    const result = parseOkxSurfZoneForecast(testCase.text, testCase.now);
    const zone = result[testCase.zoneId];
    const ripOk = zone?.ripCurrentRisk === testCase.expectedRipRisk;
    const waveOk = testCase.expectedWaveHeight === undefined || zone?.waveHeight === testCase.expectedWaveHeight;
    if (ripOk && waveOk) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected ripCurrentRisk=${testCase.expectedRipRisk}` +
        (testCase.expectedWaveHeight !== undefined ? `, waveHeight=${testCase.expectedWaveHeight}` : '') +
        `, got ripCurrentRisk=${zone?.ripCurrentRisk}, waveHeight=${zone?.waveHeight}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Surf-zone bulletin-age parsing (parseBulletinIssuedAt) ───────────────
//
// Fix for: the NWS OKX surf-zone endpoint has been observed serving an old
// seasonal bulletin with HTTP 200 — no failed request to catch, so freshness
// has to be judged from the bulletin's own issuance line.

interface BulletinIssuedAtDevCase {
  description: string;
  block: string;
  expectedMs: number | null;
}

export const BULLETIN_ISSUED_AT_DEV_CASES: BulletinIssuedAtDevCase[] = [
  {
    description: 'Morning EDT issuance line ("315 AM EDT Tue Jul 28 2026") parses to the correct UTC instant',
    block: MORNING_BULLETIN,
    expectedMs: Date.UTC(2026, 6, 28, 7, 15), // 3:15 AM EDT = 07:15 UTC
  },
  {
    description: 'Afternoon EDT issuance line ("115 PM EDT Tue Jul 28 2026") parses to the correct UTC instant',
    block: AFTERNOON_BULLETIN,
    expectedMs: Date.UTC(2026, 6, 28, 17, 15), // 1:15 PM EDT = 17:15 UTC
  },
  {
    description: 'No recognizable issuance line → null (age unknown, never guessed)',
    block: 'NYZ999-\nSome Zone-\nNo issuance line here\n.TODAY...\nRip Current Risk............Low.\n&&',
    expectedMs: null,
  },
];

export function runBulletinIssuedAtDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of BULLETIN_ISSUED_AT_DEV_CASES) {
    const result = parseBulletinIssuedAt(testCase.block);
    if (result === testCase.expectedMs) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected ${testCase.expectedMs}, got ${result}`);
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Surf-zone bulletin staleness (parseOkxSurfZoneForecast + now) ────────
//
// Required behavior: once the bulletin's own issuance line is over 24h
// older than `now`, wave height and rip-current risk must not be shown from
// it (callers fall back to buoy 44025 for wave height, and "unavailable"
// for rip risk) — but other fields parsed from the same bulletin (water
// temp here) are untouched, and a fresh re-issue picks back up automatically
// since this is evaluated fresh on every call, not cached as a verdict.

const MORNING_ISSUED_AT = Date.UTC(2026, 6, 28, 7, 15); // matches MORNING_BULLETIN's "315 AM EDT Tue Jul 28 2026"

interface SurfZoneStalenessDevCase {
  description: string;
  now: number;
  expectWaveHeight: boolean;
  expectRipRisk: boolean;
  expectWaterTemp: boolean;
}

export const SURF_ZONE_STALENESS_DEV_CASES: SurfZoneStalenessDevCase[] = [
  {
    description: 'Just under 24h old → still shown as current',
    now: MORNING_ISSUED_AT + (24 * 60 * 60 * 1000 - 60 * 1000),
    expectWaveHeight: true,
    expectRipRisk: true,
    expectWaterTemp: true,
  },
  {
    description: 'Just over 24h old → wave height and rip risk withheld',
    now: MORNING_ISSUED_AT + (24 * 60 * 60 * 1000 + 60 * 1000),
    expectWaveHeight: false,
    expectRipRisk: false,
    expectWaterTemp: true, // not part of the reported issue — left alone
  },
  {
    description: 'Days-old seasonal bulletin → wave height and rip risk withheld',
    now: MORNING_ISSUED_AT + 5 * 24 * 60 * 60 * 1000,
    expectWaveHeight: false,
    expectRipRisk: false,
    expectWaterTemp: true,
  },
  {
    description: 'Same stale bulletin, but a fresh `now` close to re-issuance → shown again automatically',
    now: MORNING_ISSUED_AT + 60 * 60 * 1000, // re-evaluated 1h after (re-)issuance
    expectWaveHeight: true,
    expectRipRisk: true,
    expectWaterTemp: true,
  },
];

export function runSurfZoneStalenessDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of SURF_ZONE_STALENESS_DEV_CASES) {
    const result = parseOkxSurfZoneForecast(MORNING_BULLETIN, testCase.now);
    const zone = result.NYZ178;
    const waveOk = (zone?.waveHeight !== undefined) === testCase.expectWaveHeight;
    const ripOk = (zone?.ripCurrentRisk !== undefined) === testCase.expectRipRisk;
    const tempOk = (zone?.waterTemp !== undefined) === testCase.expectWaterTemp;
    if (waveOk && ripOk && tempOk) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected waveHeight present=${testCase.expectWaveHeight}, ` +
        `ripRisk present=${testCase.expectRipRisk}, waterTemp present=${testCase.expectWaterTemp}; ` +
        `got waveHeight=${zone?.waveHeight}, ripRisk=${zone?.ripCurrentRisk}, waterTemp=${zone?.waterTemp}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Surf-zone cache staleness (isSurfZoneCacheFresh) ──────────────────────
//
// If a zone's block can never be parsed for a run (format drift beyond just
// TODAY/REST OF TODAY), fetchAndCacheSurfZoneForecast has nothing new to
// write for it, so a previously cached rip-risk value would otherwise be
// presented as current forever. This cutoff bounds that: past 6 hours old,
// getCachedSurfZoneForecast must treat it as absent rather than current.

const NOW = Date.now();

interface SurfZoneFreshnessDevCase {
  description: string;
  ts: number | null;
  expectedFresh: boolean;
}

export const SURF_ZONE_FRESHNESS_DEV_CASES: SurfZoneFreshnessDevCase[] = [
  { description: 'No timestamp at all → not fresh (treated as no cache)', ts: null, expectedFresh: false },
  { description: '1 hour old → fresh', ts: NOW - 1 * 60 * 60 * 1000, expectedFresh: true },
  { description: 'Just under 6 hours old → fresh', ts: NOW - (6 * 60 * 60 * 1000 - 1000), expectedFresh: true },
  { description: 'Just over 6 hours old → stale, must not be presented as current', ts: NOW - (6 * 60 * 60 * 1000 + 1000), expectedFresh: false },
  { description: '2 days old → stale', ts: NOW - 2 * 24 * 60 * 60 * 1000, expectedFresh: false },
];

export function runSurfZoneFreshnessDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of SURF_ZONE_FRESHNESS_DEV_CASES) {
    const result = isSurfZoneCacheFresh(testCase.ts, NOW);
    if (result === testCase.expectedFresh) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected fresh=${testCase.expectedFresh}, got fresh=${result}`);
    }
  }
  return { passed, failed: failures.length, failures };
}
