const DEFAULT_GRID_WIDTH = 128;
const DEFAULT_GRID_HEIGHT = 64;
const CANVAS_WIDTH = 1920;
const CANVAS_HEIGHT = 1080;
const CELL_SIZE = 15;

const state = {
  videoUrl: "",
  sourceName: "",
  frames: [],
  exportData: null,
  isPlaying: false,
  playbackStart: 0,
  playbackFrameStart: 0,
};

const els = {
  videoInput: document.querySelector("#videoInput"),
  fpsInput: document.querySelector("#fpsInput"),
  resolutionInput: document.querySelector("#resolutionInput"),
  fitModeInput: document.querySelector("#fitModeInput"),
  brightnessInput: document.querySelector("#brightnessInput"),
  contrastInput: document.querySelector("#contrastInput"),
  gammaInput: document.querySelector("#gammaInput"),
  radiusInput: document.querySelector("#radiusInput"),
  binaryInput: document.querySelector("#binaryInput"),
  processButton: document.querySelector("#processButton"),
  downloadButton: document.querySelector("#downloadButton"),
  downloadVideoButton: document.querySelector("#downloadVideoButton"),
  downloadAudioButton: document.querySelector("#downloadAudioButton"),
  copyButton: document.querySelector("#copyButton"),
  playButton: document.querySelector("#playButton"),
  frameSlider: document.querySelector("#frameSlider"),
  frameLabel: document.querySelector("#frameLabel"),
  progressBar: document.querySelector("#progressBar"),
  statusText: document.querySelector("#statusText"),
  outputText: document.querySelector("#outputText"),
  sourceVideo: document.querySelector("#sourceVideo"),
  sampleCanvas: document.querySelector("#sampleCanvas"),
  oledCanvas: document.querySelector("#oledCanvas"),
};

const sampleCtx = els.sampleCanvas.getContext("2d", { willReadFrequently: true });
const oledCtx = els.oledCanvas.getContext("2d");

drawEmptySimulator();

els.videoInput.addEventListener("change", handleVideoSelect);
els.processButton.addEventListener("click", processVideo);
els.downloadButton.addEventListener("click", downloadJson);
els.downloadVideoButton.addEventListener("click", downloadSimulatedVideo);
els.downloadAudioButton.addEventListener("click", downloadSynthesizedAudio);
els.copyButton.addEventListener("click", copyJson);
els.playButton.addEventListener("click", togglePlayback);
els.frameSlider.addEventListener("input", () => {
  stopPlayback();
  drawFrame(Number(els.frameSlider.value));
});
els.resolutionInput.addEventListener("change", () => {
  resetProcessedData();
  drawEmptySimulator();
  setStatus("解析度已變更，請重新開始轉換");
});
els.radiusInput.addEventListener("input", () => {
  if (state.frames.length > 0) {
    drawFrame(Number(els.frameSlider.value));
  } else {
    drawEmptySimulator();
  }
});

function resetProcessedData() {
  state.frames = [];
  state.exportData = null;
  els.downloadButton.disabled = true;
  els.downloadVideoButton.disabled = true;
  els.downloadAudioButton.disabled = true;
  els.copyButton.disabled = true;
  els.playButton.disabled = true;
  els.frameSlider.disabled = true;
  els.frameSlider.max = "0";
  els.frameSlider.value = "0";
  els.frameLabel.textContent = "Frame 0 / 0";
  els.outputText.value = "";
}

function getSelectedResolution() {
  const [width, height] = els.resolutionInput.value.split("x").map(Number);

  return {
    width: Number.isFinite(width) ? width : DEFAULT_GRID_WIDTH,
    height: Number.isFinite(height) ? height : DEFAULT_GRID_HEIGHT,
  };
}

function getGridLayout(gridWidth, gridHeight) {
  return {
    cellSize: CELL_SIZE,
    offsetX: (CANVAS_WIDTH - gridWidth * CELL_SIZE) / 2,
    offsetY: (CANVAS_HEIGHT - gridHeight * CELL_SIZE) / 2,
  };
}

