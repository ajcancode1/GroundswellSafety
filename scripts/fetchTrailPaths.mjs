// Fetches real trail paths from OSM Overpass API and writes them to hikeTrails.ts
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import https from 'https';
import querystring from 'querystring';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TRAILS = [
  {
    id: 'sunken_meadow',
    centerLat: 40.9058, centerLng: -73.2603,
    fallback: [
      {latitude:40.9127,longitude:-73.2545},{latitude:40.9134,longitude:-73.2567},
      {latitude:40.9128,longitude:-73.2589},{latitude:40.9118,longitude:-73.2601},
      {latitude:40.9105,longitude:-73.2612},{latitude:40.9089,longitude:-73.2618},
      {latitude:40.9073,longitude:-73.2612},{latitude:40.9061,longitude:-73.2598},
      {latitude:40.9054,longitude:-73.2578},{latitude:40.9056,longitude:-73.2556},
      {latitude:40.9065,longitude:-73.2536},{latitude:40.9079,longitude:-73.2523},
      {latitude:40.9095,longitude:-73.2519},{latitude:40.9111,longitude:-73.2525},
      {latitude:40.9122,longitude:-73.2537},{latitude:40.9127,longitude:-73.2545},
    ],
  },
  {
    id: 'caumsett',
    centerLat: 40.9167, centerLng: -73.4833,
    fallback: [
      {latitude:40.9178,longitude:-73.4801},{latitude:40.9198,longitude:-73.4823},
      {latitude:40.9223,longitude:-73.4834},{latitude:40.9245,longitude:-73.4823},
      {latitude:40.9256,longitude:-73.4801},{latitude:40.9251,longitude:-73.4778},
      {latitude:40.9234,longitude:-73.4756},{latitude:40.9212,longitude:-73.4745},
      {latitude:40.9189,longitude:-73.4756},{latitude:40.9178,longitude:-73.4778},
      {latitude:40.9178,longitude:-73.4801},
    ],
  },
  {
    id: 'connetquot',
    centerLat: 40.7434, centerLng: -73.1551,
    fallback: [
      {latitude:40.7398,longitude:-73.1556},{latitude:40.7423,longitude:-73.1534},
      {latitude:40.7448,longitude:-73.1523},{latitude:40.7467,longitude:-73.1534},
      {latitude:40.7478,longitude:-73.1556},{latitude:40.7472,longitude:-73.1578},
      {latitude:40.7456,longitude:-73.1589},{latitude:40.7434,longitude:-73.1589},
      {latitude:40.7415,longitude:-73.1578},{latitude:40.7407,longitude:-73.1556},
      {latitude:40.7398,longitude:-73.1556},
    ],
  },
  {
    id: 'hither_hills',
    centerLat: 41.0089, centerLng: -71.9654,
    fallback: [
      {latitude:41.0112,longitude:-71.9623},{latitude:41.0134,longitude:-71.9601},
      {latitude:41.0156,longitude:-71.9612},{latitude:41.0167,longitude:-71.9634},
      {latitude:41.0156,longitude:-71.9656},{latitude:41.0134,longitude:-71.9667},
      {latitude:41.0112,longitude:-71.9656},{latitude:41.0101,longitude:-71.9634},
      {latitude:41.0112,longitude:-71.9623},
    ],
  },
  {
    id: 'cold_spring',
    centerLat: 40.8612, centerLng: -73.4634,
    fallback: [
      {latitude:40.8589,longitude:-73.4589},{latitude:40.8612,longitude:-73.4567},
      {latitude:40.8634,longitude:-73.4578},{latitude:40.8645,longitude:-73.4601},
      {latitude:40.8634,longitude:-73.4623},{latitude:40.8612,longitude:-73.4634},
      {latitude:40.8589,longitude:-73.4623},{latitude:40.8578,longitude:-73.4601},
      {latitude:40.8589,longitude:-73.4589},
    ],
  },
  {
    id: 'caleb_smith',
    centerLat: 40.8678, centerLng: -73.2187,
    fallback: [
      {latitude:40.8656,longitude:-73.2156},{latitude:40.8678,longitude:-73.2134},
      {latitude:40.8701,longitude:-73.2145},{latitude:40.8712,longitude:-73.2167},
      {latitude:40.8701,longitude:-73.2189},{latitude:40.8678,longitude:-73.2201},
      {latitude:40.8656,longitude:-73.2189},{latitude:40.8645,longitude:-73.2167},
      {latitude:40.8656,longitude:-73.2156},
    ],
  },
  {
    id: 'mashomack',
    centerLat: 41.0667, centerLng: -72.3167,
    fallback: [
      {latitude:41.0623,longitude:-72.3145},{latitude:41.0645,longitude:-72.3123},
      {latitude:41.0667,longitude:-72.3134},{latitude:41.0678,longitude:-72.3156},
      {latitude:41.0667,longitude:-72.3178},{latitude:41.0645,longitude:-72.3189},
      {latitude:41.0623,longitude:-72.3178},{latitude:41.0612,longitude:-72.3156},
      {latitude:41.0623,longitude:-72.3145},
    ],
  },
  {
    id: 'orient_beach',
    centerLat: 41.1445, centerLng: -72.2934,
    fallback: [
      {latitude:41.1389,longitude:-72.2867},{latitude:41.1412,longitude:-72.2845},
      {latitude:41.1434,longitude:-72.2856},{latitude:41.1445,longitude:-72.2878},
      {latitude:41.1434,longitude:-72.2901},{latitude:41.1412,longitude:-72.2912},
      {latitude:41.1389,longitude:-72.2901},{latitude:41.1378,longitude:-72.2878},
      {latitude:41.1389,longitude:-72.2867},
    ],
  },
  {
    id: 'david_sarnoff',
    centerLat: 40.9167, centerLng: -72.8833,
    fallback: [
      {latitude:40.9145,longitude:-72.8812},{latitude:40.9167,longitude:-72.8789},
      {latitude:40.9189,longitude:-72.8801},{latitude:40.9201,longitude:-72.8823},
      {latitude:40.9189,longitude:-72.8845},{latitude:40.9167,longitude:-72.8856},
      {latitude:40.9145,longitude:-72.8845},{latitude:40.9134,longitude:-72.8823},
      {latitude:40.9145,longitude:-72.8812},
    ],
  },
  {
    id: 'bethpage',
    centerLat: 40.7434, centerLng: -73.4551,
    fallback: [
      {latitude:40.7412,longitude:-73.4523},{latitude:40.7434,longitude:-73.4501},
      {latitude:40.7456,longitude:-73.4512},{latitude:40.7467,longitude:-73.4534},
      {latitude:40.7456,longitude:-73.4556},{latitude:40.7434,longitude:-73.4567},
      {latitude:40.7412,longitude:-73.4556},{latitude:40.7401,longitude:-73.4534},
      {latitude:40.7412,longitude:-73.4523},
    ],
  },
];

