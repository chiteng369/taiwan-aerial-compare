import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../public/data/photos-index.json');
const FEATURE_SERVER =
  'https://services6.arcgis.com/m26ewK0eTXpBl4kM/arcgis/rest/services/cover/FeatureServer/0/query';

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Normalize an ArcGIS polygon ring into clockwise [TL, TR, BR, BL] corners
 * suitable for MapLibre GL JS image source coordinates.
 */
function orderQuadCorners(ring) {
  if (!Array.isArray(ring) || ring.length < 4) return null;
  // Deduplicate closing vertex if equal to first
  const pts = ring.slice(0, ring.length);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (
    pts.length > 4 &&
    Math.abs(first[0] - last[0]) < 1e-9 &&
    Math.abs(first[1] - last[1]) < 1e-9
  ) {
    pts.pop();
  }

  // If more than 4 vertices ever occur, take bounding rectangle fallback
  let quad = pts;
  if (quad.length !== 4) {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return [
      [round6(minX), round6(maxY)],
      [round6(maxX), round6(maxY)],
      [round6(maxX), round6(minY)],
      [round6(minX), round6(minY)],
    ];
  }

  const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
  const cy = quad.reduce((s, p) => s + p[1], 0) / 4;
  const cosLat = Math.cos((cy * Math.PI) / 180);

  // Sort clockwise: descending atan2(dy, dx)
  const withAngles = quad.map((p) => {
    const dx = (p[0] - cx) * cosLat;
    const dy = p[1] - cy;
    return { p, angle: Math.atan2(dy, dx) };
  });
  withAngles.sort((a, b) => b.angle - a.angle);

  // Pick vertex closest to NW (3*PI/4 = 135 deg) as Top-Left
  const target = (3 * Math.PI) / 4;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    let diff = Math.abs(withAngles[i].angle - target);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff < bestDist) {
      bestDist = diff;
      bestIdx = i;
    }
  }

  const ordered = [];
  for (let i = 0; i < 4; i++) {
    const pt = withAngles[(bestIdx + i) % 4].p;
    ordered.push([round6(pt[0]), round6(pt[1])]);
  }
  return ordered;
}

async function fetchPage(offset, pageSize = 1000) {
  const params = new URLSearchParams({
    where: '1=1',
    outFields: 'FID,PHOTO_NO,MIS_NO,ORG,YEAR,CLIENT,IMAGE,COUNTY,TOWN,MNO,DATE',
    outSR: '4326',
    orderByFields: 'FID ASC',
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: 'json',
  });
  const url = `${FEATURE_SERVER}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching offset ${offset}`);
  }
  const data = await res.json();
  if (data.error) {
    throw new Error(`ArcGIS error: ${JSON.stringify(data.error)}`);
  }
  return data;
}

async function main() {
  console.log('Fetching Academia Sinica historical aerial photo footprints...');
  const allFeatures = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const page = await fetchPage(offset, pageSize);
    const batch = page.features || [];
    allFeatures.push(...batch);
    console.log(`  fetched ${batch.length} (total: ${allFeatures.length})`);
    if (batch.length < pageSize && !page.exceededTransferLimit) {
      break;
    }
    offset += batch.length;
    if (batch.length === 0) break;
  }

  const photos = [];
  const yearCounts = {};
  const countyCounts = {};
  const townsByCounty = {};
  const missionCounts = {};
  const countyCoordSums = {};

  for (const f of allFeatures) {
    const a = f.attributes || {};
    const ring = f.geometry?.rings?.[0];
    const quad = orderQuadCorners(ring);
    if (!quad) continue;

    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const [x, y] of quad) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    const cx = round6((minX + maxX) / 2);
    const cy = round6((minY + maxY) / 2);

    const year = String(a.YEAR || '').trim();
    const county = String(a.COUNTY || '未知').trim();
    const town = String(a.TOWN || '').trim();
    const misNo = String(a.MIS_NO || '').trim();
    const photoNo = String(a.PHOTO_NO || '').trim();
    const client = String(a.CLIENT || '').trim();
    const image = String(a.IMAGE || '').trim();
    const date = String(a.DATE || '').trim();
    const org = String(a.ORG || '').trim();

    photos.push({
      fid: Number(a.FID),
      photoNo,
      misNo,
      year,
      date,
      county,
      town,
      client,
      image,
      org,
      missingHint: org.includes('缺檔案'),
      center: [cx, cy],
      bbox: [round6(minX), round6(minY), round6(maxX), round6(maxY)],
      quad,
    });

    yearCounts[year] = (yearCounts[year] || 0) + 1;
    countyCounts[county] = (countyCounts[county] || 0) + 1;
    missionCounts[misNo] = (missionCounts[misNo] || 0) + 1;
    if (!townsByCounty[county]) townsByCounty[county] = {};
    if (town) {
      townsByCounty[county][town] = (townsByCounty[county][town] || 0) + 1;
    }
    if (!countyCoordSums[county]) {
      countyCoordSums[county] = { sx: 0, sy: 0, n: 0 };
    }
    countyCoordSums[county].sx += cx;
    countyCoordSums[county].sy += cy;
    countyCoordSums[county].n += 1;
  }

  const countyCenters = {};
  for (const [c, v] of Object.entries(countyCoordSums)) {
    countyCenters[c] = [round6(v.sx / v.n), round6(v.sy / v.n)];
  }

  const output = {
    source: 'https://webgis.sinica.edu.tw/website/aerialphoto/',
    featureServer: FEATURE_SERVER,
    fetchedAt: new Date().toISOString(),
    totalCount: photos.length,
    yearCounts,
    countyCounts,
    countyCenters,
    townsByCounty,
    missionCount: Object.keys(missionCounts).length,
    photos,
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(output), 'utf8');
  const stat = await fs.stat(OUT_FILE);
  console.log(
    `Saved ${photos.length} photos to ${OUT_FILE} (${(stat.size / 1024).toFixed(1)} KB)`
  );
  console.log('Years:', Object.keys(yearCounts).sort().join(', '));
  console.log('Counties:', Object.keys(countyCounts).length);
  console.log('Missions:', Object.keys(missionCounts).length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