function handleVideoSelect(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.videoUrl = URL.createObjectURL(file);
  state.sourceName = file.name;
  resetProcessedData();

  els.sourceVideo.src = state.videoUrl;
  els.sourceVideo.load();
  els.processButton.disabled = true;
  setProgress(0);
  setStatus("正在讀取影片資訊...");

  els.sourceVideo.addEventListener(
    "loadedmetadata",
    () => {
      const duration = formatDuration(els.sourceVideo.duration * 1000);
      setStatus(`已載入：${file.name}，長度 ${duration}`);
      els.processButton.disabled = false;
      drawEmptySimulator();
    },
    { once: true },
  );
}

async function processVideo() {
  if (!els.sourceVideo.src || !Number.isFinite(els.sourceVideo.duration)) return;

  stopPlayback();
  const fps = clamp(Number(els.fpsInput.value) || 12, 1, 30);
  const durationMs = els.sourceVideo.duration * 1000;
  const frameDurationMs = 1000 / fps;
  const frameCount = Math.max(1, Math.floor(durationMs / frameDurationMs) + 1);
  const options = getProcessingOptions();

  state.frames = [];
  state.exportData = null;
  els.processButton.disabled = true;
  els.downloadButton.disabled = true;
  els.downloadVideoButton.disabled = true;
  els.downloadAudioButton.disabled = true;
  els.copyButton.disabled = true;
  els.playButton.disabled = true;
  els.frameSlider.disabled = true;
  els.outputText.value = "";
  setProgress(0);

  for (let index = 0; index < frameCount; index += 1) {
    const timeMs = Math.min(index * frameDurationMs, durationMs);
    await seekVideo(timeMs / 1000);
    const pixels = sampleVideoFrame(options);
    const encoded = options.binaryMode ? encodeBinaryBitmap(pixels) : encodeRleBase64(pixels);

    state.frames.push({
      index,
      width: options.gridWidth,
      height: options.gridHeight,
      timeMs: Math.round(timeMs),
      timecode: formatTimecode(timeMs),
      durationMs: Math.round(frameDurationMs),
      encoding: encoded,
      pixels,
    });

    if (index === 0) drawFrame(0);
    if (index % 3 === 0 || index === frameCount - 1) {
      setProgress(((index + 1) / frameCount) * 100);
      setStatus(`轉換中：${index + 1} / ${frameCount} frames`);
      await nextFrame();
    }
  }

  state.exportData = buildExportData(fps, frameDurationMs, options);
  els.outputText.value = JSON.stringify(stripPixelBuffers(state.exportData), null, 2);

  els.frameSlider.max = String(Math.max(0, state.frames.length - 1));
  els.frameSlider.value = "0";
  els.frameSlider.disabled = state.frames.length === 0;
  els.playButton.disabled = state.frames.length === 0;
  els.downloadButton.disabled = false;
  els.downloadVideoButton.disabled = false;
  els.downloadAudioButton.disabled = false;
  els.copyButton.disabled = false;
  els.processButton.disabled = false;
  drawFrame(0);
  setProgress(100);
  setStatus(`完成：${state.frames.length} frames，格式 ${state.exportData.encoding.type}`);
}

function getProcessingOptions() {
  const resolution = getSelectedResolution();

  return {
    gridWidth: resolution.width,
    gridHeight: resolution.height,
    fitMode: els.fitModeInput.value,
    brightness: Number(els.brightnessInput.value),
    contrast: Number(els.contrastInput.value),
    gamma: Number(els.gammaInput.value),
    radiusMax: Number(els.radiusInput.value),
    binaryMode: els.binaryInput.checked,
  };
}

