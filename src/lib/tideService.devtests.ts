// Development-only test cases for src/lib/tideService.ts (Phase 1 tide data
// foundation).
//
// This project has no test framework installed (no Jest/RTL in package.json)
// and none was added for this task. This file is never imported by the app
// — Metro only bundles files reachable from App.tsx, so this has zero effect
// on the shipped bundle. It exists purely as a deterministic, documented
// record of the cases tideService.ts is expected to handle, with runner
// functions any dev tool can call.
//
// Verified manually during development with Node's built-in TypeScript
// support (Node 22.6+), the same way as liveData.devtests.ts and
// textModeration.devtests.ts (see those files' headers for the exact
// method) — all cases below passed at time of writing; re-run the same way
// after any change to tideService.ts.
//
// Only pure functions are exercised here (parseTidePredictions,
// deriveTideSchedule, buildTidePredictionsUrl, the cache-freshness helpers,
// resolveTideStatus) — the same testing boundary liveData.devtests.ts
// already draws around isDisplayableAlert/parseOkxSurfZoneForecast/
// isSurfZoneCacheFresh. The thin I/O orchestrators (fetchAndCacheTideSchedule,
// getCachedTideSchedule, getTideStatus) are just fetch/AsyncStorage plus a
// call into these pure functions, so testing the pure functions exhaustively
// — including every network-failure and no-data branch via
// resolveTideStatus's LiveTideOutcome cases — covers the real decision logic
// without mocking fetch or AsyncStorage.

import {
  parseTidePredictions,
  deriveTideSchedule,
  buildTidePredictionsUrl,
  isTideCacheWithinTrustWindow,
  isTideCacheStale,
  resolveTideStatus,
  BEACH_TIDE_STATIONS,
  TIDE_REFRESH_MS,
  MAX_CACHED_TIDE_AGE_MS,
} from './tideService';
import type { TideEvent, TideSchedule, LiveTideOutcome } from './tideService';

// ── Parsing (parseTidePredictions) ────────────────────────────────────────

interface ParseDevCase {
  description: string;
  input: unknown;
  expectedTypes: Array<'high' | 'low'>; // in chronological order
}

