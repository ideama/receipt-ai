"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import { Camera, ImagePlus, RotateCcw, Check, Loader2, X, ScanLine } from "lucide-react";

interface CameraCaptureProps {
  onImageReady: (file: File) => void;
  onClose?: () => void;
}

type CameraState = "init" | "live" | "preview" | "cropping" | "confirm";

function dataURLtoFile(dataUrl: string, filename: string): File {
  const arr = dataUrl.split(",");
  const mime = arr[0].match(/:(.*?);/)![1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) u8arr[n] = bstr.charCodeAt(n);
  return new File([u8arr], filename, { type: mime });
}

export function CameraCapture({ onImageReady, onClose }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [state, setState] = useState<CameraState>("init");
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(null);
  const [cropBounds, setCropBounds] = useState<{ x: number; y: number; width: number; height: number; found: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async (facing: "environment" | "user" = "environment", silentOnError = false) => {
    setError(null);
    stopCamera();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API unavailable");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: facing,
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setState("live");
    } catch (err) {
      console.error("[camera] getUserMedia error:", err);
      if (!silentOnError) {
        setError("カメラへのアクセスが許可されていません。ブラウザの設定から許可してください。");
      }
      setState("init");
    }
  }, [stopCamera]);

  // Attach MediaStream once the <video> element is mounted in "live" state
  useEffect(() => {
    if (state === "live" && videoRef.current && streamRef.current) {
      const video = videoRef.current;
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
        video.play().catch((err) => console.error("[camera] video.play error:", err));
      }
    }
  }, [state]);

  // Attempt auto-start camera on mount; falls back silently to big button if gesture is required
  useEffect(() => {
    startCamera("environment", true);
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  const runAICrop = useCallback(async (dataUrl: string) => {
    try {
      const base64 = dataUrl.split(",")[1];
      const res = await fetch("/api/crop-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: base64, mimeType: "image/jpeg" }),
      });
      const bounds = await res.json();
      setCropBounds(bounds);

      if (!bounds.found) {
        setCroppedDataUrl(dataUrl);
        setState("confirm");
        return;
      }

      // Perform the actual crop using canvas
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) {
          setCroppedDataUrl(dataUrl);
          setState("confirm");
          return;
        }
        const xPct = Math.max(0, Math.min(95, Number(bounds.x) || 0));
        const yPct = Math.max(0, Math.min(95, Number(bounds.y) || 0));
        const wPct = Math.max(5, Math.min(100 - xPct, Number(bounds.width) || 100));
        const hPct = Math.max(5, Math.min(100 - yPct, Number(bounds.height) || 100));

        const srcX = (xPct / 100) * img.naturalWidth;
        const srcY = (yPct / 100) * img.naturalHeight;
        const srcW = (wPct / 100) * img.naturalWidth;
        const srcH = (hPct / 100) * img.naturalHeight;

        canvas.width = srcW;
        canvas.height = srcH;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
        const cropped = canvas.toDataURL("image/jpeg", 0.95);
        setCroppedDataUrl(cropped);
        setState("confirm");
      };
      img.onerror = () => {
        setCroppedDataUrl(dataUrl);
        setState("confirm");
      };
      img.src = dataUrl;
    } catch (err) {
      console.error("[camera] AI crop error:", err);
      // Fallback: use original image
      setCroppedDataUrl(dataUrl);
      setState("confirm");
    }
  }, []);

  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(video, 0, 0);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCapturedDataUrl(dataUrl);
    setState("cropping");
    stopCamera();

    // Start AI crop detection
    runAICrop(dataUrl);
  }, [stopCamera, runAICrop]);

  const handleConfirm = useCallback(() => {
    const dataUrl = croppedDataUrl || capturedDataUrl;
    if (!dataUrl) return;
    const file = dataURLtoFile(dataUrl, `receipt_${Date.now()}.jpg`);
    onImageReady(file);
  }, [croppedDataUrl, capturedDataUrl, onImageReady]);

  const handleRetake = useCallback(() => {
    setCapturedDataUrl(null);
    setCroppedDataUrl(null);
    setCropBounds(null);
    startCamera(facingMode);
  }, [facingMode, startCamera]);

  const handleUseOriginal = useCallback(() => {
    if (!capturedDataUrl) return;
    const file = dataURLtoFile(capturedDataUrl, `receipt_${Date.now()}.jpg`);
    onImageReady(file);
  }, [capturedDataUrl, onImageReady]);

  const handleFileInput = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    let file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const isHEIC = ext === "heic" || ext === "heif" || file.type === "image/heic" || file.type === "image/heif";
    if (isHEIC) {
      try {
        const heic2any = (await import("heic2any")).default;
        const convertedBlob = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.85 });
        const blob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;
        file = new File([blob], file.name.replace(/\.(heic|heif)$/i, ".jpg"), { type: "image/jpeg" });
      } catch {
        // fallback to original file
      }
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setCapturedDataUrl(dataUrl);
      setState("cropping");
      stopCamera();
      runAICrop(dataUrl);
    };
    reader.readAsDataURL(file);
  }, [stopCamera, runAICrop]);

  const handleFlipCamera = useCallback(() => {
    const newFacing = facingMode === "environment" ? "user" : "environment";
    setFacingMode(newFacing);
    startCamera(newFacing);
  }, [facingMode, startCamera]);

  // ─── RENDER ─────────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      {/* Hidden canvas for image processing */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Hidden file input for library access */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileInput}
      />

      {/* Close / Return to Dashboard button */}
      {onClose && (
        <button
          onClick={() => { stopCamera(); onClose(); }}
          className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-2 text-xs font-medium text-white backdrop-blur-sm border border-white/20 active:scale-95 transition-transform"
        >
          <X className="h-4 w-4" />
          UIに戻る
        </button>
      )}

      {/* ── STATE: INIT ── */}
      {state === "init" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm text-red-400">
              {error}
            </div>
          )}
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="mb-2 flex h-20 w-20 items-center justify-center rounded-full bg-white/10">
              <Camera className="h-10 w-10 text-white" />
            </div>
            <p className="text-lg font-semibold text-white">レシートを撮影</p>
            <p className="text-sm text-white/60">ボタンを押してカメラを起動</p>
          </div>
          <button
            onClick={() => startCamera(facingMode)}
            className="flex h-20 w-64 items-center justify-center gap-3 rounded-2xl bg-white text-xl font-bold text-black active:scale-95 transition-transform"
          >
            <Camera className="h-7 w-7" />
            カメラ起動
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-sm text-white/80 active:scale-95 transition-transform"
          >
            <ImagePlus className="h-4 w-4" />
            ライブラリから選ぶ
          </button>
        </div>
      )}

      {/* ── STATE: LIVE CAMERA ── */}
      {state === "live" && (
        <>
          {/* Video feed */}
          <div className="relative flex-1 overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {/* Receipt guide overlay */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative h-[70%] w-[88%]">
                {/* Corner markers */}
                {["top-left", "top-right", "bottom-left", "bottom-right"].map((pos) => (
                  <div
                    key={pos}
                    className={`absolute h-8 w-8 border-white/80 border-opacity-80 ${
                      pos === "top-left" ? "top-0 left-0 border-t-2 border-l-2 rounded-tl-md" :
                      pos === "top-right" ? "top-0 right-0 border-t-2 border-r-2 rounded-tr-md" :
                      pos === "bottom-left" ? "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-md" :
                      "bottom-0 right-0 border-b-2 border-r-2 rounded-br-md"
                    }`}
                  />
                ))}
                {/* Scan line animation */}
                <div className="absolute inset-x-0 top-0 h-0.5 bg-white/50 animate-[scan_2s_ease-in-out_infinite]" />
              </div>
            </div>
            <p className="absolute bottom-4 inset-x-0 text-center text-xs text-white/60">
              レシートをガイドに合わせて撮影
            </p>
          </div>

          {/* Controls */}
          <div className="flex items-center justify-around bg-black px-6 py-6 safe-area-bottom">
            {/* Library */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-1 text-white/70 active:text-white"
            >
              <ImagePlus className="h-7 w-7" />
              <span className="text-xs">ライブラリ</span>
            </button>

            {/* Shutter */}
            <button
              onClick={handleCapture}
              className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-white/20 active:scale-90 transition-transform"
            >
              <div className="h-14 w-14 rounded-full bg-white" />
            </button>

            {/* Flip */}
            <button
              onClick={handleFlipCamera}
              className="flex flex-col items-center gap-1 text-white/70 active:text-white"
            >
              <RotateCcw className="h-7 w-7" />
              <span className="text-xs">反転</span>
            </button>
          </div>
        </>
      )}

      {/* ── STATE: CROPPING (AI processing) ── */}
      {state === "cropping" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6">
          {capturedDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={capturedDataUrl}
              alt="Captured"
              className="max-h-[60vh] w-auto rounded-lg object-contain opacity-50"
            />
          )}
          <div className="flex flex-col items-center gap-3 text-white">
            <div className="flex items-center gap-2">
              <ScanLine className="h-5 w-5 animate-pulse text-blue-400" />
              <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
            </div>
            <p className="text-sm font-medium">AIがレシートを検出中...</p>
            <p className="text-xs text-white/50">自動でクロップしています</p>
          </div>
        </div>
      )}

      {/* ── STATE: CONFIRM ── */}
      {state === "confirm" && croppedDataUrl && (
        <div className="flex flex-1 flex-col">
          {/* Header */}
          <div className="flex items-center justify-between bg-black px-4 py-3">
            <p className="text-sm text-white/70">クロップ結果を確認</p>
            {cropBounds?.found === false && (
              <span className="rounded-full bg-yellow-500/20 px-2 py-0.5 text-xs text-yellow-400">
                自動検出できず・全体表示
              </span>
            )}
          </div>

          {/* Cropped preview */}
          <div className="flex flex-1 items-center justify-center bg-black/90 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={croppedDataUrl}
              alt="Cropped receipt"
              className="max-h-[65vh] w-auto rounded-lg object-contain shadow-2xl"
            />
          </div>

          {/* Action buttons */}
          <div className="flex flex-col gap-3 bg-black px-6 pb-8 pt-4 safe-area-bottom">
            <button
              onClick={handleConfirm}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-base font-bold text-black active:scale-95 transition-transform"
            >
              <Check className="h-5 w-5" />
              これでOK → OCR処理へ
            </button>
            <div className="flex gap-3">
              <button
                onClick={handleRetake}
                className="flex flex-1 h-11 items-center justify-center gap-1 rounded-xl border border-white/30 text-sm text-white/80 active:scale-95 transition-transform"
              >
                <Camera className="h-4 w-4" />
                撮り直す
              </button>
              {croppedDataUrl !== capturedDataUrl && (
                <button
                  onClick={handleUseOriginal}
                  className="flex flex-1 h-11 items-center justify-center gap-1 rounded-xl border border-white/30 text-sm text-white/80 active:scale-95 transition-transform"
                >
                  <ImagePlus className="h-4 w-4" />
                  元の写真を使う
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