function sampleVideoFrame(options) {
  els.sampleCanvas.width = options.gridWidth;
  els.sampleCanvas.height = options.gridHeight;
  sampleCtx.save();
  sampleCtx.fillStyle = "#000";
  sampleCtx.fillRect(0, 0, options.gridWidth, options.gridHeight);

  const rect = getDrawRect(
    els.sourceVideo.videoWidth,
    els.sourceVideo.videoHeight,
    options.gridWidth,
    options.gridHeight,
    options.fitMode,
  );
  sampleCtx.drawImage(els.sourceVideo, rect.x, rect.y, rect.width, rect.height);
  sampleCtx.restore();

  const gridSize = options.gridWidth * options.gridHeight;
  const imageData = sampleCtx.getImageData(0, 0, options.gridWidth, options.gridHeight).data;
  const pixels = new Uint8Array(gridSize);

  for (let i = 0; i < gridSize; i += 1) {
    const offset = i * 4;
    const luma = (0.2126 * imageData[offset] + 0.7152 * imageData[offset + 1] + 0.0722 * imageData[offset + 2]) / 255;
    let value = (luma - 0.5) * options.contrast + 0.5;
    value = Math.pow(clamp(value * options.brightness, 0, 1), options.gamma);
    pixels[i] = options.binaryMode ? (value >= 0.45 ? 255 : 0) : Math.round(value * 255);
  }

  return pixels;
}

function getDrawRect(sourceWidth, sourceHeight, targetWidth, targetHeight, fitMode) {
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;
  const shouldCover = fitMode === "cover";
  const useWidth =
    (shouldCover && sourceRatio < targetRatio) || (!shouldCover && sourceRatio > targetRatio);

  if (useWidth) {
    const width = targetWidth;
    const height = targetWidth / sourceRatio;
    return {
      x: 0,
      y: (targetHeight - height) / 2,
      width,
      height,
    };
  }

  const height = targetHeight;
  const width = targetHeight * sourceRatio;
  return {
    x: (targetWidth - width) / 2,
    y: 0,
    width,
    height,
  };
}

function encodeRleBase64(pixels) {
  const bytes = [];
  let runValue = pixels[0];
  let runLength = 1;

  for (let i = 1; i < pixels.length; i += 1) {
    const value = pixels[i];
    if (value === runValue && runLength < 255) {
      runLength += 1;
    } else {
      bytes.push(runLength, runValue);
      runValue = value;
      runLength = 1;
    }
  }

  bytes.push(runLength, runValue);

  return {
    type: "u8-rle-base64",
    byteOrder: "row-major",
    data: bytesToBase64(Uint8Array.from(bytes)),
  };
}

function encodeBinaryBitmap(pixels) {
  const bytes = new Uint8Array(Math.ceil(pixels.length / 8));

  for (let i = 0; i < pixels.length; i += 1) {
    if (pixels[i] > 0) {
      bytes[Math.floor(i / 8)] |= 1 << (7 - (i % 8));
    }
  }

  return {
    type: "1bit-bitmap-base64",
    byteOrder: "row-major-msb-first",
    data: bytesToBase64(bytes),
  };
}

function buildExportData(fps, frameDurationMs, options) {
  return {
    version: 1,
    source: {
      fileName: state.sourceName,
      durationMs: Math.round(els.sourceVideo.duration * 1000),
      width: els.sourceVideo.videoWidth,
      height: els.sourceVideo.videoHeight,
    },
    simulator: {
      canvas: {
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        background: "#000000",
      },
      grid: {
        width: options.gridWidth,
        height: options.gridHeight,
        cellSize: CELL_SIZE,
        offsetX: getGridLayout(options.gridWidth, options.gridHeight).offsetX,
        offsetY: getGridLayout(options.gridWidth, options.gridHeight).offsetY,
        dotShape: "circle",
        radiusMax: options.radiusMax,
        color: "#74d7ff",
      },
    },
    sampling: {
      fps,
      frameDurationMs: Math.round(frameDurationMs),
      fitMode: options.fitMode,
      brightness: options.brightness,
      contrast: options.contrast,
      gamma: options.gamma,
      binaryMode: options.binaryMode,
    },
    encoding: {
      type: options.binaryMode ? "1bit-bitmap-base64" : "u8-rle-base64",
      width: options.gridWidth,
      height: options.gridHeight,
      byteOrder: options.binaryMode ? "row-major-msb-first" : "row-major",
      frameFields: ["index", "width", "height", "timeMs", "timecode", "durationMs", "encoding"],
    },
    frames: state.frames,
  };
}

