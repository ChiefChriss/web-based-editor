"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload, Download, RefreshCw, Settings, Scan, Loader2, SlidersHorizontal,
  Zap, AlertTriangle, Monitor, Palette, ChevronDown, Type
} from "lucide-react";
import { toJpeg } from "html-to-image";
import { cn } from "@/lib/utils";
import { useDetection, DetectionResult } from "@/hooks/useDetection";
import ErrorWindow, { ErrorWindowData } from "@/components/ErrorWindow";

// ─── Constants ────────────────────────────────────────────────────────────────

const COLS = 4;
const ROWS = 3;
const TOTAL_TILES = COLS * ROWS;

const ERROR_MESSAGES = [
  "FATAL: Memory corruption detected at 0x{HEX}. Process terminated.",
  "YOLOv8 inference exceeded confidence threshold. Halting.",
  "EXCEPTION: Stack overflow in render_pipeline.dll at 0x{HEX}",
  "CRITICAL: Neural network destabilized. Loss = {N}",
  "KERNEL_DATA_INPAGE_ERROR (0x0000007A) — reboot required.",
  "VIRUS DETECTED: joiner.exe has been corrupted. Quarantined.",
  "DISK ERROR: Cannot read sector {N}. Data loss imminent.",
  "SEGFAULT: Access violation at 0x{HEX}. Core dumped.",
  "WARNING: GPU memory exhausted. Falling back to CPU.",
  "ERROR 0x{HEX}: Image decoder returned NULL pointer.",
  "MODEL_INFERENCE.EXE has stopped working.",
  "BSOD: IRQL_NOT_LESS_OR_EQUAL — contact administrator.",
  "tensor shape mismatch: expected [1,3,640,640] got [1,3,{N},{N}]",
];

// ─── Types ────────────────────────────────────────────────────────────────────

interface TileConfig {
  rot: number;
  dx: number;
  dy: number;
  scale: number;
  zIndex: number;
  bgPosX: number;
  bgPosY: number;
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

function randomHex() {
  return Math.floor(Math.random() * 0xffffff).toString(16).toUpperCase().padStart(6, "0");
}
function randomNum() {
  return String(Math.floor(Math.random() * 9999));
}
function randomErrorMessage() {
  const msg = ERROR_MESSAGES[Math.floor(Math.random() * ERROR_MESSAGES.length)];
  return msg.replace("{HEX}", randomHex()).replace("{N}", randomNum());
}

function sortPixels(imageData: ImageData, threshold: number): void {
  const { data, width, height } = imageData;

  for (let x = 0; x < width; x++) {
    let segStart = -1;

    const flush = (end: number) => {
      if (segStart === -1) return;
      const pixels: [number, number, number, number][] = [];
      for (let y = segStart; y < end; y++) {
        const i = (y * width + x) * 4;
        pixels.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
      }
      pixels.sort(
        (a, b) =>
          0.299 * b[0] + 0.587 * b[1] + 0.114 * b[2] -
          (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2])
      );
      for (let j = 0; j < pixels.length; j++) {
        const i = ((segStart + j) * width + x) * 4;
        [data[i], data[i + 1], data[i + 2], data[i + 3]] = pixels[j];
      }
      segStart = -1;
    };

    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum > threshold && segStart === -1) segStart = y;
      else if (lum <= threshold && segStart !== -1) flush(y);
    }
    flush(height);
  }
}

async function processImageCanvas(
  src: string,
  threshold: number,
  chromatic: boolean
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 900;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w > MAX || h > MAX) {
        const s = MAX / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);

      if (threshold > 0) {
        const id = ctx.getImageData(0, 0, w, h);
        sortPixels(id, threshold);
        ctx.putImageData(id, 0, 0);
      }

      if (chromatic) {
        const id = ctx.getImageData(0, 0, w, h);
        const { data } = id;
        const copy = new Uint8ClampedArray(data);
        const shift = 3;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            const rX = Math.max(0, x - shift);
            const bX = Math.min(w - 1, x + shift);
            data[i] = copy[(y * w + rX) * 4];
            data[i + 2] = copy[(y * w + bX) * 4 + 2];
          }
        }
        ctx.putImageData(id, 0, 0);
      }

      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = reject;
    img.src = src;
  });
}

async function generateAsciiString(src: string, sx: number, sy: number, sw: number, sh: number, cw: number, ch: number) {
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d")!;
      
      // Draw scaled ideally as shown in DOM
      ctx.drawImage(img, 0, 0, cw, ch);
      
      const imgData = ctx.getImageData(sx, sy, sw, sh);
      const data = imgData.data;

      const chars = ['@', '%', '#', '*', '+', '=', '-', ':', '.', ' '];
      const blockSize = 6; // Fixed size per character
      let str = "";

      for (let y = 0; y < sh; y += blockSize) {
        for (let x = 0; x < sw; x += blockSize) {
          let rSum = 0, gSum = 0, bSum = 0;
          let pixelCount = 0;

          for(let by = 0; by < blockSize && (y + by) < sh; by++) {
            for(let bx = 0; bx < blockSize && (x + bx) < sw; bx++) {
              const i = ((y + by) * sw + (x + bx)) * 4;
              rSum += data[i];
              gSum += data[i+1];
              bSum += data[i+2];
              pixelCount++;
            }
          }

          let Y = 0;
          if (pixelCount > 0) {
            Y = (0.299 * (rSum / pixelCount)) + 0.587 * (gSum / pixelCount) + 0.114 * (bSum / pixelCount);
          }
          const idx = Math.floor((Y / 255) * (chars.length - 1));
          str += chars[Math.min(chars.length - 1, Math.max(0, idx))];
        }
        str += "\n";
      }
      resolve(str);
    };
    img.onerror = reject;
    img.src = src;
  });
}

