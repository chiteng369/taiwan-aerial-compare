import type { LngLat, ModernBasemapId } from '../types/aerial';

export interface ModernBasemapConfig {
  id: ModernBasemapId;
  name: string;
  shortName: string;
  description: string;
  tiles: string[];
  attribution: string;
  maxzoom: number;
}

export const GOOGLE_SAT_PURE_TILES = [
  'https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
  'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
  'https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
  'https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
];

export const MODERN_BASEMAPS: ModernBasemapConfig[] = [
  {
    id: 'nlsc-hybrid',
    name: '國土測繪中心 正射混合圖（含中文路名）',
    shortName: 'NLSC 混合',
    description:
      '內政部國土測繪中心臺灣官方高解析航測正射影像疊加現代中文路名與地標（政府開放資料，公開服務推薦）',
    tiles: [
      'https://wmts.nlsc.gov.tw/wmts/PHOTO_MIX/default/GoogleMapsCompatible/{z}/{y}/{x}',
    ],
    attribution: '© 內政部國土測繪中心 (NLSC)',
    maxzoom: 19,
  },
  {
    id: 'nlsc-ortho',
    name: '國土測繪中心 純正射影像（無文字）',
    shortName: 'NLSC 正射',
    description: '內政部國土測繪中心純淨高解析航測正射影像，無文字路網干擾',
    tiles: [
      'https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/{z}/{y}/{x}',
    ],
    attribution: '© 內政部國土測繪中心 (NLSC)',
    maxzoom: 19,
  },
  {
    id: 'esri-sat',
    name: 'Esri World Imagery',
    shortName: 'Esri 衛星',
    description: 'Esri 全球高解析衛星影像圖磚',
    tiles: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ],
    attribution: '© Esri, Maxar, Earthstar Geographics',
    maxzoom: 19,
  },
  {
    id: 'google-hybrid',
    name: 'Google 衛星混合圖（研究對照參考）',
    shortName: 'Google 混合',
    description: 'Google 衛星空拍疊加現代道路與地標（僅供個人研究對照參考）',
    tiles: [
      'https://mt0.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=zh-TW',
      'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=zh-TW',
      'https://mt2.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=zh-TW',
      'https://mt3.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&hl=zh-TW',
    ],
    attribution: '© Google Maps',
    maxzoom: 20,
  },
];

export interface QuickLandmark {
  name: string;
  subtitle: string;
  center: LngLat;
  zoom: number;
  county?: string;
}

export const QUICK_LANDMARKS: QuickLandmark[] = [
  { name: '臺北萬華・中正', subtitle: '1947 戰後臺北城', center: [121.521, 25.034], zoom: 13.0, county: '臺北市' },
  { name: '新北淡水・八里', subtitle: '河口地貌變遷', center: [121.44, 25.17], zoom: 12.5, county: '新北市' },
  { name: '花蓮瑞穗・縱谷', subtitle: '578 張全臺最多', center: [121.47, 23.51], zoom: 12, county: '花蓮縣' },
  { name: '澎湖馬公・跨海', subtitle: '229 張離島空拍', center: [119.57, 23.57], zoom: 12, county: '澎湖縣' },
  { name: '高雄港・左營', subtitle: '265 張港都變遷', center: [120.28, 22.63], zoom: 12, county: '高雄市' },
  { name: '臺南安平・七股', subtitle: '219 張海岸演變', center: [120.16, 23.02], zoom: 12, county: '臺南市' },
  { name: '南投日月潭・埔里', subtitle: '304 張山林水庫', center: [120.92, 23.86], zoom: 12, county: '南投縣' },
  { name: '屏東東港・恆春', subtitle: '324 張南國海岸', center: [120.45, 22.46], zoom: 11.8, county: '屏東縣' },
];

/** Color palette by decade/year for footprint polygons */
export function getYearColor(year: string): string {
  const y = Number(year);
  if (y <= 1947) return '#f59e0b'; // amber-500
  if (y <= 1949) return '#fb923c'; // orange-400
  if (y <= 1952) return '#38bdf8'; // sky-400
  if (y <= 1957) return '#34d399'; // emerald-400
  if (y <= 1966) return '#a78bfa'; // violet-400
  return '#f472b6'; // pink-400 (1969-1970)
}