function stripPixelBuffers(exportData) {
  return {
    ...exportData,
    frames: exportData.frames.map(({ pixels, ...frame }) => frame),
  };
}

function drawEmptySimulator() {
  const { width, height } = getSelectedResolution();
  const layout = getGridLayout(width, height);

  oledCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  oledCtx.fillStyle = "#000";
  oledCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawSubtleGrid(width, height, layout);
}

function drawFrame(index) {
  const frame = state.frames[index];
  if (!frame) {
    drawEmptySimulator();
    return;
  }

  const radiusMax = Number(els.radiusInput.value);
  const gridWidth = frame.width || state.exportData?.encoding?.width || DEFAULT_GRID_WIDTH;
  const gridHeight = frame.height || state.exportData?.encoding?.height || DEFAULT_GRID_HEIGHT;
  const layout = getGridLayout(gridWidth, gridHeight);
  oledCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  oledCtx.fillStyle = "#000";
  oledCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawSubtleGrid(gridWidth, gridHeight, layout);

  for (let row = 0; row < gridHeight; row += 1) {
    for (let col = 0; col < gridWidth; col += 1) {
      const value = frame.pixels[row * gridWidth + col] / 255;
      if (value <= 0.01) continue;

      const x = layout.offsetX + (col + 0.5) * layout.cellSize;
      const y = layout.offsetY + (row + 0.5) * layout.cellSize;
      const radius = Math.max(0.4, value * radiusMax);
      const alpha = clamp(value * 0.95, 0.05, 0.95);

      oledCtx.beginPath();
      oledCtx.fillStyle = `rgba(116, 215, 255, ${alpha})`;
      oledCtx.shadowColor = `rgba(116, 215, 255, ${alpha})`;
      oledCtx.shadowBlur = 7 * value;
      oledCtx.arc(x, y, radius, 0, Math.PI * 2);
      oledCtx.fill();
    }
  }

  oledCtx.shadowBlur = 0;
  els.frameSlider.value = String(index);
  els.frameLabel.textContent = `Frame ${index + 1} / ${state.frames.length} · ${frame.timecode}`;
}

function drawSubtleGrid(gridWidth, gridHeight, layout) {
  oledCtx.save();
  oledCtx.fillStyle = "rgba(116, 215, 255, 0.035)";
  for (let row = 0; row < gridHeight; row += 1) {
    for (let col = 0; col < gridWidth; col += 1) {
      oledCtx.beginPath();
      oledCtx.arc(
        layout.offsetX + (col + 0.5) * layout.cellSize,
        layout.offsetY + (row + 0.5) * layout.cellSize,
        1,
        0,
        Math.PI * 2,
      );
      oledCtx.fill();
    }
  }
  oledCtx.restore();
}

function togglePlayback() {
  if (state.isPlaying) {
    stopPlayback();
    return;
  }

  state.isPlaying = true;
  state.playbackStart = performance.now();
  state.playbackFrameStart = Number(els.frameSlider.value);
  els.playButton.textContent = "停止";
  requestAnimationFrame(playbackLoop);
}

function playbackLoop(now) {
  if (!state.isPlaying || state.frames.length === 0) return;

  const fps = Number(els.fpsInput.value) || 12;
  const elapsedFrames = Math.floor(((now - state.playbackStart) / 1000) * fps);
  const nextIndex = (state.playbackFrameStart + elapsedFrames) % state.frames.length;
  drawFrame(nextIndex);
  requestAnimationFrame(playbackLoop);
}

function stopPlayback() {
  state.isPlaying = false;
  els.playButton.textContent = "播放";
}