// ─── Accordion Component ──────────────────────────────────────────────────────

function Accordion({ title, icon: Icon, defaultOpen = false, children }: { title: string, icon?: any, defaultOpen?: boolean, children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-neutral-800 rounded-lg overflow-hidden bg-neutral-900/40">
      <button 
        onClick={() => setIsOpen(!isOpen)} 
        className="w-full flex items-center justify-between p-3 bg-neutral-800/40 hover:bg-neutral-800/80 transition-colors"
      >
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-neutral-400 uppercase">
          {Icon && <Icon className="w-4 h-4 text-indigo-400" />}
          {title}
        </div>
        <ChevronDown className={cn("w-4 h-4 text-neutral-500 transition-transform", isOpen ? "rotate-180" : "")} />
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="p-4 space-y-4 border-t border-neutral-800 bg-neutral-900/20">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Desktop Icon ─────────────────────────────────────────────────────────────

function DesktopIcon({ emoji, label }: { emoji: string; label: string }) {
  return (
    <motion.div
      drag
      dragMomentum={false}
      className="flex flex-col items-center gap-1 w-16 cursor-default select-none"
      whileHover={{ scale: 1.05 }}
    >
      <div className="w-12 h-12 flex items-center justify-center text-3xl drop-shadow-md">
        {emoji}
      </div>
      <span
        className="text-white text-[11px] text-center leading-tight px-1 py-[1px]"
        style={{ fontFamily: "'MS Sans Serif', Tahoma, sans-serif", textShadow: "1px 1px 2px #000" }}
      >
        {label}
      </span>
    </motion.div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function JoinerFilter() {
  // ── Core image state
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [originalSrc, setOriginalSrc] = useState<string | null>(null);
  const [processedSrc, setProcessedSrc] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // ── Presets / HUD
  const [preset, setPreset] = useState<"vintage" | "noir" | "raw">("vintage");
  const [showHUD, setShowHUD] = useState(true);
  const [showHudMeta, setShowHudMeta] = useState(true);
  const [isPaintLayout, setIsPaintLayout] = useState(true);
  const [hudColor, setHudColor] = useState("#39ff14");
  const [hudOpacity, setHudOpacity] = useState(0.7);

  // ── Grid
  const [tileConfigs, setTileConfigs] = useState<TileConfig[]>([]);

  // ── YOLO
  const { isLoaded: isModelLoaded, detect } = useDetection();
  const [detections, setDetections] = useState<DetectionResult[]>([]);
  const [imageSize, setImageSize] = useState({ width: 1, height: 1 });

  // ── Phase 3: Pixel sort
  const [pixelSortThreshold, setPixelSortThreshold] = useState(100);
  const [sortCount, setSortCount] = useState(0);
  const [isSorting, setIsSorting] = useState(false);

  // ── Phase 4: Error windows (Layer system)
  const [errorWindows, setErrorWindows] = useState<ErrorWindowData[]>([]);
  const maxZRef = useRef(200);

  // ── Phase 5: Post-processing
  const [showCrunch, setShowCrunch] = useState(false);
  const [showChromatic, setShowChromatic] = useState(false);

  // ── Canvas resize
  const [canvasSize, setCanvasSize] = useState({ w: 560, h: 700 });

  // ── Mosaic toggle
  const [showMosaic, setShowMosaic] = useState(true);

  // ── Phase 6: Regional ASCII Masks
  const [isAsciiMode, setIsAsciiMode] = useState(false);
  const [dragSelection, setDragSelection] = useState<{ startX: number, startY: number, currentX: number, currentY: number } | null>(null);
  const [asciiRegions, setAsciiRegions] = useState<{ x: number, y: number, w: number, h: number, text: string }[]>([]);

  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const displaySrc = processedSrc ?? imageSrc;

  // ─── Canvas resize ─────────────────────────────────────────────────────────

  const startCanvasResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = canvasSize.w;
    const startH = canvasSize.h;

    const onMove = (me: MouseEvent) => {
      setCanvasSize({
        w: Math.max(280, startW + (me.clientX - startX)),
        h: Math.max(350, startH + (me.clientY - startY)),
      });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [canvasSize]);

  // ─── ASCII Mask Interaction Logic ──────────────────────────────────────────

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isAsciiMode) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    (e.target as Element).releasePointerCapture(e.pointerId);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setDragSelection({ startX: x, startY: y, currentX: x, currentY: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isAsciiMode || !dragSelection) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setDragSelection({ ...dragSelection, currentX: x, currentY: y });
  };

  const handlePointerUp = async (_e: React.PointerEvent<HTMLDivElement>) => {
    if (!isAsciiMode || !dragSelection) return;
    if (!canvasRef.current || !displaySrc) {
      setDragSelection(null);
      return;
    }

    const { startX, startY, currentX, currentY } = dragSelection;
    setDragSelection(null);

    const x = Math.min(startX, currentX);
    const y = Math.min(startY, currentY);
    const w = Math.abs(currentX - startX);
    const h = Math.abs(currentY - startY);

    if (w < 8 || h < 8) return;

    try {
      const text = await generateAsciiString(displaySrc, x, y, w, h, canvasRef.current.clientWidth, canvasRef.current.clientHeight);
      setAsciiRegions(prev => [...prev, { x, y, w, h, text }]);
    } catch (err) {
      console.error("Failed calculating ASCII region", err);
    }
  };

  const handlePointerLeave = () => {
    if (dragSelection) setDragSelection(null);
  };

  // ─── Grid generation ───────────────────────────────────────────────────────

  const generateGrid = (scrambleSlices = false) => {
    const indices = Array.from({ length: TOTAL_TILES }, (_, i) => i);
    if (scrambleSlices) {
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
    }
    setTileConfigs(
      indices.map((sliceIdx) => {
        const sr = Math.floor(sliceIdx / COLS);
        const sc = sliceIdx % COLS;
        return {
          rot: (Math.random() - 0.5) * 16,
          dx: (Math.random() - 0.5) * 30,
          dy: (Math.random() - 0.5) * 30,
          scale: 1.05 + Math.random() * 0.1,
          zIndex: Math.floor(Math.random() * 10),
          bgPosX: (sc / (COLS - 1)) * 100,
          bgPosY: (sr / (ROWS - 1)) * 100,
        };
      })
    );
  };

  useEffect(() => { generateGrid(false); }, []);

  // ─── Image upload ──────────────────────────────────────────────────────────

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageSrc(url);
    setOriginalSrc(url);
    setProcessedSrc(null);
    setSortCount(0);
    setDetections([]);
    generateGrid(false);
  };

  const handleImageLoad = async (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
    const results = await detect(img);
    setDetections(results);
  };

  // ─── Export ────────────────────────────────────────────────────────────────

  const handleExport = async () => {
    if (!canvasRef.current) return;
    setIsExporting(true);
    try {
      const dataUrl = await toJpeg(canvasRef.current, { quality: 0.95 });
      const link = document.createElement("a");
      link.download = "joiner-mosaic.jpg";
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Export failed", err);
    } finally {
      setIsExporting(false);
    }
  };

  // ─── Filters ───────────────────────────────────────────────────────────────

  const getFilterCSS = () => {
    let f = "";
    if (preset === "vintage") f = "contrast(1.15) brightness(0.95) saturate(1.3) sepia(0.3) hue-rotate(-5deg)";
    else if (preset === "noir") f = "grayscale(1) contrast(1.4) brightness(0.9)";
    if (showCrunch) f += " contrast(1.4) brightness(0.9) saturate(1.8) sepia(0.2) blur(0.3px)";
    return f || "none";
  };

  // ─── Phase 3: Pixel sort ───────────────────────────────────────────────────

  const applyPixelSort = useCallback(async () => {
    const src = processedSrc ?? imageSrc;
    if (!src) return;
    setIsSorting(true);
    try {
      const result = await processImageCanvas(src, pixelSortThreshold, false);
      setProcessedSrc(result);
      setSortCount((c) => c + 1);
    } catch (err) {
      console.error("Pixel sort failed", err);
    } finally {
      setIsSorting(false);
    }
  }, [processedSrc, imageSrc, pixelSortThreshold]);

  const applyChromatic = useCallback(async () => {
    const src = processedSrc ?? imageSrc;
    if (!src) return;
    setIsSorting(true);
    try {
      const result = await processImageCanvas(src, 0, true);
      setProcessedSrc(result);
    } catch (err) {
      console.error("Chromatic aberration failed", err);
    } finally {
      setIsSorting(false);
    }
  }, [processedSrc, imageSrc]);

  const resetToOriginal = () => {
    setProcessedSrc(null);
    setSortCount(0);
    setImageSrc(originalSrc);
  };

  // ─── Phase 4: Error windows ────────────────────────────────────────────────

  const spawnCascade = () => {
    const count = 10 + Math.floor(Math.random() * 6);
    const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const newWindows: ErrorWindowData[] = Array.from({ length: count }, () => ({
      id: Math.random().toString(36).slice(2),
      message: randomErrorMessage(),
      x: 80 + Math.random() * Math.max(vw - 420, 200),
      y: 60 + Math.random() * Math.max(vh - 300, 200),
      zIndex: ++maxZRef.current,
    }));
    setErrorWindows((prev) => [...prev, ...newWindows]);
  };

  const bringToFront = (id: string) => {
    const z = ++maxZRef.current;
    setErrorWindows((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: z } : w)));
  };

  const closeErrorWindow = (id: string) => {
    setErrorWindows((prev) => prev.filter((w) => w.id !== id));
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col xl:flex-row h-screen bg-neutral-950 text-neutral-200 overflow-hidden font-sans relative">

      {/* ── Hidden SVG filter defs ─────────────────────────────────────────── */}
      <svg className="absolute" style={{ width: 0, height: 0, overflow: "hidden" }}>
        <defs>
          <filter id="glow">
            <feGaussianBlur stdDeviation="2.5" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="noiseFilter">
            <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" stitchTiles="stitch" />
          </filter>
        </defs>
      </svg>

      {/* ── Phase 4: Floating error windows ──────────────────────────────────── */}
      <AnimatePresence>
        {errorWindows.map((w) => (
          <ErrorWindow key={w.id} data={w} onClose={closeErrorWindow} onFocus={bringToFront} />
        ))}
      </AnimatePresence>

      {/* ═══════════════════════════════ SIDEBAR ═══════════════════════════════ */}
      <aside className="w-full xl:w-80 border-b xl:border-b-0 xl:border-r border-neutral-800 p-6 flex flex-col gap-6 bg-neutral-900/50 backdrop-blur-3xl z-40 overflow-y-auto">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white mb-1 uppercase flex items-center gap-2">
            <Scan className="w-6 h-6 text-indigo-400" />
            Digital Joiner
          </h1>
          <p className="text-sm text-neutral-400">2014 Cyber Aesthetic // v5.1.0</p>
        </div>

        {/* Upload */}
        <div className="flex flex-col gap-4">
          <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleImageUpload} />
          <button
            onClick={() => isModelLoaded && fileInputRef.current?.click()}
            disabled={!isModelLoaded}
            className="flex flex-col items-center justify-center gap-2 bg-indigo-600/90 hover:bg-indigo-600 text-white p-4 rounded-lg font-medium transition-colors ring-1 ring-inset ring-white/10 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed h-24"
          >
            {isModelLoaded ? (
              <><Upload className="w-5 h-5" />Upload Target Image</>
            ) : (
              <><Loader2 className="w-5 h-5 animate-spin" /><span className="text-xs tracking-widest">LOADING YOLOv8...</span></>
            )}
          </button>
        </div>

        {imageSrc && (
          <div className="space-y-6 flex-1">

            {/* Color Grade */}
            <Accordion title="Layout & Color Grade" icon={Settings} defaultOpen={true}>
              <div className="space-y-4">
                <div className="space-y-3">
                  <label className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">Color Grade</label>
                  <div className="flex gap-2">
                    {(["vintage", "noir", "raw"] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPreset(p)}
                        className={cn(
                          "flex-1 px-3 py-2 rounded-md text-sm font-medium capitalize text-center transition-all border",
                          preset === p
                            ? "bg-neutral-800 border-neutral-700 text-white shadow-inner"
                            : "bg-transparent border-transparent text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50"
                        )}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <label className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">Layout Options</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setIsPaintLayout(!isPaintLayout)}
                      className={cn(
                        "flex-1 flex items-center justify-center gap-2 p-2.5 rounded-lg text-sm font-medium transition-colors ring-1 ring-inset shadow-inner",
                        isPaintLayout 
                          ? "bg-indigo-600 ring-white/20 text-white" 
                          : "bg-neutral-800 hover:bg-neutral-700 ring-white/5 text-neutral-300"
                      )}
                    >
                      <Palette className="w-4 h-4" /> MS Paint Mode
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setShowMosaic(!showMosaic)}
                      className={cn(
                        "flex-1 flex items-center justify-center gap-2 p-2.5 rounded-lg text-sm font-medium transition-colors ring-1 ring-inset shadow-inner",
                        showMosaic
                          ? "bg-indigo-600 ring-white/20 text-white"
                          : "bg-neutral-800 hover:bg-neutral-700 ring-white/5 text-neutral-400"
                      )}
                    >
                      <RefreshCw className="w-4 h-4" /> Mosaic Grid
                    </button>
                    <button
                      onClick={() => generateGrid(true)}
                      disabled={!showMosaic}
                      className="flex items-center justify-center gap-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 text-white px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ring-1 ring-inset ring-white/5 shadow-inner"
                      title="Randomize tile layout"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </Accordion>

            <Accordion title="Pro HUD Overlay" icon={SlidersHorizontal}>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-neutral-300">YOLOv8 Interface Tools</span>
                  <button
                    onClick={() => setShowHUD(!showHUD)}
                    className={cn("w-10 h-5 rounded-full relative transition-colors", showHUD ? "bg-indigo-500" : "bg-neutral-700")}
                  >
                    <span className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", showHUD ? "left-6" : "left-1")} />
                  </button>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-neutral-300">Decorative Meta Text</span>
                  <button
                    onClick={() => setShowHudMeta(!showHudMeta)}
                    className={cn("w-10 h-5 rounded-full relative transition-colors", showHudMeta ? "bg-indigo-500" : "bg-neutral-700")}
                  >
                    <span className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", showHudMeta ? "left-6" : "left-1")} />
                  </button>
                </div>
                <div className={cn("space-y-4 transition-opacity duration-300", !showHUD && "opacity-30 pointer-events-none")}>
                  <div className="space-y-2">
                    <label className="text-xs text-neutral-400">Color Tag</label>
                    <div className="flex gap-2">
                      {["#39ff14", "#ff003c", "#00f0ff", "#ffee00", "#ffffff"].map((color) => (
                        <button
                          key={color}
                          onClick={() => setHudColor(color)}
                          className={cn("w-6 h-6 rounded-full ring-2 ring-offset-2 ring-offset-neutral-900 transition-all", hudColor === color ? "ring-white" : "ring-transparent")}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                      <label className="w-6 h-6 rounded-full overflow-hidden shrink-0 ml-auto cursor-pointer ring-1 ring-neutral-700 relative">
                        <input type="color" value={hudColor} onChange={(e) => setHudColor(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
                        <div className="w-full h-full bg-gradient-to-tr from-red-500 via-green-500 to-blue-500" />
                      </label>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-neutral-400">
                      <label>Opacity Overlay</label>
                      <span>{Math.round(hudOpacity * 100)}%</span>
                    </div>
                    <input type="range" min="0.1" max="1.0" step="0.05" value={hudOpacity} onChange={(e) => setHudOpacity(parseFloat(e.target.value))} className="w-full accent-indigo-500" />
                  </div>
                </div>
              </div>
            </Accordion>

            <Accordion title="Digital Corruption" icon={Zap}>
              <div className="space-y-4">
                <div className="space-y-3">
                  <div className="flex justify-between text-xs text-neutral-400">
                    <label>Luma Threshold</label>
                    <span className="font-mono">{pixelSortThreshold}</span>
                  </div>
                  <input
                    type="range" min="0" max="254" step="1"
                    value={pixelSortThreshold}
                    onChange={(e) => setPixelSortThreshold(parseInt(e.target.value))}
                    className="w-full accent-yellow-400"
                  />
                  <button
                    onClick={applyPixelSort}
                    disabled={isSorting}
                    className="w-full flex items-center justify-center gap-2 bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-500/40 text-yellow-300 p-2 rounded text-sm font-medium transition-colors disabled:opacity-40"
                  >
                    {isSorting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                    {isSorting ? "Sorting..." : "Apply Pixel Sort"}
                  </button>
                  {processedSrc && (
                    <button onClick={resetToOriginal} className="w-full text-xs text-neutral-500 hover:text-neutral-300 transition-colors py-1">
                      ↩ Reset to Original
                    </button>
                  )}
                </div>

                <div className="h-px bg-neutral-800" />
                
                <div className="space-y-2 pt-2">
                  <label className="text-xs font-semibold tracking-wider text-neutral-500 uppercase flex items-center gap-2">
                    <AlertTriangle className="w-3 h-3 text-red-500" /> Error Windows
                  </label>
                  <button
                    onClick={spawnCascade}
                    className="w-full flex items-center justify-center gap-2 bg-red-900/30 hover:bg-red-900/50 border border-red-700/40 text-red-300 p-2 rounded text-sm font-medium transition-colors"
                  >
                    Spawn Error Cascade
                  </button>
                  {errorWindows.length > 0 && (
                    <button onClick={() => setErrorWindows([])} className="w-full text-xs text-red-400 hover:text-red-300 transition-colors py-1">
                      ✕ Clear All ({errorWindows.length})
                    </button>
                  )}
                </div>
              </div>
            </Accordion>

            <Accordion title="Post-Processing & Scripts" icon={Monitor}>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-sm font-medium">Crunch Vignette</span>
                    <p className="text-[10px] text-neutral-500">contrast + saturate filter</p>
                  </div>
                  <button
                    onClick={() => setShowCrunch(!showCrunch)}
                    className={cn("w-10 h-5 rounded-full relative transition-colors", showCrunch ? "bg-cyan-500" : "bg-neutral-700")}
                  >
                    <span className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", showCrunch ? "left-6" : "left-1")} />
                  </button>
                </div>
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-sm font-medium">Chromatic Shift</span>
                    <p className="text-[10px] text-neutral-500">bake RGB separation</p>
                  </div>
                  <button
                    onClick={() => {
                      setShowChromatic(!showChromatic);
                      if (!showChromatic) applyChromatic();
                    }}
                    disabled={isSorting}
                    className={cn("w-10 h-5 rounded-full relative transition-colors disabled:opacity-40", showChromatic ? "bg-cyan-500" : "bg-neutral-700")}
                  >
                    <span className={cn("absolute top-1 w-3 h-3 bg-white rounded-full transition-all", showChromatic ? "left-6" : "left-1")} />
                  </button>
                </div>

                <div className="h-px bg-neutral-800" />

                <div className="space-y-3 pt-2">
                  <div>
                    <span className="text-sm font-medium flex items-center gap-2 text-indigo-300"><Type className="w-4 h-4" /> Regional ASCII Tool</span>
                    <p className="text-[10px] text-neutral-500">Enable tool, then drag a box over canvas to extract raw luminance masking.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setIsAsciiMode(!isAsciiMode)}
                      className={cn(
                        "flex-1 flex items-center justify-center gap-2 p-2 rounded text-sm font-medium transition-colors border",
                        isAsciiMode 
                          ? "bg-indigo-600/20 border-indigo-500 text-indigo-300" 
                          : "bg-transparent border-neutral-700 text-neutral-400 hover:text-neutral-200"
                      )}
                    >
                      {isAsciiMode ? "Tool Active: Drag Output" : "Enable Tool"}
                    </button>
                    {asciiRegions.length > 0 && (
                      <button onClick={() => setAsciiRegions([])} className="flex-1 p-2 rounded text-sm bg-red-900/20 text-red-400 hover:bg-red-900/40 border border-red-900/50">
                        Clear ({asciiRegions.length})
                      </button>
                    )}
                  </div>
                </div>

              </div>
            </Accordion>

            {/* Export */}
            <div className="pt-4 border-t border-neutral-800">
              <button
                onClick={handleExport}
                disabled={isExporting}
                className="w-full flex items-center justify-center gap-2 bg-white text-black hover:bg-neutral-200 p-3 rounded-lg font-bold transition-transform active:scale-95 disabled:opacity-50"
              >
                <Download className="w-5 h-5" />
                {isExporting ? "Exporting..." : "Save Image"}
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* ═══════════════════════════ MAIN CANVAS ════════════════════════════════ */}
      <main className={cn(
        "flex-1 overflow-auto relative flex items-center justify-center p-4 xl:p-8 transition-colors duration-300",
        isPaintLayout ? "bg-teal-800" : "bg-neutral-950"
      )}>

        {/* Desktop icons — only visible in paint mode */}
        {isPaintLayout && (
          <>
            <div className="absolute top-4 left-4 flex flex-col gap-4 z-10">
              <DesktopIcon emoji="🖥" label="My Computer" />
              <DesktopIcon emoji="🗑" label="Recycle Bin" />
            </div>
            <div className="absolute bottom-6 left-4 z-10">
              <DesktopIcon emoji="🧠" label="Model_Inference.exe" />
            </div>
          </>
        )}

        {/* ── Outer shell: Win95 chrome in paint mode, plain wrapper otherwise ── */}
        <div
          className={cn(
            "w-full max-w-5xl z-20 select-none transition-all duration-300",
            isPaintLayout
              ? "flex flex-col bg-[#c0c0c0] p-[2px] border-t-2 border-l-2 border-r-2 border-b-2 border-t-white border-l-white border-r-[#808080] border-b-[#808080] shadow-[1px_1px_0_1px_#000]"
              : "flex items-center justify-center"
          )}
          style={isPaintLayout ? { fontFamily: "'MS Sans Serif', Tahoma, sans-serif" } : undefined}
        >
          {/* Win95 title bar */}
          {isPaintLayout && (
            <div className="bg-[#000080] flex justify-between items-center px-1 py-[2px] cursor-default shrink-0">
              <div className="flex items-center gap-1 text-white font-bold text-sm tracking-wide">
                <span className="w-4 h-4 bg-white shadow-inner flex items-center justify-center text-[#c0c0c0] text-[10px]">🎨</span>
                untitled - Paint
              </div>
              <div className="flex gap-[2px]">
                {["_", "☐", "X"].map((c) => (
                  <button key={c} className="w-4 h-4 bg-[#c0c0c0] shadow-[inset_-1px_-1px_#808080,inset_1px_1px_#dfdfdf] font-bold text-[10px] leading-none flex items-center justify-center text-black">
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Win95 menu bar */}
          {isPaintLayout && (
            <div className="flex gap-4 px-2 pt-1 pb-2 text-black text-xs shrink-0">
              {[["F","ile"],["E","dit"],["V","iew"],["I","mage"],["C","olors"],["H","elp"]].map(([u, rest]) => (
                <span key={u}><span className="underline">{u}</span>{rest}</span>
              ))}
            </div>
          )}

          {/* Body row: tool sidebar + canvas area */}
          <div className={isPaintLayout ? "flex bg-[#c0c0c0] px-[2px] pb-[1px] gap-1 min-h-[500px]" : "w-full flex justify-center"}>

            {/* Win95 tool sidebar */}
            {isPaintLayout && (
              <div className="w-14 shrink-0 grid grid-cols-2 gap-y-[1px] gap-x-[1px] h-fit pt-1">
                {["⭐","✂","🖍","🪣","🖌","🔍","✏","A","◻","☁","➖","〰","⬜","🔲","⚪","☁"].map((icon, i) => (
                  <button key={i} className={cn(
                    "w-6 h-6 bg-[#c0c0c0] flex items-center justify-center text-black text-[12px] opacity-80 hover:opacity-100 mx-auto",
                    i === 3
                      ? "border-t-[#808080] border-l-[#808080] border-r-[#fff] border-b-[#fff] shadow-[inset_1px_1px_0_#000] bg-white opacity-100"
                      : "border-t-[#fff] border-l-[#fff] border-r-[#808080] border-b-[#808080] shadow-[inset_-1px_-1px_0_#000,inset_1px_1px_0_#dfdfdf]"
                  )}>
                    {icon}
                  </button>
                ))}
                <div className="col-span-2 w-11 h-14 mx-auto mt-1 border-t-[#808080] border-l-[#808080] border-r-white border-b-white border bg-[#c0c0c0]" />
              </div>
            )}

            {/* Inner canvas column */}
            <div className={cn(
              isPaintLayout
                ? "flex-1 bg-[#808080] border-t-[#808080] border-l-[#808080] border-r-white border-b-white border-[3px] overflow-auto flex shadow-[inset_1px_1px_0_#000]"
                : "w-full flex justify-center"
            )}>
              <div className={cn(
                isPaintLayout
                  ? "bg-white m-[2px] relative flex-1 flex items-center justify-center shadow-[1px_1px_3px_rgba(0,0,0,0.5)]"
                  : "w-full flex justify-center"
              )}>

                {/* ── THE SINGLE CANVAS CONTENT — rendered once, stable DOM position ── */}
                {!imageSrc ? (
                  <div className="text-center space-y-4 p-8">
                    <Scan className={cn("w-16 h-16 mx-auto", isPaintLayout ? "text-neutral-300" : "text-neutral-700")} />
                    <p className={cn("font-mono text-xs tracking-widest uppercase", isPaintLayout ? "text-neutral-400" : "text-neutral-500")}>
                      {isPaintLayout ? "Paint ready." : "Awaiting Image Protocol"}
                    </p>
                  </div>
                ) : (
                  <div
                    className="relative shadow-xl ring-1 ring-black/10 bg-neutral-900 flex-shrink-0"
                    style={{ width: canvasSize.w, height: canvasSize.h, touchAction: isAsciiMode ? 'none' : 'auto' }}
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={handlePointerLeave}
                  >
                    {/* Grain */}
                    <div className="absolute inset-0 pointer-events-none mix-blend-overlay opacity-30 z-50 grain-bg" />

                    {/* Crunch vignette */}
                    {showCrunch && (
                      <div
                        className="absolute inset-0 pointer-events-none z-50"
                        style={{ background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.6) 100%)", mixBlendMode: "multiply" }}
                      />
                    )}

                    {/* YOLO HUD */}
                    {showHUD && (
                      <div className="absolute inset-0 z-40 pointer-events-none" style={{ color: hudColor, opacity: hudOpacity }}>
                        {showHudMeta && (
                          <div className="p-4 flex flex-col justify-between font-mono text-[10px] sm:text-xs h-full mix-blend-screen drop-shadow-md">
                            <div className="flex justify-between items-start">
                              <div>
                                <p>SYS.JOINER // YOLOv8 // v5.1.0</p>
                                <p>LOC: 49.2827° N, 123.1207° W</p>
                                {sortCount > 0 && <p>CORRUPTION: LEVEL {sortCount}</p>}
                              </div>
                              <div className="text-right flex flex-col items-end gap-1">
                                <div className="w-8 h-8 border-t-2 border-r-2 animate-pulse" style={{ borderColor: hudColor }} />
                                <p>TARGET ACQUIRED</p>
                              </div>
                            </div>
                            <div className="flex justify-between items-end pb-1 gap-4">
                              <p>SCAN DIR: 0xFF2A</p>
                              <div className="flex gap-2">
                                {Array.from({ length: 5 }).map((_, i) => (
                                  <div key={i} className="w-3 h-1" style={{ backgroundColor: hudColor }} />
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                        <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                          {detections.map((det, i) => {
                            const left = (det.bbox[0] / imageSize.width) * 100;
                            const top  = (det.bbox[1] / imageSize.height) * 100;
                            const w    = (det.bbox[2] / imageSize.width) * 100;
                            const h    = (det.bbox[3] / imageSize.height) * 100;
                            const uid  = Math.random().toString(16).slice(2, 6).toUpperCase();
                            const cs   = 5;
                            return (
                              <g key={i} filter="url(#glow)">
                                <path
                                  d={`M ${left}% ${top+cs}% L ${left}% ${top}% L ${left+cs}% ${top}%
                                      M ${left+w-cs}% ${top}% L ${left+w}% ${top}% L ${left+w}% ${top+cs}%
                                      M ${left}% ${top+h-cs}% L ${left}% ${top+h}% L ${left+cs}% ${top+h}%
                                      M ${left+w-cs}% ${top+h}% L ${left+w}% ${top+h}% L ${left+w}% ${top+h-cs}%`}
                                  fill="none" stroke={hudColor} strokeWidth="1.5" className="vector-non-scaling-stroke"
                                />
                                <rect x={`${left}%`} y={`${top}%`} width={`${w}%`} height="1.5" fill={hudColor} className="animate-svg-scanline" />
                                <foreignObject x={`${left}%`} y={`calc(${top}% - 18px)`} width="200px" height="20px" className="overflow-visible">
                                  <div className="inline-block text-[9px] px-1 font-mono whitespace-nowrap backdrop-blur-sm border shadow-sm mix-blend-screen"
                                    style={{ color: hudColor, borderColor: hudColor, backgroundColor: hudColor + "1A" }}>
                                    OBJ: {det.class.toUpperCase()} // CONF: {Math.round(det.score * 100)}% // UID: {uid}
                                  </div>
                                </foreignObject>
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    )}

                    {/* Hidden detection image */}
                    <img src={displaySrc ?? undefined} onLoad={handleImageLoad} crossOrigin="anonymous" className="hidden" alt="source" />

                    {/* Regional ASCII Masks & Drag Selection UI */}
                    <div className="absolute inset-0 pointer-events-none z-30">
                      {asciiRegions.map((r, i) => (
                        <div
                          key={`ascii-${i}`}
                          className="absolute bg-black shadow-2xl overflow-hidden pointer-events-none mix-blend-overlay"
                          style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
                        >
                          <pre className="text-white font-mono text-[8px] leading-[6px] tracking-widest break-all font-bold whitespace-pre p-1">
                            {r.text}
                          </pre>
                        </div>
                      ))}
                      {dragSelection && isAsciiMode && (
                        <div 
                          className="absolute border-[1px] border-dashed border-white bg-white/10 z-50 pointer-events-none"
                          style={{
                            left: Math.min(dragSelection.startX, dragSelection.currentX),
                            top: Math.min(dragSelection.startY, dragSelection.currentY),
                            width: Math.abs(dragSelection.currentX - dragSelection.startX),
                            height: Math.abs(dragSelection.currentY - dragSelection.startY)
                          }}
                        />
                      )}
                    </div>

                    {/* Image layer — mosaic grid or plain image */}
                    <div className="absolute inset-0 z-20" style={{ pointerEvents: isAsciiMode ? 'none' : 'auto' }}>
                      <AnimatePresence mode="wait">
                        {showMosaic ? (
                          <motion.div
                            key="mosaic"
                            className="absolute inset-4 overflow-hidden bg-black/50"
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                          >
                            <AnimatePresence>
                              {tileConfigs.length === TOTAL_TILES &&
                                Array.from({ length: TOTAL_TILES }).map((_, i) => {
                                  const row = Math.floor(i / COLS);
                                  const col = i % COLS;
                                  const cfg = tileConfigs[i];
                                  return (
                                    <motion.div
                                      key={`${i}-${displaySrc}`}
                                      drag={!isAsciiMode} dragMomentum={false}
                                      initial={{ opacity: 0, scale: 0.5, y: 50 }}
                                      animate={{ opacity: 1, scale: cfg.scale, y: 0 }}
                                      transition={{ type: "spring", stiffness: 100, damping: 15, delay: ((row + 1) * COLS - col) * 0.08 }}
                                      className="absolute bg-[#F5F5F0] p-1 pb-4 shadow-xl shadow-black/80 cursor-grab active:cursor-grabbing"
                                      style={{
                                        width: `${100 / COLS}%`, height: `${100 / ROWS}%`,
                                        left: `${col * (100 / COLS)}%`, top: `${row * (100 / ROWS)}%`,
                                        zIndex: cfg.zIndex,
                                        transform: `rotate(${cfg.rot}deg) translate(${cfg.dx}px, ${cfg.dy}px) scale(${cfg.scale})`,
                                      }}
                                    >
                                      <div className="w-full h-full relative overflow-hidden bg-neutral-800">
                                        <div
                                          className="absolute inset-0 w-full h-full transition-all duration-700"
                                          style={{
                                            backgroundImage: `url(${displaySrc})`,
                                            backgroundPosition: `${cfg.bgPosX}% ${cfg.bgPosY}%`,
                                            backgroundSize: `${COLS * 100}% ${ROWS * 100}%`,
                                            backgroundRepeat: "no-repeat",
                                            filter: getFilterCSS(),
                                          }}
                                        />
                                        <div className="absolute inset-0 shadow-[inset_0_0_15px_rgba(0,0,0,0.5)] pointer-events-none" />
                                      </div>
                                    </motion.div>
                                  );
                                })}
                            </AnimatePresence>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="plain"
                            className="absolute inset-0"
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            transition={{ duration: 0.25 }}
                            style={{
                              backgroundImage: `url(${displaySrc})`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                              backgroundRepeat: "no-repeat",
                              filter: getFilterCSS(),
                            }}
                          />
                        )}
                      </AnimatePresence>
                    </div>

                    {/* ── Resize handle ── */}
                    <div
                      className="absolute bottom-0 right-0 w-5 h-5 z-[70] cursor-se-resize group"
                      onMouseDown={startCanvasResize}
                      title="Drag to resize canvas"
                    >
                      <svg className="w-full h-full opacity-30 group-hover:opacity-80 transition-opacity" viewBox="0 0 10 10">
                        <path d="M3 9 L9 3 M6 9 L9 6" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
                      </svg>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Win95 color palette footer */}
          {isPaintLayout && (
            <div className="flex gap-[4px] px-[2px] pb-[2px] mt-[1px] shrink-0">
              <div className="flex gap-[2px] p-[2px] pb-[5px] pl-[5px] border-t-[#808080] border-l-[#808080] border-r-white border-b-white border-2 shadow-[inset_1px_1px_0px_#000]">
                <div className="w-[30px] h-[30px] mr-1 relative">
                  <div className="absolute top-[2px] left-[2px] z-10 w-[14px] h-[14px] bg-black shadow-[inset_1px_1px_0_#808080,inset_-1px_-1px_0_#fff]" />
                  <div className="absolute bottom-[2px] right-[2px] z-0 w-[14px] h-[14px] bg-white shadow-[inset_1px_1px_0_#808080,inset_-1px_-1px_0_#fff]" />
                </div>
                <div className="grid grid-flow-col grid-rows-2 h-fit" style={{ gridTemplateColumns: "repeat(14, 14px)" }}>
                  {["#000000","#808080","#800000","#808000","#008000","#008080","#000080","#800080","#808040","#004040","#0080ff","#004080","#8000ff","#804000",
                    "#ffffff","#c0c0c0","#ff0000","#ffff00","#00ff00","#00ffff","#0000ff","#ff00ff","#ffff80","#00ff80","#80ffff","#8080ff","#ff0080","#ff8040"
                  ].map((c, i) => (
                    <div key={i} style={{ background: c }} className="w-[14px] h-[14px] border-t-[#808080] border-l-[#808080] border-b-white border-r-white border shadow-[inset_1px_1px_0_#000]" />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Win95 status bar */}
          {isPaintLayout && (
            <div className="border-t-[#808080] border-l-[#808080] border-r-white border-b-white border flex px-1 py-[2px] mt-1 shadow-[inset_1px_1px_0px_0px_#dfdfdf] text-black text-xs shrink-0">
              For Help, click Help Topics on the Help Menu.
            </div>
          )}
        </div>
      </main>

      <style dangerouslySetInnerHTML={{ __html: `
        .grain-bg {
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
        }
        .vector-non-scaling-stroke { vector-effect: non-scaling-stroke; }
        .animate-svg-scanline { animation: svgScanline 2.5s linear infinite; }
        @keyframes svgScanline {
          0%   { transform: translateY(0px); opacity: 0; }
          10%  { opacity: 1; }
          90%  { opacity: 1; }
          100% { transform: translateY(100px); opacity: 0; }
        }
      `}} />
    </div>
  );
}
