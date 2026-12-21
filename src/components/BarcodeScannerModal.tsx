import React, { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  title?: string;
  helperText?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export function playScannerBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1040, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    window.setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 250);
  } catch {
    // AudioContext blocked or unsupported
  }
}

export function BarcodeScannerModal({
  title = 'Escanear código de barras o SKU',
  helperText = 'Apunta la cámara trasera al código o escribe/usa un lector USB y presiona Enter.',
  onDetected,
  onClose,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [detectorSupported, setDetectorSupported] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const handledRef = useRef(false);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      try {
        for (const track of streamRef.current.getTracks()) track.stop();
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    let cancelled = false;
    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Tu navegador no permite acceso directo a la cámara. Usa el campo manual o un lector USB.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraActive(true);

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;

        if (!BarcodeDetectorCtor) {
          setDetectorSupported(false);
          return;
        }

        const detector = new BarcodeDetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });

        const scanLoop = async () => {
          if (cancelled || handledRef.current) return;
          if (videoRef.current && videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current);
              const raw = results?.[0]?.rawValue?.trim();
              if (raw) {
                handledRef.current = true;
                playScannerBeep();
                stopCamera();
                onDetected(raw);
                onClose();
                return;
              }
            } catch {
              // ignore single frame error
            }
          }
          rafRef.current = requestAnimationFrame(() => {
            void scanLoop();
          });
        };

        rafRef.current = requestAnimationFrame(() => {
          void scanLoop();
        });
      } catch {
        if (!cancelled) {
          setCameraError(
            'No se pudo abrir la cámara (permiso denegado o no disponible). Puedes escribir el código o usar lector USB.',
          );
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [onClose, onDetected]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    playScannerBeep();
    stopCamera();
    onDetected(cleaned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 flex items-center justify-center p-4"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="surface-card rounded-xl max-w-md w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#E5DFD2] dark:border-[#D4AF37]/20 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#9A6B12] dark:text-[#F5D77F]">
              <ScanBarcode className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-semibold font-display text-[#161618] dark:text-[#F6F4EE]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Cerrar escáner"
            className="p-1.5 rounded-lg text-[#71717A] hover:text-[#161618] dark:hover:text-[#F6F4EE]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#52525B] dark:text-[#B8B4A8]">{helperText}</p>

          <div className="relative aspect-video rounded-lg overflow-hidden bg-[#0A0A0C] border border-[#D4AF37]/25 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-6 border-2 border-[#D4AF37]/75 rounded-lg">
                <div className="absolute left-3 right-3 top-1/2 h-[2px] bg-[#F5D77F]/80" />
              </div>
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-[#B8B4A8]">
                <Camera className="w-6 h-6 text-[#D4AF37]" />
                <span>Iniciando cámara...</span>
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-2 text-xs text-[#D6D3C9]">
                <Keyboard className="w-6 h-6 text-[#D4AF37]" />
                <span>{cameraError}</span>
              </div>
            )}
          </div>

          {cameraActive && !detectorSupported && (
            <p className="text-[11px] text-[#9A6B12] dark:text-[#F5D77F]">
              Cámara activa en este equipo, pero la lectura automática requiere Chrome/Android reciente. Usa el campo inferior o un lector USB.
            </p>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <label
              htmlFor="barcode-manual-input"
              className="block text-xs font-medium text-[#52525B] dark:text-[#B8B4A8]"
            >
              Lector USB / Ingreso manual de código o SKU
            </label>
            <div className="flex gap-2">
              <input
                id="barcode-manual-input"
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ej: SKU-91593 o 7861001..."
                className="flex-1 px-3 py-2 rounded-lg border border-[#E5DFD2] dark:border-[#D4AF37]/25 bg-[#F7F6F2] dark:bg-[#0A0A0C] text-sm font-mono text-[#161618] dark:text-[#F6F4EE] focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
              >
                Buscar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