async function seekVideo(timeSeconds) {
  const video = els.sourceVideo;
  const target = Math.min(Math.max(timeSeconds, 0), video.duration || timeSeconds);

  if (Math.abs(video.currentTime - target) < 0.002 && video.readyState >= 2) {
    await nextFrame();
    return;
  }

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleError);
    };
    const handleSeeked = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error("影片 seek 失敗"));
    };
    video.addEventListener("seeked", handleSeeked, { once: true });
    video.addEventListener("error", handleError, { once: true });
    video.currentTime = target;
  });
}

function downloadJson() {
  if (!state.exportData) return;

  const json = JSON.stringify(stripPixelBuffers(state.exportData), null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const baseName = state.sourceName.replace(/\.[^.]+$/, "") || "oled-video";
  link.href = url;
  link.download = `${baseName}.oled.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadSimulatedVideo() {
  if (state.frames.length === 0) return;

  if (!("MediaRecorder" in window) || !els.oledCanvas.captureStream) {
    setStatus("此瀏覽器不支援 canvas 影片錄製，請改用新版 Chrome、Edge 或 Safari");
    return;
  }

  const mimeType = getSupportedMp4MimeType();
  if (!mimeType) {
    setStatus("此瀏覽器不支援直接輸出 MP4，請改用支援 MP4 MediaRecorder 的 Safari、Chrome 或 Edge");
    return;
  }

  stopPlayback();
  setRecordingControls(true);
  setProgress(0);

  const fps = clamp(Number(els.fpsInput.value) || 12, 1, 30);
  const frameDurationMs = 1000 / fps;
  const stream = els.oledCanvas.captureStream(fps);
  const [videoTrack] = stream.getVideoTracks();
  const chunks = [];

  try {
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 14_000_000,
    });

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });

    const stopped = new Promise((resolve, reject) => {
      recorder.addEventListener("stop", resolve, { once: true });
      recorder.addEventListener("error", () => reject(recorder.error), { once: true });
    });

    recorder.start();
    await nextFrame();

    for (let index = 0; index < state.frames.length; index += 1) {
      drawFrame(index);
      videoTrack?.requestFrame?.();
      setProgress(((index + 1) / state.frames.length) * 100);
      setStatus(`錄製模擬影片中：${index + 1} / ${state.frames.length} frames`);
      await wait(frameDurationMs);
    }

    recorder.stop();
    await stopped;

    const type = recorder.mimeType || mimeType;
    const blob = new Blob(chunks, { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const baseName = state.sourceName.replace(/\.[^.]+$/, "") || "oled-video";
    link.href = url;
    link.download = `${baseName}.oled-simulator.mp4`;
    link.click();
    URL.revokeObjectURL(url);

    setStatus(`已下載 MP4 模擬影片：${state.frames.length} frames`);
  } catch (error) {
    console.error(error);
    setStatus("MP4 錄製失敗，請換用支援 MP4 MediaRecorder 的瀏覽器再試一次");
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    setRecordingControls(false);
    setProgress(100);
    drawFrame(Number(els.frameSlider.value));
  }
}

function getSupportedMp4MimeType() {
  const mimeTypes = [
    "video/mp4;codecs=avc1.42E01E",
    "video/mp4;codecs=avc1.4D401F",
    "video/mp4;codecs=avc1.640028",
    "video/mp4;codecs=h264",
    "video/mp4",
  ];

  return mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function setRecordingControls(isRecording) {
  els.videoInput.disabled = isRecording;
  els.processButton.disabled = isRecording;
  els.downloadButton.disabled = isRecording;
  els.downloadVideoButton.disabled = isRecording;
  els.downloadAudioButton.disabled = isRecording;
  els.copyButton.disabled = isRecording;
  els.playButton.disabled = isRecording;
  els.frameSlider.disabled = isRecording;
}

async function downloadSynthesizedAudio() {
  if (state.frames.length === 0) return;

  stopPlayback();
  setRecordingControls(true);
  setProgress(0);
  setStatus("正在合成 OLED 聲音...");

  try {
    const sampleRate = 44100;
    const fps = state.exportData?.sampling?.fps || clamp(Number(els.fpsInput.value) || 12, 1, 30);
    const gridWidth = state.exportData?.encoding?.width || state.frames[0]?.width || DEFAULT_GRID_WIDTH;
    const gridHeight = state.exportData?.encoding?.height || state.frames[0]?.height || DEFAULT_GRID_HEIGHT;
    const samplesPerFrame = Math.max(1, Math.round(sampleRate / fps));
    const totalSamples = samplesPerFrame * state.frames.length;
    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);
    const phases = new Float32Array(gridHeight);
    const rowFrequencies = buildRowFrequencies(130, 6200, gridHeight);

    let previousPixels = null;
    for (let frameIndex = 0; frameIndex < state.frames.length; frameIndex += 1) {
      synthesizeFrameAudio({
        frameIndex,
        frame: state.frames[frameIndex],
        previousPixels,
        left,
        right,
        phases,
        rowFrequencies,
        gridWidth,
        gridHeight,
        sampleRate,
        samplesPerFrame,
      });
      previousPixels = state.frames[frameIndex].pixels;

      if (frameIndex % 4 === 0 || frameIndex === state.frames.length - 1) {
        setProgress(((frameIndex + 1) / state.frames.length) * 100);
        setStatus(`合成聲音中：${frameIndex + 1} / ${state.frames.length} frames`);
        await nextFrame();
      }
    }

    normalizeStereo(left, right, 0.92);

    const wav = encodeWavStereo(left, right, sampleRate);
    const blob = new Blob([wav], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const baseName = state.sourceName.replace(/\.[^.]+$/, "") || "oled-video";
    link.href = url;
    link.download = `${baseName}.oled-sound.wav`;
    link.click();
    URL.revokeObjectURL(url);

    setStatus(`已下載 OLED 聲音 WAV：${formatDuration((totalSamples / sampleRate) * 1000)}`);
  } catch (error) {
    console.error(error);
    setStatus("聲音合成失敗，請縮短影片或降低 FPS 後再試一次");
  } finally {
    setRecordingControls(false);
    setProgress(100);
  }
}

function synthesizeFrameAudio({
  frameIndex,
  frame,
  previousPixels,
  left,
  right,
  phases,
  rowFrequencies,
  gridWidth,
  gridHeight,
  sampleRate,
  samplesPerFrame,
}) {
  const frameStart = frameIndex * samplesPerFrame;
  const pixels = frame.pixels;

  for (let col = 0; col < gridWidth; col += 1) {
    const voices = getColumnVoices(pixels, col, gridWidth, gridHeight);
    if (voices.length === 0) continue;

    const columnStart = frameStart + Math.floor((col / gridWidth) * samplesPerFrame);
    const columnEnd = frameStart + Math.floor(((col + 1) / gridWidth) * samplesPerFrame);
    const columnSamples = Math.max(1, columnEnd - columnStart);
    const pan = col / (gridWidth - 1);
    const leftGain = Math.cos((pan * Math.PI) / 2);
    const rightGain = Math.sin((pan * Math.PI) / 2);

    for (let sample = columnStart; sample < columnEnd && sample < left.length; sample += 1) {
      const local = (sample - columnStart) / columnSamples;
      const envelope = Math.sin(local * Math.PI);
      let mono = 0;

      for (const voice of voices) {
        const phase = phases[voice.row];
        mono += Math.sin(phase) * voice.gain;
        phases[voice.row] = (phase + (Math.PI * 2 * rowFrequencies[voice.row]) / sampleRate) % (Math.PI * 2);
      }

      mono *= envelope * 0.055;
      left[sample] += mono * leftGain;
      right[sample] += mono * rightGain;
    }
  }

  if (previousPixels) {
    const diffEnergy = getFrameDifferenceEnergy(previousPixels, pixels);
    if (diffEnergy > 0.015) {
      const centroid = getFrameCentroid(pixels, gridWidth, gridHeight);
      addGlitchBurst(left, right, frameStart, sampleRate, diffEnergy, centroid.x, frameIndex);
    }
  }
}

function getColumnVoices(pixels, col, gridWidth, gridHeight) {
  const voices = [];

  for (let row = 0; row < gridHeight; row += 1) {
    const brightness = pixels[row * gridWidth + col] / 255;
    if (brightness < 0.08) continue;

    voices.push({
      row,
      gain: Math.pow(brightness, 1.55),
    });
  }

  voices.sort((a, b) => b.gain - a.gain);
  return voices.slice(0, 10);
}

function buildRowFrequencies(lowFrequency, highFrequency, gridHeight) {
  const frequencies = new Float32Array(gridHeight);
  const ratio = highFrequency / lowFrequency;

  for (let row = 0; row < gridHeight; row += 1) {
    const normalized = 1 - row / (gridHeight - 1);
    frequencies[row] = lowFrequency * Math.pow(ratio, normalized);
  }

  return frequencies;
}

function getFrameDifferenceEnergy(previousPixels, pixels) {
  let total = 0;

  for (let i = 0; i < pixels.length; i += 1) {
    total += Math.abs(pixels[i] - previousPixels[i]);
  }

  return total / (pixels.length * 255);
}

function getFrameCentroid(pixels, gridWidth, gridHeight) {
  let total = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (let row = 0; row < gridHeight; row += 1) {
    for (let col = 0; col < gridWidth; col += 1) {
      const value = pixels[row * gridWidth + col] / 255;
      total += value;
      weightedX += col * value;
      weightedY += row * value;
    }
  }

  if (total === 0) return { x: 0.5, y: 0.5 };
  return {
    x: weightedX / total / (gridWidth - 1),
    y: weightedY / total / (gridHeight - 1),
  };
}

function addGlitchBurst(left, right, startSample, sampleRate, energy, pan, seed) {
  const burstSamples = Math.min(Math.round(sampleRate * 0.026), left.length - startSample);
  const leftGain = Math.cos((pan * Math.PI) / 2);
  const rightGain = Math.sin((pan * Math.PI) / 2);
  const amplitude = clamp(energy * 1.9, 0, 0.42);

  for (let i = 0; i < burstSamples; i += 1) {
    const sampleIndex = startSample + i;
    const envelope = Math.pow(1 - i / burstSamples, 2);
    const noise = seededNoise(seed, i);
    const click = Math.sin((Math.PI * 2 * 1900 * i) / sampleRate);
    const value = (noise * 0.72 + click * 0.28) * envelope * amplitude;
    left[sampleIndex] += value * leftGain;
    right[sampleIndex] += value * rightGain;
  }
}

function seededNoise(seed, index) {
  const value = Math.sin((seed + 1) * 12.9898 + (index + 1) * 78.233) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
}

function normalizeStereo(left, right, targetPeak) {
  let peak = 0;

  for (let i = 0; i < left.length; i += 1) {
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }

  if (peak === 0) return;

  const gain = targetPeak / peak;
  for (let i = 0; i < left.length; i += 1) {
    left[i] *= gain;
    right[i] *= gain;
  }
}

function encodeWavStereo(left, right, sampleRate) {
  const bytesPerSample = 2;
  const channelCount = 2;
  const frameCount = left.length;
  const dataSize = frameCount * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i += 1) {
    view.setInt16(offset, floatToInt16(left[i]), true);
    offset += 2;
    view.setInt16(offset, floatToInt16(right[i]), true);
    offset += 2;
  }

  return buffer;
}

function floatToInt16(value) {
  const clamped = clamp(value, -1, 1);
  return clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

async function copyJson() {
  if (!els.outputText.value) return;
  await navigator.clipboard.writeText(els.outputText.value);
  setStatus("已複製 JSON 到剪貼簿");
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function formatTimecode(ms) {
  const totalMs = Math.round(ms);
  const milliseconds = String(totalMs % 1000).padStart(3, "0");
  const totalSeconds = Math.floor(totalMs / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, "0");
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}.${milliseconds}`;
}

function formatDuration(ms) {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function setProgress(percent) {
  els.progressBar.style.width = `${clamp(percent, 0, 100)}%`;
}

function setStatus(message) {
  els.statusText.textContent = message;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
