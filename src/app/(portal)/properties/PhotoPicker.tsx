"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";

const MAX_PHOTOS = 8;
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

// Saved photos (kept by URL) + new photos (previewed right away). The "+" tile adds more without
// losing the ones already chosen; the files go with the form through a hidden <input name="photos">.
export function PhotoPicker({ saved, error }: { saved: string[]; error?: string }) {
  const [kept, setKept] = useState(saved);
  const [added, setAdded] = useState<File[]>([]);
  const [warning, setWarning] = useState("");
  const pickerRef = useRef<HTMLInputElement>(null);
  const formInputRef = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => added.map((file) => URL.createObjectURL(file)), [added]);

  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  // Keeps the hidden form input in sync with the chosen files, also after React resets the form
  // (it does so after a server action returns an error).
  useEffect(() => {
    const input = formInputRef.current;
    if (!input) return;
    const sync = () => {
      const transfer = new DataTransfer();
      added.forEach((file) => transfer.items.add(file));
      input.files = transfer.files;
    };
    sync();
    const onReset = () => window.setTimeout(sync, 0);
    input.form?.addEventListener("reset", onReset);
    return () => input.form?.removeEventListener("reset", onReset);
  }, [added]);

  const total = kept.length + added.length;

  function pick(files: FileList | null) {
    if (!files) return;
    const accepted: File[] = [];
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      if (!TYPES.includes(file.type)) problems.push(`${file.name} : format non accepté (JPG, PNG ou WebP).`);
      else if (file.size > MAX_BYTES) problems.push(`${file.name} : plus de 3 Mo.`);
      else if (total + accepted.length >= MAX_PHOTOS) { problems.push(`${MAX_PHOTOS} photos maximum.`); break; }
      else accepted.push(file);
    }
    setAdded((list) => [...list, ...accepted]);
    setWarning(problems.join(" "));
    if (pickerRef.current) pickerRef.current.value = "";
  }

  return (
    <div className={`form-field wide ${error ? "has-error" : ""}`}>
      <ul className="photo-list photo-picker">
        {kept.map((url, index) => (
          <li key={url}>
            <input type="hidden" name="keep_photos" value={url} />
            <span className="thumb large" style={{ backgroundImage: `url('${url}')` }} role="img" aria-label={`Photo ${index + 1}`} />
            {index === 0 && <span className="photo-cover">Couverture</span>}
            <button type="button" className="photo-remove" onClick={() => setKept(kept.filter((item) => item !== url))} aria-label={`Retirer la photo ${index + 1}`}><X size={14} /></button>
          </li>
        ))}
        {added.map((file, index) => (
          <li key={`${file.name}-${file.lastModified}-${index}`}>
            <span className="thumb large" style={{ backgroundImage: `url('${previews[index]}')` }} role="img" aria-label={`Nouvelle photo : ${file.name}`} />
            {kept.length === 0 && index === 0 && <span className="photo-cover">Couverture</span>}
            <span className="photo-new">Nouvelle</span>
            <button type="button" className="photo-remove" onClick={() => setAdded(added.filter((_, i) => i !== index))} aria-label={`Retirer ${file.name}`}><X size={14} /></button>
          </li>
        ))}
        {total < MAX_PHOTOS && (
          <li>
            <button type="button" className="photo-add" onClick={() => pickerRef.current?.click()}>
              <ImagePlus size={22} aria-hidden="true" />
              <span>{total === 0 ? "Ajouter des photos" : "Ajouter"}</span>
            </button>
          </li>
        )}
      </ul>
      <input ref={pickerRef} type="file" accept={TYPES.join(",")} multiple hidden onChange={(event) => pick(event.target.files)} />
      <input ref={formInputRef} type="file" name="photos" multiple hidden tabIndex={-1} aria-hidden="true" />
      {error ? <p className="field-error" role="alert">{error}</p>
        : warning ? <p className="field-error" role="status">{warning}</p>
          : <p className="field-hint">{total}/{MAX_PHOTOS} photos · 3 Mo maximum chacune. La première est la photo de couverture.</p>}
    </div>
  );
}
