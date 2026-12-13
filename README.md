# 臺灣古今航照捲簾比對系統（Taiwan Aerial Compare）

> ### 🚀 免安裝、免部署、免註冊！點下方網址直接開啟使用
> 👉 **立即線上體驗：[https://chiteng369.github.io/taiwan-aerial-compare/](https://chiteng369.github.io/taiwan-aerial-compare/)**
>
> 直接於電腦或手機瀏覽器開啟即可使用，無需下載程式或自行架設伺服器！

---

純前端 WebGIS 應用程式，整合**中央研究院人社中心 GIS 專題中心**全臺 15 區 **99 組已正射歷史空照（1943–2017）** 與 **3,707 張早期舊航照原始掃描底片（1947–1970，預設超清 4K 載入）**，並與**內政部國土測繪中心（NLSC）正射混合圖（含中文路名）**進行 60fps 左右拖曳捲簾比對。

## 主要功能
- **99 組全臺正射歷史航照（零偏差・免校正）**：涵蓋全臺 15 縣市區域（1943–2017），移動地圖即自動篩出該地可用年份時間軸，支援鍵盤 `[` / `]` 原地穿梭年代。
- **3,707 張早期舊航照快速查閱（預設 4K 超清畫質）**：內建預建空間索引，支援縣市／鄉鎮／年份多維篩選、地名定位、點地查圖（Point-in-Polygon）、同航線連拍膠捲列與統計總覽。
- **互動式精細對位校正模式**：提供一鍵瀏覽器自動方位偵測（Auto-Align）、4 象限方位快選、兩點地標對齊（GCP）、地圖 6 把手直接拖曳（4 角點透視拉伸＋中央平移＋360° 旋轉）、同任務批次套用校正與 JSON 匯出／匯入。
- **多模式捲簾與底圖切換**：支援左右捲簾、上下捲簾與透明度疊合，內建 **NLSC 正射混合圖（含中文路名，預設）**、NLSC 純正射、Esri 衛星與 Google 混合圖切換。

## 圖資來源與授權聲明
- **歷史舊航照與正射歷史空照 WMTS / IIIF**：中央研究院人文社會科學研究中心地理資訊科學研究專題中心（原經濟部礦務局典藏、工研院能資所／綠能所移交），僅供學術研究、教育與非商業用途使用。
- **現代正射影像圖（`PHOTO_MIX` / `PHOTO2`）**：內政部國土測繪中心（NLSC）臺灣通用版電子地圖開放資料。
- **地名定位服務**：OpenStreetMap Nominatim。

---

## 開發者選配：本機開發與自行部署
一般使用者無需進行以下步驟，直接點擊上方公開網址即可使用。

```bash
npm install
npm run dev          # 啟動本機開發伺服器 (http://localhost:5173)
npm test             # 執行 Vitest 單元測試
npm run build        # TypeScript 檢查與 Vite 靜態建置 (輸出至 dist/)
npm run preview      # 預覽 dist/ 生產環境成品
npm run sync-data    # 重新同步中研院 3,707 筆舊航照索引
npm run sync-mosaics # 重新同步中研院 99 組正射歷史航照索引
```

若欲自行鏡像部署至 **Cloudflare Pages**（免費無限流量）：連結此 GitHub Repository，設定 Framework preset 為 `Vite`、Build command 為 `npm run build`、Output directory 為 `dist` 即可。
