import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Link2, Loader2, Trash2 } from 'lucide-react';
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

  const resolvedUrl = useMediaUrl(mediaId, imageUrl);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const asset = await saveMediaAsset({ file, kind, existingId: mediaId });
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
    onChange({ mediaId: undefined, imageUrl: undefined });
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
        {label}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        {resolvedUrl ? (
          <div className="relative group">
            <img
              src={resolvedUrl}
              alt={label}
              className={`${
                compact ? 'w-14 h-14' : 'w-20 h-20'
              } rounded-md object-cover border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E]`}
            />
            <button
              type="button"
              onClick={handleRemove}
              aria-label="Quitar imagen"
              className="absolute -top-2 -right-2 p-1 rounded-md bg-red-700 text-white hover:bg-red-800"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <div
            className={`${
              compact ? 'w-14 h-14' : 'w-20 h-20'
            } rounded-md border border-dashed border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] flex items-center justify-center text-[#71717A]`}
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#9A3412]" />
            ) : (
              <ImagePlus className="w-4 h-4" />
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
            onClick={() => setShowUrlInput((v) => !v)}
            className="px-2.5 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#1C1C20] text-xs font-medium inline-flex items-center gap-1"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>URL</span>
          </button>
        </div>
      </div>

      {showUrlInput && (
        <div className="flex gap-2">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://..."
            className="flex-1 px-3 py-1.5 rounded-md border border-[#E7E5E4] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#0C0C0E] text-xs"
          />
          <button
            type="button"
            onClick={() => {
              onChange({ mediaId: undefined, imageUrl: urlDraft.trim() || undefined });
              setShowUrlInput(false);
            }}
            className="px-3 py-1.5 rounded-md bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-medium"
          >
            Aplicar
          </button>
        </div>
      )}
    </div>
  );
}
