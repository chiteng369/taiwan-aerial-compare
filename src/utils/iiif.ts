import type { AerialPhotoRecord, ImageQualityTier } from '../types/aerial';

const IIIF_BASE = 'https://iiif2.rchss.sinica.edu.tw/loris/aerialphoto';
const VIEWER_BASE = 'https://iiif2.rchss.sinica.edu.tw/aerialphoto/item.php';

/**
 * Build IIIF Image API 2.0 URL for an Academia Sinica historical aerial photo.
 * - cropBorder = true trims `cropPct`% black scan margin on each side via `pct:p,p,100-2p,100-2p`.
 */
export function buildIiifImageUrl(
  photo: Pick<AerialPhotoRecord, 'client' | 'image'>,
  width: number,
  cropBorder = true,
  cropPct = 4.5
): string {
  const clamped = Math.max(0, Math.min(14, Number(cropPct.toFixed(1))));
  const span = Number((100 - clamped * 2).toFixed(1));
  const region =
    cropBorder && clamped > 0 ? `pct:${clamped},${clamped},${span},${span}` : 'full';
  const c = encodeURIComponent(photo.client);
  const img = encodeURIComponent(photo.image);
  return `${IIIF_BASE}/${c}/${c}-${img}.jp2/${region}/${width},/0/default.jpg`;
}

export function buildThumbUrl(
  photo: Pick<AerialPhotoRecord, 'client' | 'image'>
): string {
  return buildIiifImageUrl(photo, 260, true, 4.5);
}

export function buildOverlayUrl(
  photo: Pick<AerialPhotoRecord, 'client' | 'image'>,
  tier: ImageQualityTier,
  cropBorder: boolean,
  cropPct = 4.5
): string {
  return buildIiifImageUrl(photo, tier, cropBorder, cropPct);
}

export function buildSinicaViewerUrl(
  photo: Pick<AerialPhotoRecord, 'client' | 'image'>
): string {
  const c = encodeURIComponent(photo.client);
  const f = encodeURIComponent(`${photo.client}-${photo.image}.sid`);
  return `${VIEWER_BASE}?d=${c}&f=${f}`;
}
