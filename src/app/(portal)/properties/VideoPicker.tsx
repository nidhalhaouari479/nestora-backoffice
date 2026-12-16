"use client";

import { useEffect, useRef, useState } from "react";
import { Film, RefreshCw, Trash2, X } from "lucide-react";
import { createListingVideoUploadAction } from "./actions";

const MAX_BYTES = 50 * 1024 * 1024;
const TYPES = ["video/mp4", "video/webm", "video/quicktime"];

// Presentation video of the house (optional, one per house). The file goes straight from the browser to
// the media bucket through a signed link (too large for the form); the form only sends its URL.
export function VideoPicker({ saved, error }: { saved: string | null; error?: string }) {
  const [url, setUrl] = useState(saved ?? "");
  const [progress, setProgress] = useState<number | null>(null);
  const [warning, setWarning] = useState("");
  const pickerRef = useRef<HTMLInputElement>(null);
  const hiddenRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<XMLHttpRequest | null>(null);
  const uploading = progress !== null;

  // Saving while the video is still being sent would lose it: the form waits for the end of the upload.
  useEffect(() => {
    const form = hiddenRef.current?.form;
    if (!form || !uploading) return;
    const block = (event: SubmitEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      setWarning("Attends la fin de l’envoi de la vidéo avant d’enregistrer la maison.");
    };
    form.addEventListener("submit", block, true);
    return () => form.removeEventListener("submit", block, true);
  }, [uploading]);

  useEffect(() => () => requestRef.current?.abort(), []);

  async function pick(file: File | undefined) {
    if (pickerRef.current) pickerRef.current.value = "";
    if (!file) return;
    if (!TYPES.includes(file.type)) return setWarning(`${file.name} : format non accepté (MP4, WebM ou MOV).`);
    if (file.size > MAX_BYTES) return setWarning(`${file.name} : plus de 50 Mo. Compresse ou raccourcis la vidéo.`);

    setWarning("");
    setProgress(0);
    const link = await createListingVideoUploadAction(file.type, file.size).catch(() => null);
    if (!link || !link.ok) {
      setProgress(null);
      return setWarning(link?.error ?? "Envoi de la vidéo impossible. Réessaie.");
    }

    // Same request as supabase-js uploadToSignedUrl(), with progress.
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", file);
    const request = new XMLHttpRequest();
    requestRef.current = request;
    request.open("PUT", link.signedUrl);
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100)); };
    request.onload = () => {
      requestRef.current = null;
      setProgress(null);
      if (request.status >= 200 && request.status < 300) setUrl(link.publicUrl);
      else setWarning(`La vidéo n’a pas pu être envoyée (erreur ${request.status}). Réessaie.`);
    };
    request.onerror = () => {
      requestRef.current = null;
      setProgress(null);
      setWarning("Connexion interrompue pendant l’envoi de la vidéo. Réessaie.");
    };
    request.send(body);
  }

  function cancel() {
    requestRef.current?.abort();
    requestRef.current = null;
    setProgress(null);
    setWarning("Envoi de la vidéo annulé.");
  }

  return (
    <div className={`form-field wide ${error ? "has-error" : ""}`}>
      <input ref={hiddenRef} type="hidden" name="video_url" value={url} />
      {url && !uploading ? (
        <div className="video-picker">
          <video className="video-preview" src={url} controls preload="metadata" playsInline />
          <div className="video-picker-actions">
            <button type="button" className="button-outline" onClick={() => pickerRef.current?.click()}><RefreshCw size={15} aria-hidden="true" />Remplacer</button>
            <button type="button" className="button-outline danger-link" onClick={() => setUrl("")}><Trash2 size={15} aria-hidden="true" />Retirer la vidéo</button>
          </div>
        </div>
      ) : uploading ? (
        <div className="video-upload" role="status" aria-live="polite">
          <Film size={20} aria-hidden="true" />
          <div className="video-upload-body">
            <strong>Envoi de la vidéo… {progress} %</strong>
            <span className="video-upload-bar"><span style={{ width: `${progress}%` }} /></span>
          </div>
          <button type="button" className="photo-remove static" onClick={cancel} aria-label="Annuler l’envoi"><X size={14} /></button>
        </div>
      ) : (
        <button type="button" className="photo-add video-add" onClick={() => pickerRef.current?.click()}>
          <Film size={22} aria-hidden="true" />
          <span>Ajouter une vidéo</span>
        </button>
      )}
      <input ref={pickerRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(event) => pick(event.target.files?.[0])} />
      <p className="field-hint">Facultatif · une vidéo par maison · MP4, WebM ou MOV · 50 Mo maximum. Elle s’affiche avec les photos dans l’app étudiante.</p>
      {warning && <p className="field-error" role="alert">{warning}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