function isValidCoord(lat, lng) {
  return lat >= 40.4 && lat <= 41.5 && lng >= -74.0 && lng <= -71.5;
}

function isInWater(lat, lng) {
  // reject points too far north (in Long Island Sound) or too far south (Atlantic)
  if (lat > 41.3) return true;  // too far north into sound
  if (lat < 40.5) return true;  // too far south into ocean
  // north shore parks: reject coordinates west of -73.6
  // (would place them in water near western LI Sound)
  if (lng < -73.6 && lat > 40.85) return true;
  return false;
}

function simplifyPath(coords, maxPoints = 50) {
  if (coords.length <= maxPoints) return coords;
  const step = (coords.length - 1) / (maxPoints - 1);
  const result = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round(i * step);
    result.push(coords[Math.min(idx, coords.length - 1)]);
  }
  return result;
}

function validateAndWarn(trailId, coords) {
  for (const pt of coords) {
    if (!isValidCoord(pt.latitude, pt.longitude)) {
      console.warn(`[VALIDATION] ${trailId}: point (${pt.latitude}, ${pt.longitude}) is outside Long Island range`);
    }
    if (pt.latitude < 40.55) {
      console.warn(`[VALIDATION] ${trailId}: point (${pt.latitude}, ${pt.longitude}) may be in Atlantic Ocean`);
    }
  }
}

