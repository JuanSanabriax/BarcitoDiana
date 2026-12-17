import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, ImagePlus, Link2, Loader2, Trash2 } from 'lucide-react';
import { deleteMediaAsset, saveMediaAsset, useMediaUrl } from '../services/mediaStore';
import type { MediaAsset } from '../types/domain';

interface ImagePickerFieldProps {
  label: string;
  kind: MediaAsset['kind'];
  mediaId?: string;
  imageUrl?: string;
  onChange: (next: { mediaId?: string; imageUrl?: string }) => void;
  compact?: boolean;
}

function validateImageUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'El enlace no es válido. Debe empezar con https://';
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return 'El enlace debe empezar con https:// o http://';
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname.toLowerCase();

  const isGoogleShare = host === 'share.google';
  const isGoogleSearchOrRedirect =
    (host.endsWith('google.com') || host.endsWith('google.com.ec')) &&
    (path.startsWith('/search') || path.startsWith('/imgres') || path.startsWith('/url'));
  const isGooglePhotos = host === 'photos.google.com' || host === 'photos.app.goo.gl';
  const isGoogleDrivePage = host === 'drive.google.com' && path.includes('/file/');
  const isSocialPage =
    host === 'instagram.com' ||
    host === 'facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'tiktok.com' ||
    host === 'pinterest.com' ||
    host === 'pin.it';

  if (
    isGoogleShare ||
    isGoogleSearchOrRedirect ||
    isGooglePhotos ||
    isGoogleDrivePage ||
    isSocialPage
  ) {
    return 'Este enlace es una página para compartir, no la foto directa. Haz clic derecho sobre la imagen y elige "Copiar dirección de imagen", o descárgala y usa "Subir foto".';
  }

  return null;
}

export function ImagePickerField({
  label,
  kind,
  mediaId,
  imageUrl,
  onChange,
  compact = false,
}: ImagePickerFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState(imageUrl || '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const resolvedUrl = useMediaUrl(mediaId, imageUrl);
  const boxSizeClass = compact ? 'w-20 h-20' : 'w-32 h-32';

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const asset = await saveMediaAsset({ file, kind, existingId: mediaId });
      setUrlError(null);
      setImgError(false);
      onChange({ mediaId: asset.id, imageUrl: undefined });
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    if (mediaId) {
      await deleteMediaAsset(mediaId);
    }
    setUrlDraft('');
    setUrlError(null);
    setImgError(false);
    onChange({ mediaId: undefined, imageUrl: undefined });
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      setUrlError(null);
      setImgError(false);
      onChange({ mediaId: undefined, imageUrl: undefined });
      setShowUrlInput(false);
      return;
    }

    const error = validateImageUrl(trimmed);
    if (error) {
      setUrlError(error);
      return;
    }

    setUrlError(null);
    setImgError(false);
    onChange({ mediaId: undefined, imageUrl: trimmed });
    setShowUrlInput(false);
  };

  const brokenHint =
    resolvedUrl && imgError
      ? validateImageUrl(resolvedUrl) ||
        'No se pudo cargar la foto desde ese enlace (el sitio la bloquea o no es una imagen directa). Prueba con "Copiar dirección de imagen" o usa "Subir foto".'
      : null;

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
        {label}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        {resolvedUrl ? (
          <div className="relative shrink-0">
            {imgError ? (
              <div
                className={`${boxSizeClass} rounded-md border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/20 flex flex-col items-center justify-center gap-1 px-2 text-center text-red-700 dark:text-red-400`}
              >
                <AlertCircle className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
                <span className="text-[10px] font-medium leading-tight">
                  No cargó la imagen
                </span>
              </div>
            ) : (
              <img
                key={resolvedUrl}
                src={resolvedUrl}
                alt={label}
                onLoad={() => setImgError(false)}
                onError={() => setImgError(true)}
                className={`${boxSizeClass} rounded-md object-contain p-1 border border-[#E7E5E4] dark:border-[#27272A] bg-white`}
              />
            )}
            <button
              type="button"
              onClick={handleRemove}
              aria-label="Quitar imagen"
              className="absolute -top-2 -right-2 p-1 rounded-md bg-red-700 text-white hover:bg-red-800 shadow-sm"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <div
            className={`${boxSizeClass} rounded-md border border-dashed border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] flex items-center justify-center text-[#71717A] shrink-0`}
          >
            {uploading ? (
              <Loader2 className="w-5 h-5 animate-spin text-[#9A3412]" />
            ) : (
              <ImagePlus className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#9A3412]" />
            <span>{resolvedUrl ? 'Cambiar foto' : 'Subir foto'}</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
            className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5 text-[#71717A]" />
            <span>Cámara</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowUrlInput((v) => {
                const next = !v;
                if (next) {
                  setUrlDraft(imageUrl || '');
                  setUrlError(null);
                }
                return next;
              });
            }}
            className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>URL</span>
          </button>
        </div>
      </div>

      {brokenHint && !urlError && (
        <p className="text-[11px] leading-snug text-red-700 dark:text-red-400 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{brokenHint}</span>
        </p>
      )}

      {showUrlInput && (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              type="url"
              value={urlDraft}
              aria-invalid={Boolean(urlError)}
              onChange={(e) => {
                setUrlDraft(e.target.value);
                if (urlError) setUrlError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyUrl();
                }
              }}
              placeholder="https://sitio.com/imagen.jpg"
              className="flex-1 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
            />
            <button
              type="button"
              onClick={handleApplyUrl}
              className="px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
            >
              Aplicar
            </button>
          </div>
          {urlError ? (
            <p className="text-[11px] leading-snug text-red-700 dark:text-red-400 flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{urlError}</span>
            </p>
          ) : (
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
              Usa un enlace directo a la foto (clic derecho → &quot;Copiar dirección de imagen&quot;). Los enlaces tipo share.google no funcionan.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
