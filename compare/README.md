# 四圖重建比較

[開啟互動頁](index.html) · [原始構想與可行性評估](https://github.com/cclion61-droid/ellipse-sinogram-explorer/issues/1) · [全部誤差 CSV](data/metrics.csv) · [圖庫摘要](data/summary.json)

中央固定比較原始圖形、SLSQP 凸片聯集、TV 門檻化與 DART reference。右欄選擇圖形種類、具體形狀、角度數、探測間距 Δs、角度配置與噪音。畫面直接讀取保存的實驗結果，不在瀏覽器重新求解。

## 圖庫與操作

資料集定義 112 個案例：8 類各 8 個主形狀，加上 40 個掃描變體與 8 個噪音變體。實際完成數以 [manifest.json](data/manifest.json) 的 `complete_cases` 與逐例狀態為準。

- 預設案例 `angled_L_05__base` 對應提出此頁構想時使用的四圖比較。
- 每類只有指定代表形狀提供多種掃描條件。形狀選單標示「多掃描條件」；僅有基準條件的形狀提供切換至同類代表的按鈕。
- 選單依實際案例連動，不假設圖形、角度與間距是完整笛卡兒積，也不替缺少的組合插值、補圖或沿用近似設定。
- 角度數不等於角度配置。標準 8 方向與錯開座標軸的 8 方向分開；精確法向量、探測位置及輸入 SHA-256 在每例 JSON 中保存。
- 四圖固定使用 `[-1.02, 1.02]²` 的等比例座標。SVG 由 GeoJSON 的原始多邊形聯集產生，保留分離部分與孔洞；像素方法保持像素邊界，沒有平滑成向量近似。
- 真值輪廓虛線僅供觀察，切換不改變求解結果。前後按鈕遍歷完整圖庫；網址的 `?case=案例ID` 可分享同一案例。
- 桌機控制欄在右側；窄螢幕改到上方。表單、按鈕、說明摺疊區均可使用鍵盤操作。

## 指標與比較範圍

相對對稱差面積（百分比）定義為：

```text
100 × area(reconstruction △ truth) / area(truth)
```

它同時計入漏掉與多出的區域，可以超過 100%。這是 GEOS 雙精度浮點幾何計算的點估計，不是兩個總面積的相對差，也不是只由量測推得的保證界。

Hausdorff 比較完整聯集邊界。邊界以間距 0.0005 取樣，保存下估與加入取樣餘量的上估；頁面稱為「浮點取樣包圍」。GEOS 浮點運算沒有提供嚴格區間算術證書。空邊界的距離沒有定義，JSON 的 `null` 顯示「未定義」，不當作 0。

各方法共享同一份原始量測 G。真值只在求解輸出保存後用於評分；方法的模型、先驗、初始化、選模與搜尋預算不同，不能當成等成本比較或一般方法排名。角度數與探測密度變體仍受固定幾何工作上限限制，資訊量與可完成的搜尋量有所耦合。高誤差與失敗結果完整保留。

## 實驗來源

頁面的「已完成」指預定運算結束，不表示收斂或全域最優；112 個 TV 輸出均保留固定迭代上限的結果。

本頁資料來自研究工作區，而非早期網站的包絡法比較頁：

- 原始資料與 SLSQP 結果：`output/convex_vertical_gallery_20261104/`。重用全部 112 例 SLSQP，以及原本已完成的 16 × 2 例 TV／DART。
- 補算資料：`output/static_comparison_20261104/`。其餘 96 × 2 例 TV／DART 沿用凍結的比較協定，所有新擬合輸出先保存、凍結，再開啟真值評分。
- 補算入口：研究工作區執行 `python scripts/run_static_comparison_20261104.py all --jobs 2`。展示 metadata 由 `scripts/finalize_static_comparison_metadata_20261104.py` 依實際法向量整理；不修改求解器、原始量測或重建結果。
- 原始與補算 protocol 雜湊、輸入雜湊、幾何雜湊及重用標記保存在每例 JSON。研究工作區路徑用於追溯，不表示此靜態網站已包含完整 Python 求解環境。

TV 使用 128 × 128 網格，λ 候選為 `1e-5, 1e-4, 1e-3, 1e-2`，門檻候選為 `0.3, 0.5, 0.7`，訓練 2000 輪、完整 G 重擬合 4000 輪。DART reference 使用相同網格，固定機率候選 `0.5, 0.85, 0.99`、外迭代檢查點 `20, 40, 80`、固定種子 `20261103`；ReferenceSART 中間值不做 clipping。兩方法以 `j % 5 == 2` 的保留射線及二值驗證 MSE 選模，再用完整 G 重擬合。每例 `selected` 保存實際選定設定。

## 靜態部署與可行性

此方案只需 GitHub Pages 提供 HTML、CSS、JavaScript 與 JSON。首頁先讀小型 manifest，選定案例時才載入該例幾何與指標；讀過的案例留在瀏覽器記憶體快取。SVG 繪圖不需要重新做 SLSQP、TV 或 DART，因此追加大量離線實驗不會讓每次切換等待求解。

完整參數空間的計算仍需要離線批次工作；把 Python 程式放進 GitHub repository，並不等於 GitHub Pages 能在伺服器執行它。若未來需要任意連續參數或上傳新量測，需另外設計受控計算服務，或獨立驗證瀏覽器移植。本版先完成已有案例的靜態互動比較。

本機請在網站根目錄啟動 HTTP 伺服器，再開啟 `/compare/`，例如：

```bash
python -m http.server 4173
```

直接以 `file://` 開啟 HTML 可能受到瀏覽器 `fetch` 限制。

## 資料結構

`data/manifest.json` 保存版本、指標定義、完成數與案例索引。每筆索引含 `case, shape_id, family, label, n_views, n_detectors, detector_spacing, scanner, eta, angle_config, input_sha256, url, status`。

`data/cases/<case>.json` 保存：

- `truth.geometry`：GeoJSON `Polygon` 或 `MultiPolygon`。
- `methods.slsqp`、`methods.tv`、`methods.dart`：幾何、面積百分比、Hausdorff 下估／上估、MSE、耗時、來源雜湊與狀態；`slsqp.pieces` 是片數，不是幾何陣列。
- `measurement`：實際法向量、探測位置、間距、重建視窗與輸入雜湊。
- `provenance`：來源與求解、凍結、事後評分紀錄。

前端要求案例 ID 與選單組合唯一，並核對方法、案例與量測的輸入雜湊；不同輸入不得混在同一組四圖中。讀取失敗會清空舊結果並提供重試，避免新參數顯示舊圖。
