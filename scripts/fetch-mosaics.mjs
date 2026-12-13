import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../public/data/mosaics-index.json');

const ENDPOINTS = [
  { id: 'tileserver', region: '全臺', order: 0 },
  { id: 'taipei', region: '臺北市', order: 1 },
  { id: 'keelung', region: '基隆市', order: 2 },
  { id: 'taoyuan', region: '桃園市', order: 3 },
  { id: 'hsinchu', region: '新竹', order: 4 },
  { id: 'taichung', region: '臺中市', order: 5 },
  { id: 'changhua', region: '彰化縣', order: 6 },
  { id: 'chiayi', region: '嘉義', order: 7 },
  { id: 'tainan', region: '臺南市', order: 8 },
  { id: 'kaohsiung', region: '高雄市', order: 9 },
  { id: 'pingtung', region: '屏東縣', order: 10 },
  { id: 'yilan', region: '宜蘭縣', order: 11 },
  { id: 'hualien', region: '花蓮縣', order: 12 },
  { id: 'penghu', region: '澎湖縣', order: 13 },
  { id: 'kinmen', region: '金門縣', order: 14 },
];

const AERIAL_ID_REGEX =
  /aerialphoto|aerialimages|airphoto|Corona|TaipeiTamsui_1947|sinica_1945|sinica_1967|sinica_1972|sinica_1974|sinica_1979|sinica_1984|sinica_1994|Gonguan_airport/i;

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractResourceTemplate(block, endpoint, layerId, format) {
  const m = block.match(/<ResourceURL[^>]*template="([^"]+)"/i);
  if (m) {
    return decodeXmlEntities(m[1])
      .replace(/\{TileMatrix\}/gi, '{z}')
      .replace(/\{TileCol\}/gi, '{x}')
      .replace(/\{TileRow\}/gi, '{y}')
      .replace(/^http:\/\//i, 'https://');
  }
  const ext = format.includes('png') ? 'png' : 'jpg';
  return `https://gis.sinica.edu.tw/${endpoint}/file-exists.php?img=${layerId}-${ext}-{z}-{x}-{y}`;
}

function extractYear(id, title) {
  const m1 = title.match(/(19\d{2}|20\d{2})/);
  if (m1) return m1[1];
  const m2 = id.match(/(19\d{2}|20\d{2})/);
  if (m2) return m2[1];
  return '歷史';
}

function round5(n) {
  return Math.round(n * 1e5) / 1e5;
}

function computeDefaultZoom(minLng, minLat, maxLng, maxLat) {
  const span = Math.max(maxLng - minLng, maxLat - minLat);
  if (span > 2.0) return 11.5;
  if (span > 0.6) return 12.2;
  if (span > 0.25) return 13.0;
  if (span > 0.1) return 13.8;
  return 14.5;
}

async function fetchEndpoint(ep) {
  const url = `https://gis.sinica.edu.tw/${ep.id}/wmts?SERVICE=WMTS&REQUEST=GetCapabilities`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();

  const layerBlocks = xml.match(/<Layer>[\s\S]*?<\/Layer>/gi) || [];
  const items = [];

  for (const block of layerBlocks) {
    const layerId = extractTag(block, 'ows:Identifier');
    if (!layerId || !AERIAL_ID_REGEX.test(layerId)) continue;

    const title = extractTag(block, 'ows:Title') || layerId;
    const format = extractTag(block, 'Format') || 'image/png';
    const tileUrl = extractResourceTemplate(block, ep.id, layerId, format);

    const lc = extractTag(block, 'ows:LowerCorner')
      .split(/\s+/)
      .map(Number);
    const uc = extractTag(block, 'ows:UpperCorner')
      .split(/\s+/)
      .map(Number);

    let bbox = [119.3, 21.8, 122.1, 25.4];
    if (
      lc.length === 2 &&
      uc.length === 2 &&
      lc.every(Number.isFinite) &&
      uc.every(Number.isFinite)
    ) {
      // Normalize in case LowerCorner / UpperCorner had inverted lat or lng
      const minLng = round5(Math.min(lc[0], uc[0]));
      const minLat = round5(Math.min(lc[1], uc[1]));
      const maxLng = round5(Math.max(lc[0], uc[0]));
      const maxLat = round5(Math.max(lc[1], uc[1]));
      bbox = [minLng, minLat, maxLng, maxLat];
    }

    const spanLng = bbox[2] - bbox[0];
    const spanLat = bbox[3] - bbox[1];
    const isWideCoverage = spanLng > 1.5 || spanLat > 1.5;

    // For wide-coverage Taiwan layers, default focus on Taipei/Central Taiwan instead of ocean center
    let center = [round5((bbox[0] + bbox[2]) / 2), round5((bbox[1] + bbox[3]) / 2)];
    if (ep.id === 'tileserver') {
      center = [121.522, 25.042];
    } else if (isWideCoverage && ep.id === 'tainan') {
      center = [120.205, 22.995];
    } else if (isWideCoverage && ep.id === 'changhua') {
      center = [120.43, 23.85];
    }

    const year = extractYear(layerId, title);
    const isAiColor = /_AI\b|AI彩/i.test(layerId) || /AI彩/i.test(title);
    const maxzoom = ep.id === 'tileserver' ? 17 : 18;

    items.push({
      id: `${ep.id}:${layerId}`,
      endpoint: ep.id,
      layerId,
      region: ep.region,
      regionOrder: ep.order,
      title,
      year,
      isAiColor,
      isWideCoverage,
      format: format.includes('png') ? 'png' : 'jpg',
      tileUrl,
      bbox,
      center,
      defaultZoom: computeDefaultZoom(bbox[0], bbox[1], bbox[2], bbox[3]),
      maxzoom,
      attribution: '© 中研院人社中心 GIS 專題中心',
    });
  }

  return items;
}

async function main() {
  console.log('Syncing orthorectified historical aerial WMTS layers from 15 Sinica servers...');
  const all = [];
  const regionCounts = {};

  for (const ep of ENDPOINTS) {
    try {
      const items = await fetchEndpoint(ep);
      items.sort((a, b) => a.year.localeCompare(b.year) || a.title.localeCompare(b.title));
      all.push(...items);
      regionCounts[ep.region] = items.length;
      console.log(`  [${ep.id}] ${ep.region}: ${items.length} layers`);
    } catch (err) {
      console.warn(`  [${ep.id}] failed: ${err.message}`);
    }
  }

  const output = {
    source: 'https://gis.sinica.edu.tw/',
    fetchedAt: new Date().toISOString(),
    totalCount: all.length,
    regionCounts,
    mosaics: all,
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(output, null, 2), 'utf8');
  const stat = await fs.stat(OUT_FILE);
  console.log(
    `Saved ${all.length} orthorectified layers to ${OUT_FILE} (${(stat.size / 1024).toFixed(1)} KB)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
