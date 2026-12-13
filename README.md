# 臺灣古今航照捲簾比對系統（Taiwan Aerial Compare）

純前端靜態 WebGIS 應用程式，整合**中央研究院人社中心 GIS 專題中心**全臺 15 區 **99 組已正射歷史空照（1943–2017）** 與 **3,707 張早期舊航照原始掃描底片（1947–1970）**，並與**內政部國土測繪中心（NLSC）正射混合圖**進行 60fps 左右拖曳捲簾比對。

## 主要功能
- **99 組全臺正射歷史航照（零偏差・免校正）**：涵蓋全臺 15 縣市區域（1943–2017），移動地圖即自動篩出該地可用年份時間軸，支援鍵盤 `[` / `]` 原地穿梭年代。
- **3,707 張早期舊航照快速查閱**：內建預建空間索引，支援縣市／鄉鎮／年份多維篩選、地名定位、點地查圖（Point-in-Polygon）、同航線連拍膠捲列與統計總覽。
- **互動式精細對位校正模式**：提供一鍵瀏覽器自動方位偵測（Auto-Align）、4 象限方位快選、兩點地標對齊（GCP）、地圖 6 把手直接拖曳（4 角點透視拉伸＋中央平移＋360° 旋轉）、同任務批次套用校正與 JSON 匯出／匯入。
- **多模式捲簾與底圖切換**：支援左右捲簾、上下捲簾與透明度疊合，內建 **NLSC 正射混合圖（含中文路名，預設）**、NLSC 純正射、Esri 衛星與 Google 混合圖切換。

## 本機開發指令
```bash
npm install
npm run dev        # 啟動本機開發伺服器 (http://localhost:5173)
npm test           # 執行 Vitest 單元測試
npm run build      # TypeScript 檢查與 Vite 靜態建置 (輸出至 dist/)
npm run preview    # 預覽 dist/ 生產環境成品
npm run sync-data    # 重新同步中研院 3,707 筆舊航照索引
npm run sync-mosaics # 重新同步中研院 99 組正射歷史航照索引
```

## 部署至 Cloudflare Pages（免費無限流量，推薦）
1. 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
2. 選擇此 GitHub Repository（`taiwan-aerial-compare`），設定如下：
   - **Framework preset**：`Vite`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
3. 點擊 **Save and Deploy**，約 1 分鐘即可取得免費全球 CDN + HTTPS 網址（`https://taiwan-aerial-compare.pages.dev`），之後每次 `git push` 自動重新部署。

> 亦內建 `.github/workflows/deploy.yml`，可同時於 GitHub Repository 的 **Settings → Pages → Source: GitHub Actions** 一鍵啟用 GitHub Pages。

## 圖資來源與授權聲明
- **歷史舊航照與正射歷史空照 WMTS / IIIF**：中央研究院人文社會科學研究中心地理資訊科學研究專題中心（原經濟部礦務局典藏、工研院能資所／綠能所移交），僅供學術研究、教育與非商業用途使用。
- **現代正射影像圖（`PHOTO_MIX` / `PHOTO2`）**：內政部國土測繪中心（NLSC）臺灣通用版電子地圖開放資料。
- **地名定位服務**：OpenStreetMap Nominatim。