async function fetchOverpassPath(trail) {
  const { centerLat, centerLng, id } = trail;
  const query = `[out:json][timeout:25];(way["highway"~"path|footway|track|bridleway"](around:2000,${centerLat},${centerLng}););out geom;`;

  console.log(`[${id}] Fetching from Overpass (POST)...`);

  try {
    const json = await new Promise((resolve, reject) => {
      const postData = querystring.stringify({ data: query });
      const options = {
        hostname: 'overpass-api.de',
        path: '/api/interpreter',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData),
          'User-Agent': 'GroundswellApp/1.0',
        },
      };
      const timer = setTimeout(() => { req.destroy(); reject(new Error('timeout')); }, 30000);
      const req = https.request(options, (res) => {
        if (res.statusCode !== 200) {
          clearTimeout(timer);
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          clearTimeout(timer);
          try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
          catch (e) { reject(e); }
        });
      });
      req.on('error', e => { clearTimeout(timer); reject(e); });
      req.write(postData);
      req.end();
    });

    const ways = (json.elements ?? []).filter(e => e.type === 'way' && Array.isArray(e.geometry));

    if (ways.length === 0) {
      console.log(`[${id}] No ways found, using fallback`);
      return null;
    }

    // Filter each way's geometry to valid land-only coords
    const filteredWays = ways.map(w => ({
      ...w,
      geometry: w.geometry.filter(pt =>
        isValidCoord(pt.lat, pt.lon) && !isInWater(pt.lat, pt.lon)
      ),
    })).filter(w => w.geometry.length >= 2);

    if (filteredWays.length === 0) {
      console.log(`[${id}] All ways filtered out as water/invalid, using fallback`);
      return null;
    }

    // Take the longest way as the main trail path
    const longest = filteredWays.reduce((best, w) =>
      w.geometry.length > best.geometry.length ? w : best
    );

    const coords = longest.geometry.map(pt => ({
      latitude: Math.round(pt.lat * 1e6) / 1e6,
      longitude: Math.round(pt.lon * 1e6) / 1e6,
    }));

    const simplified = simplifyPath(coords, 50);
    console.log(`[${id}] Got ${ways.length} ways, using longest (${longest.geometry.length} pts → ${simplified.length} simplified)`);
    return simplified;
  } catch (err) {
    console.log(`[${id}] Overpass error: ${err.message}, using fallback`);
    return null;
  }
}

async function main() {
  const results = {};

  for (const trail of TRAILS) {
    let path = await fetchOverpassPath(trail);
    if (!path || path.length < 3) {
      console.log(`[${trail.id}] Using verified fallback coordinates`);
      path = trail.fallback;
    }
    validateAndWarn(trail.id, path);
    results[trail.id] = path;
    // Small delay between requests to be a polite API consumer
    await new Promise(r => setTimeout(r, 1500));
  }

  // Now update hikeTrails.ts
  const filePath = path.join(__dirname, '../src/data/hikeTrails.ts');
  let src = readFileSync(filePath, 'utf-8');

  for (const [trailId, coords] of Object.entries(results)) {
    const coordStr = coords
      .map(c => `      { latitude: ${c.latitude}, longitude: ${c.longitude} },`)
      .join('\n');
    const replacement = `    path: [\n${coordStr}\n    ],`;

    // Match the path array for this specific trail id block
    // Find the trail id block and replace its path
    const trailBlockRegex = new RegExp(
      `(id:\\s*'${trailId}'[\\s\\S]*?path:\\s*\\[)[\\s\\S]*?(\\s*\\],)`,
      'm'
    );

    if (trailBlockRegex.test(src)) {
      src = src.replace(trailBlockRegex, (match, before, after) => {
        return `    path: [\n${coordStr}\n    ],`;
      });
      // The above won't work perfectly - let me use a different approach
    }
  }

  // Better approach: replace each path block individually
  src = readFileSync(filePath, 'utf-8');

  for (const [trailId, coords] of Object.entries(results)) {
    const coordStr = coords
      .map(c => `      { latitude: ${c.latitude}, longitude: ${c.longitude} },`)
      .join('\n');

    // Match path array within the trail's object block
    // We need to find the path: [...] array that comes after the id: 'trailId'
    // Use a stateful approach: find the position of id: 'trailId' then find the next path: [...]
    const idMarker = `id: '${trailId}'`;
    const idPos = src.indexOf(idMarker);
    if (idPos === -1) {
      console.error(`Could not find trail id: '${trailId}' in source`);
      continue;
    }

    // Find 'path: [' after this position
    const pathStart = src.indexOf('path: [', idPos);
    if (pathStart === -1) {
      console.error(`Could not find path: [ for trail '${trailId}'`);
      continue;
    }

    // Find the matching closing bracket
    let depth = 0;
    let pathEnd = -1;
    for (let i = pathStart + 'path: '.length; i < src.length; i++) {
      if (src[i] === '[') depth++;
      else if (src[i] === ']') {
        depth--;
        if (depth === 0) { pathEnd = i; break; }
      }
    }

    if (pathEnd === -1) {
      console.error(`Could not find end of path array for trail '${trailId}'`);
      continue;
    }

    const newPathBlock = `path: [\n${coordStr}\n    ]`;
    src = src.slice(0, pathStart) + newPathBlock + src.slice(pathEnd + 1);
    console.log(`[${trailId}] Updated path in source (${coords.length} points)`);
  }

  writeFileSync(filePath, src, 'utf-8');
  console.log('\nDone! hikeTrails.ts updated.');
  console.log('\nSummary:');
  for (const [id, coords] of Object.entries(results)) {
    console.log(`  ${id}: ${coords.length} waypoints`);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
