# 0.95 OLED 影片編碼器

這是一個本地瀏覽器工具，用來把影片轉成 `128x64` 或 `96x64` 的 OLED 視覺編碼，並用 `1920x1080` 黑底圓點畫面預覽。

## 使用方式

直接開啟 `index.html`，或在專案資料夾啟動一個簡單的本地伺服器：

```bash
python3 -m http.server 5173
```

然後到 `http://localhost:5173`。

## 部署到 GitHub Pages

這是純前端工具，上傳到 GitHub 後可以直接用 GitHub Pages 發佈：

1. 到 GitHub 建立一個新的空 repository。
2. 將本機專案 push 到該 repository。
3. 在 repository 的 `Settings` -> `Pages` 中，將 `Source` 設為 `Deploy from a branch`。
4. 選擇 `main` 分支與 `/ (root)`，儲存後等待 GitHub Pages 產生網址。

部署完成後，手機或平板可以直接用瀏覽器開啟 GitHub Pages 網址使用。

轉換完成後可以下載三種檔案：

- `下載 JSON`：含時間碼與每一幀 OLED 編碼
- `下載 MP4 模擬影片`：把 1920x1080 的圓點 OLED 預覽錄成 `.mp4`
- `下載聲音 WAV`：把每一幀 OLED 編碼逐幀轉成資料聲音 `.wav`

模擬影片使用瀏覽器的 `MediaRecorder` 產生，錄製耗時會接近原本影片長度。工具會輸出真正的 `.mp4`，不會退回 `.webm`。如果某個瀏覽器不支援直接錄成 MP4，建議改用支援 MP4 MediaRecorder 的 Safari、Chrome 或 Edge。瀏覽器端目前沒有可靠的原生 MOV 封裝，因此此工具先以 MP4 為主要輸出格式。

聲音輸出使用掃描式合成：

- 每一幀會依 FPS 對應成一小段聲音
- `x` 軸由左到右掃描成時間
- `y` 軸對應音高，越上方頻率越高
- 亮度對應音量
- 幀與幀之間的變化量會產生短促 glitch / noise

## 輸出格式

下載的 JSON 會包含：

- `source`：原始影片檔名、長度、解析度
- `simulator`：1920x1080 模擬器參數、OLED 網格解析度、圓點大小
- `sampling`：FPS、取景模式、亮度、對比、Gamma
- `encoding`：畫面編碼格式
- `frames`：每一幀的時間與畫面資料

每一幀格式類似：

```json
{
  "index": 0,
  "timeMs": 0,
  "timecode": "00:00:00.000",
  "durationMs": 83,
  "encoding": {
    "type": "u8-rle-base64",
    "byteOrder": "row-major",
    "data": "..."
  }
}
```

## 編碼

預設使用 `u8-rle-base64`：

- 畫面可選 `128x64` 或 `96x64`
- 每個亮度值是 `0-255`
- 依 row-major 順序排列
- RLE 每組 2 bytes：`runLength, value`
- 最後用 base64 存入 JSON

如果勾選「輸出單色 OLED 位元圖」，則使用 `1bit-bitmap-base64`：

- 每個像素只有亮或暗
- 每 8 個像素打包成 1 byte
- bit 順序是 MSB first
- 適合之後接近真實單色 OLED 的播放邏輯
