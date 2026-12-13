import { describe, expect, it } from 'vitest';
import { buildOverlayUrl, buildSinicaViewerUrl, buildThumbUrl } from './iiif';

describe('IIIF URL builders', () => {
  const sample = { client: 'ser-59-020', image: '056' };

  it('builds 260px cropped thumbnail URL', () => {
    expect(buildThumbUrl(sample)).toBe(
      'https://iiif2.rchss.sinica.edu.tw/loris/aerialphoto/ser-59-020/ser-59-020-056.jp2/pct:4.5,4.5,91,91/260,/0/default.jpg'
    );
  });

  it('supports toggling full vs border-cropped overlay URL', () => {
    expect(buildOverlayUrl(sample, 2074, true)).toContain('/pct:4.5,4.5,91,91/2074,/0/default.jpg');
    expect(buildOverlayUrl(sample, 1037, false)).toContain('/full/1037,/0/default.jpg');
  });

  it('builds official Academia Sinica IIIF item viewer link', () => {
    expect(buildSinicaViewerUrl(sample)).toBe(
      'https://iiif2.rchss.sinica.edu.tw/aerialphoto/item.php?d=ser-59-020&f=ser-59-020-056.sid'
    );
  });
});