const VALID_NOAA_RESPONSE = {
  predictions: [
    { t: '2026-08-03 05:02', v: '0.122', type: 'L' },
    { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
    { t: '2026-08-03 17:26', v: '0.445', type: 'L' },
    { t: '2026-08-03 23:15', v: '2.681', type: 'H' },
  ],
};

export const TIDE_PARSE_DEV_CASES: ParseDevCase[] = [
  {
    description: 'Valid NOAA predictions response parses all 4 events in chronological order',
    input: VALID_NOAA_RESPONSE,
    expectedTypes: ['low', 'high', 'low', 'high'],
  },
  {
    description: 'Out-of-order input is sorted chronologically by the parser',
    input: {
      predictions: [
        { t: '2026-08-03 23:15', v: '2.681', type: 'H' },
        { t: '2026-08-03 05:02', v: '0.122', type: 'L' },
      ],
    },
    expectedTypes: ['low', 'high'],
  },
  {
    description: 'A malformed entry (missing v) is skipped; valid siblings survive',
    input: {
      predictions: [
        { t: '2026-08-03 05:02', type: 'L' }, // missing v
        { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
      ],
    },
    expectedTypes: ['high'],
  },
  {
    description: 'A malformed entry (non-numeric v) is skipped; valid siblings survive',
    input: {
      predictions: [
        { t: '2026-08-03 05:02', v: 'not-a-number', type: 'L' },
        { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
      ],
    },
    expectedTypes: ['high'],
  },
  {
    description: 'A malformed entry (bad timestamp format) is skipped',
    input: {
      predictions: [
        { t: 'not-a-date', v: '0.122', type: 'L' },
        { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
      ],
    },
    expectedTypes: ['high'],
  },
  {
    description: 'An unrecognized type letter (not H or L) is skipped',
    input: {
      predictions: [
        { t: '2026-08-03 05:02', v: '0.122', type: 'X' },
        { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
      ],
    },
    expectedTypes: ['high'],
  },
  {
    description: 'An out-of-range hour/minute is skipped',
    input: {
      predictions: [
        { t: '2026-08-03 25:02', v: '0.122', type: 'L' },
        { t: '2026-08-03 11:01', v: '2.789', type: 'H' },
      ],
    },
    expectedTypes: ['high'],
  },
  {
    description: 'NOAA error-object response (no predictions key) yields no events',
    input: { error: { message: 'No data was found. Please check the station number and try the request again.' } },
    expectedTypes: [],
  },
  {
    description: '"predictions" not an array yields no events',
    input: { predictions: 'unexpected string' },
    expectedTypes: [],
  },
  {
    description: 'null input yields no events',
    input: null,
    expectedTypes: [],
  },
  {
    description: 'A bare array (not an object) yields no events',
    input: [{ t: '2026-08-03 05:02', v: '0.122', type: 'L' }],
    expectedTypes: [],
  },
  {
    description: 'Empty predictions array yields no events',
    input: { predictions: [] },
    expectedTypes: [],
  },
];

export function runTideParseDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of TIDE_PARSE_DEV_CASES) {
    const result = parseTidePredictions(testCase.input);
    const types = result.map(e => e.type);
    const ok = types.length === testCase.expectedTypes.length && types.every((t, i) => t === testCase.expectedTypes[i]);
    if (ok) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected [${testCase.expectedTypes}], got [${types}]`);
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Station mapping (BEACH_TIDE_STATIONS / buildTidePredictionsUrl) ──────

const EXPECTED_BEACH_IDS = ['gilgo', 'long_beach', 'jones_beach', 'tobay', 'robert_moses', 'ditch_plains', 'rockaway'];

export function runTideStationMappingDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];

  const mappedIds = Object.keys(BEACH_TIDE_STATIONS).sort();
  const expectedSorted = [...EXPECTED_BEACH_IDS].sort();
  if (mappedIds.length === expectedSorted.length && mappedIds.every((id, i) => id === expectedSorted[i])) {
    passed++;
  } else {
    failures.push(`Beach id set mismatch — expected [${expectedSorted}], got [${mappedIds}]`);
  }

  for (const id of EXPECTED_BEACH_IDS) {
    const station = BEACH_TIDE_STATIONS[id];
    if (station && /^\d{7}$/.test(station.id) && station.name.trim().length > 0) {
      passed++;
    } else {
      failures.push(`Beach "${id}" has an invalid or missing station mapping: ${JSON.stringify(station)}`);
    }
  }

  const url = buildTidePredictionsUrl('8510560', new Date(2026, 7, 3, 14, 30));
  const urlChecks: Array<[string, boolean]> = [
    ['includes station id', url.includes('station=8510560')],
    ['requests predictions product', url.includes('product=predictions')],
    ['requests hilo interval (extrema only)', url.includes('interval=hilo')],
    ['begins on the given date', url.includes('begin_date=20260803')],
    ['ends the following calendar day (covers a full 24h window)', url.includes('end_date=20260804')],
  ];
  for (const [desc, ok] of urlChecks) {
    if (ok) passed++;
    else failures.push(`buildTidePredictionsUrl: ${desc} — got ${url}`);
  }

  return { passed, failed: failures.length, failures };
}

// ── Deriving schedule (deriveTideSchedule) ────────────────────────────────

function ev(type: 'high' | 'low', hour: number, minute: number, dayOffset = 0, heightFt = 2): TideEvent {
  const base = new Date(2026, 7, 3 + dayOffset, hour, minute);
  return { type, atMs: base.getTime(), timeLabel: `${hour}:${String(minute).padStart(2, '0')}`, heightFt };
}

export function runTideDeriveDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  const now = new Date(2026, 7, 3, 9, 0); // 9:00 AM

  // Case 1: normal mix of future events — next high/low and direction (rising, heading to the 11:01 high)
  {
    const events = [ev('low', 5, 2), ev('high', 11, 1), ev('low', 17, 26), ev('high', 23, 15)];
    const schedule = deriveTideSchedule('jones_beach', '8516385', 'Jones Inlet (Point Lookout), NY', events, now, now.getTime());
    if (schedule && schedule.nextHigh && schedule.nextHigh.atMs === ev('high', 11, 1).atMs
      && schedule.nextLow && schedule.nextLow.atMs === ev('low', 17, 26).atMs
      && schedule.direction === 'rising') {
      passed++;
    } else {
      failures.push(`Normal future-events case — unexpected schedule: ${JSON.stringify(schedule)}`);
    }
  }

  // Case 2: next event is a low → falling
  {
    const events = [ev('high', 5, 0), ev('low', 11, 0)];
    const schedule = deriveTideSchedule('rockaway', '8517394', 'Barren Island, Rockaway Inlet, NY', events, new Date(2026, 7, 3, 7, 0), Date.now());
    if (schedule?.direction === 'falling' && schedule.nextLow?.atMs === ev('low', 11, 0).atMs && schedule.nextHigh === null) {
      passed++;
    } else {
      failures.push(`Next-event-is-low case — expected falling/nextHigh=null, got ${JSON.stringify(schedule)}`);
    }
  }

  // Case 3: every event has already passed `now` — falls back to alternation from the last event
  {
    const events = [ev('low', 5, 0), ev('high', 11, 0)]; // last event: high, at 11:00
    const schedule = deriveTideSchedule('gilgo', '8515228', 'Democrat Point, Fire Island Inlet, NY', events, new Date(2026, 7, 3, 20, 0), Date.now());
    if (schedule?.direction === 'falling' && schedule.nextHigh === null && schedule.nextLow === null) {
      passed++;
    } else {
      failures.push(`All-past-events case — expected falling with no next events, got ${JSON.stringify(schedule)}`);
    }
  }

  // Case 4: empty events → null (never guessed)
  {
    const schedule = deriveTideSchedule('gilgo', '8515228', 'Democrat Point, Fire Island Inlet, NY', [], now, now.getTime());
    if (schedule === null) passed++;
    else failures.push(`Empty-events case — expected null, got ${JSON.stringify(schedule)}`);
  }

  // Case 5: next24h window includes an event exactly at now+24h and excludes one just beyond it
  {
    const boundary = ev('high', 9, 0, 1); // exactly 24h after `now` (9:00 AM day 3 -> 9:00 AM day 4)
    const beyond = ev('low', 9, 1, 1); // 24h + 1min after `now`
    const events = [ev('high', 11, 0), boundary, beyond];
    const schedule = deriveTideSchedule('gilgo', '8515228', 'Democrat Point, Fire Island Inlet, NY', events, now, now.getTime());
    const windowMs = schedule?.next24h.map(e => e.atMs) ?? [];
    if (windowMs.includes(boundary.atMs) && !windowMs.includes(beyond.atMs)) {
      passed++;
    } else {
      failures.push(`24h window case — expected boundary included and beyond excluded, got ${JSON.stringify(windowMs)}`);
    }
  }

  return { passed, failed: failures.length, failures };
}

// ── Cache freshness (isTideCacheWithinTrustWindow / isTideCacheStale) ────

interface FreshnessDevCase {
  description: string;
  ts: number | null;
  now: number;
  expectedWithinTrustWindow: boolean;
  expectedStale: boolean;
}

const NOW = Date.now();

export const TIDE_FRESHNESS_DEV_CASES: FreshnessDevCase[] = [
  { description: 'No timestamp at all → not within trust window, treated as stale', ts: null, now: NOW, expectedWithinTrustWindow: false, expectedStale: true },
  { description: '5 minutes old → within trust window and not yet stale', ts: NOW - 5 * 60 * 1000, now: NOW, expectedWithinTrustWindow: true, expectedStale: false },
  { description: 'Just under the 30-minute refresh cadence → not stale', ts: NOW - (TIDE_REFRESH_MS - 1000), now: NOW, expectedWithinTrustWindow: true, expectedStale: false },
  { description: 'Just over the 30-minute refresh cadence → stale but still within trust window', ts: NOW - (TIDE_REFRESH_MS + 1000), now: NOW, expectedWithinTrustWindow: true, expectedStale: true },
  { description: 'Just under 6 hours old → still within trust window', ts: NOW - (MAX_CACHED_TIDE_AGE_MS - 1000), now: NOW, expectedWithinTrustWindow: true, expectedStale: true },
  { description: 'Just over 6 hours old → no longer trusted at all (must not be shown as current safety data)', ts: NOW - (MAX_CACHED_TIDE_AGE_MS + 1000), now: NOW, expectedWithinTrustWindow: false, expectedStale: true },
  { description: '2 days old → not trusted', ts: NOW - 2 * 24 * 60 * 60 * 1000, now: NOW, expectedWithinTrustWindow: false, expectedStale: true },
];

export function runTideFreshnessDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of TIDE_FRESHNESS_DEV_CASES) {
    const within = isTideCacheWithinTrustWindow(testCase.ts, testCase.now);
    const stale = isTideCacheStale(testCase.ts, testCase.now);
    if (within === testCase.expectedWithinTrustWindow && stale === testCase.expectedStale) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected within=${testCase.expectedWithinTrustWindow}/stale=${testCase.expectedStale}, got within=${within}/stale=${stale}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}

// ── Status resolution (resolveTideStatus) — network failures & unavailable data ──

const SAMPLE_SCHEDULE: TideSchedule = {
  spotId: 'jones_beach',
  stationId: '8516385',
  stationName: 'Jones Inlet (Point Lookout), NY',
  nextHigh: null,
  nextLow: null,
  direction: 'unavailable',
  next24h: [],
  lastUpdatedMs: NOW,
};

interface ResolveDevCase {
  description: string;
  outcome: LiveTideOutcome;
  cached: { data: TideSchedule | null; stale: boolean };
  expectedKind: 'loading' | 'unavailable' | 'error' | 'ready';
  expectedStale?: boolean;
}

export const TIDE_RESOLVE_DEV_CASES: ResolveDevCase[] = [
  {
    description: 'No station mapping for this spot → unavailable, regardless of any cache',
    outcome: { kind: 'no_station' },
    cached: { data: SAMPLE_SCHEDULE, stale: false },
    expectedKind: 'unavailable',
  },
  {
    description: 'Live fetch succeeds → ready, never marked stale',
    outcome: { kind: 'success', data: SAMPLE_SCHEDULE },
    cached: { data: null, stale: false },
    expectedKind: 'ready',
    expectedStale: false,
  },
  {
    description: 'Network failure with a fresh cache available → ready, not stale',
    outcome: { kind: 'network_error' },
    cached: { data: SAMPLE_SCHEDULE, stale: false },
    expectedKind: 'ready',
    expectedStale: false,
  },
  {
    description: 'Network failure with an aging (but trust-window) cache → ready, marked stale',
    outcome: { kind: 'network_error' },
    cached: { data: SAMPLE_SCHEDULE, stale: true },
    expectedKind: 'ready',
    expectedStale: true,
  },
  {
    description: 'Network failure with no usable cache at all → error (never silently shows nothing as if it were fine)',
    outcome: { kind: 'network_error' },
    cached: { data: null, stale: false },
    expectedKind: 'error',
  },
  {
    description: 'NOAA responded but had zero usable events, with a cache available → ready from cache',
    outcome: { kind: 'empty' },
    cached: { data: SAMPLE_SCHEDULE, stale: true },
    expectedKind: 'ready',
    expectedStale: true,
  },
  {
    description: 'NOAA responded but had zero usable events, with no cache → unavailable (not "error" — NOAA was reachable, it just had nothing)',
    outcome: { kind: 'empty' },
    cached: { data: null, stale: false },
    expectedKind: 'unavailable',
  },
];

export function runTideResolveDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of TIDE_RESOLVE_DEV_CASES) {
    const result = resolveTideStatus(testCase.outcome, testCase.cached);
    const kindOk = result.kind === testCase.expectedKind;
    const staleOk = result.kind !== 'ready' || testCase.expectedStale === undefined || result.stale === testCase.expectedStale;
    if (kindOk && staleOk) {
      passed++;
    } else {
      failures.push(`${testCase.description} — expected kind=${testCase.expectedKind}${testCase.expectedStale !== undefined ? `/stale=${testCase.expectedStale}` : ''}, got ${JSON.stringify(result)}`);
    }
  }
  return { passed, failed: failures.length, failures };
}
