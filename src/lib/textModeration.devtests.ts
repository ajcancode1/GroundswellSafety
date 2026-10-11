// Development-only test cases for src/lib/textModeration.ts.
//
// This project has no test framework installed (no Jest/RTL in package.json)
// and none was added for this task. This file is never imported by the app
// — Metro only bundles files reachable from App.tsx, so this has zero effect
// on the shipped bundle. It exists purely as a deterministic, documented
// record of the cases this filter is expected to handle, with a runner
// function (runTextModerationDevTests) any dev tool can call.
//
// Verified manually during development with Node's built-in TypeScript
// support (Node 22.6+), by inlining textModeration.ts's source ahead of
// this file's cases to work around Node's ESM loader not resolving bare
// (extensionless) specifiers to .ts files — the import below uses the
// project's normal extensionless style so it still type-checks correctly
// under this project's tsconfig. All 20 cases below passed at time of
// writing; re-run the same way after any change to textModeration.ts.

import { moderateText } from './textModeration';

interface DevTestCase {
  description: string;
  input: string;
  expectedAllowed: boolean;
}

export const TEXT_MODERATION_DEV_CASES: DevTestCase[] = [
  // Normal content must pass
  { description: 'Normal beach chat passes', input: 'Waves are pumping at Rockaway right now, 4-5ft and clean', expectedAllowed: true },
  { description: 'Normal hazard note passes', input: 'Strong rip current forming near the jetty, be careful out there', expectedAllowed: true },
  { description: 'Safety phrase "dangerous rip current" is not rejected', input: 'dangerous rip current near the north jetty', expectedAllowed: true },
  { description: 'Safety phrase "shark sighting" is not rejected', input: 'shark sighting near the buoy, lifeguards notified', expectedAllowed: true },
  { description: 'Safety phrase "person needs help" is not rejected', input: 'person needs help, call emergency services', expectedAllowed: true },

  // Required rejection categories
  { description: 'Clear targeted abuse is rejected', input: 'kys, nobody wants you here', expectedAllowed: false },
  { description: 'Clear hate speech / targeted slur is rejected', input: 'get out of here you dirty f4ggot', expectedAllowed: false },
  { description: 'Explicit sexual content is rejected', input: 'dm me for nude pics right now', expectedAllowed: false },
  { description: 'A direct violent threat is rejected', input: 'I will kill you if you show up here', expectedAllowed: false },
  { description: 'Repetitive spam (word repeated) is rejected', input: 'buy now buy now buy now buy now buy now buy now', expectedAllowed: false },
  { description: 'Repetitive spam (character run) is rejected', input: 'aaaaaaaaaaaaaaaaaaaa check this out', expectedAllowed: false },

  // Evasion handling
  { description: 'Mixed capitalization evasion of a slur is rejected', input: 'F4GG0T get out', expectedAllowed: false },
  { description: 'Punctuation-spaced evasion of an explicit term is rejected', input: 'check my n.u.d.e p.i.c.s', expectedAllowed: false },
  { description: 'Letter-spaced evasion of a slur is rejected', input: 'you are such a n i g g e r', expectedAllowed: false },

  // False-positive avoidance (word boundaries)
  { description: 'Innocent word "assessment" is not rejected', input: 'this is my self assessment for the trail conditions', expectedAllowed: true },
  { description: 'Innocent word "Scunthorpe" is not rejected', input: 'I used to live in Scunthorpe, England', expectedAllowed: true },
  { description: 'Innocent word "analysis" is not rejected', input: 'quick analysis of the swell direction today', expectedAllowed: true },
  { description: 'Innocent word "classic" is not rejected', input: 'classic longboard conditions today', expectedAllowed: true },

  // Empty/whitespace handled by existing validation, not this filter
  { description: 'Empty string is allowed by this filter (existing required-field validation still applies)', input: '', expectedAllowed: true },
  { description: 'Whitespace-only string is allowed by this filter (existing validation still applies)', input: '   ', expectedAllowed: true },
];

export function runTextModerationDevTests(): { passed: number; failed: number; failures: string[] } {
  let passed = 0;
  const failures: string[] = [];
  for (const testCase of TEXT_MODERATION_DEV_CASES) {
    const result = moderateText(testCase.input);
    if (result.allowed === testCase.expectedAllowed) {
      passed++;
    } else {
      failures.push(
        `${testCase.description} — expected allowed=${testCase.expectedAllowed}, got allowed=${result.allowed}`,
      );
    }
  }
  return { passed, failed: failures.length, failures };
}
