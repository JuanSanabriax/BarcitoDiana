import React, { useState } from 'react';
import { CheckCircle2, Download, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useMediaUrl } from '../services/mediaStore';

export interface LightboxPayload {
  title: string;
  subtitle?: string;
  mediaId?: string;
  imageUrl?: string;
  canVerify?: boolean;
  isVerified?: boolean;
  onToggleVerify?: () => void;
}

export function MediaLightboxModal({
  payload,
  onClose,
}: {
  payload: LightboxPayload;
  onClose: () => void;
}) {
  const src = useMediaUrl(payload.mediaId, payload.imageUrl);
  const [zoom, setZoom] = useState(1);

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#141416] border border-[#E7E5E4] dark:border-[#27272A] rounded-lg max-w-4xl w-full p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E5E4] dark:border-[#27272A] pb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold font-display text-[#18181B] dark:text-[#FAFAFA] truncate">
              {payload.title}
            </h3>
            {payload.subtitle && (
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] truncate">
                {payload.subtitle}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {src && (
              <div className="flex items-center border border-[#E7E5E4] dark:border-[#27272A] rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label="Alejar"
                  className="px-2 py-1.5 text-xs hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 text-[11px] font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  aria-label="Acercar"
                  className="px-2 py-1.5 text-xs hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {zoom !== 1 && (
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Restablecer zoom"
                    className="px-2 py-1.5 text-xs border-l border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {payload.canVerify && payload.onToggleVerify && (
              <button
                type="button"
                onClick={payload.onToggleVerify}
                className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 ${
                  payload.isVerified
                    ? 'border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[#9A3412] hover:bg-[#7C2D12] text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{payload.isVerified ? 'Verificado' : 'Marcar Verificado'}</span>
              </button>
            )}
            {src && (
              <a
                href={src}
                download={`comprobante_${Date.now()}.jpg`}
                className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Descargar</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="p-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-[#FAFAFA] dark:bg-[#0C0C0E] border border-[#E7E5E4] dark:border-[#27272A] rounded-md p-4">
          {src ? (
            <img
              src={src}
              alt={payload.title}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-h-[66vh] w-auto object-contain rounded transition-transform duration-150"
            />
          ) : (
            <p className="text-xs text-[#71717A] py-12">
              No se encontró la imagen en este dispositivo o aún se está sincronizando.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
