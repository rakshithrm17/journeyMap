import { useRef, useState, type ChangeEvent } from 'react';
import type { IPhotoProcessor, PhotoAsset } from '../../core';

interface PhotoPinUploaderProps {
  readonly photo: PhotoAsset | null;
  readonly processor: IPhotoProcessor;
  readonly onChange: (photo: PhotoAsset | null) => void;
}

export function PhotoPinUploader({
  photo,
  processor,
  onChange,
}: PhotoPinUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    try {
      const processed = await processor.processToThumbnail(file);
      onChange(processed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={handleFileChange}
      />

      <div className="photo-row">
        {photo && (
          <img
            src={photo.thumbnailDataUrl}
            alt={photo.originalName}
            className="photo-thumb"
          />
        )}

        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? 'Compressing...' : photo ? 'Change pinned photo' : 'Pin small photo (optional)'}
        </button>

        {photo && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onChange(null)}
          >
            Remove
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}
