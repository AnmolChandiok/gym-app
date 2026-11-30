"use client";

import { useEffect, useRef, useState } from "react";
import { latestWeight } from "@/lib/compute";
import { isoDate, prettyDate } from "@/lib/dates";
import { compressImage } from "@/lib/image";
import type { AppState, PhotoMeta } from "@/lib/types";
import Icon from "./Icon";
import { Section } from "./ui";

/** Compress and upload one progress photo. Returns the saved photo's details. */
export async function uploadPhoto(file: File, appKey: string, weight?: number) {
  const c = await compressImage(file);
  const res = await fetch("/api/photos", {
    method: "POST",
    headers: { "content-type": "application/json", "x-app-key": appKey },
    body: JSON.stringify({ dataUrl: c.dataUrl, w: c.w, h: c.h, date: isoDate(), weight }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Upload failed");
  const j = await res.json();
  return { photo: j.photo as PhotoMeta, savedKb: Math.round(c.bytes / 1024), originalKb: Math.round(c.originalBytes / 1024) };
}

// Photos are private, so they're fetched with the key and shown from memory.
const cache = new Map<string, string>();
function usePhotoUrl(id: string, appKey: string) {
  const [url, setUrl] = useState(cache.get(id) ?? "");
  useEffect(() => {
    if (cache.has(id)) return setUrl(cache.get(id)!);
    let live = true;
    fetch(`/api/photos/${id}`, { headers: { "x-app-key": appKey } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => {
        const u = URL.createObjectURL(b);
        cache.set(id, u);
        if (live) setUrl(u);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, appKey]);
  return url;
}

function Thumb({ p, appKey, onOpen }: { p: PhotoMeta; appKey: string; onOpen: () => void }) {
  const url = usePhotoUrl(p.id, appKey);
  return (
    <button className="photo-thumb" onClick={onOpen} aria-label={`Photo from ${prettyDate(p.date)}`}>
      {url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <span className="photo-skel" />}
      <span className="photo-tag">
        {new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}
        {p.weight ? ` · ${p.weight}` : ""}
      </span>
    </button>
  );
}

function Viewer({ p, appKey, onClose, onDelete }: { p: PhotoMeta; appKey: string; onClose: () => void; onDelete: () => void }) {
  const url = usePhotoUrl(p.id, appKey);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="viewer" role="dialog" aria-label="Progress photo" onClick={onClose}>
      <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
        <button className="text-btn on-dark" onClick={onClose}>
          Done
        </button>
        <b>
          {prettyDate(p.date)}
          {p.weight ? ` · ${p.weight} kg` : ""}
        </b>
        {confirm ? (
          <button className="text-btn red" onClick={onDelete}>
            Delete
          </button>
        ) : (
          <button className="text-btn on-dark" onClick={() => setConfirm(true)} aria-label="Delete photo">
            <Icon name="x" size={18} />
          </button>
        )}
      </div>
      {url && <img src={url} alt={`Progress photo, ${prettyDate(p.date)}`} draggable={false} />}
    </div>
  );
}

export function PhotoSection({ s, appKey, onNotice }: { s: AppState; appKey: string; onNotice: (m: string) => void }) {
  const [photos, setPhotos] = useState<PhotoMeta[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<PhotoMeta | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = () =>
    fetch("/api/photos", { headers: { "x-app-key": appKey } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        setPhotos(j.photos);
        setError(false);
      })
      .catch(() => setError(true));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appKey]);

  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = await uploadPhoto(f, appKey, latestWeight(s).weight);
      setPhotos((cur) => [...(cur ?? []), r.photo]);
      onNotice(`📸 Photo saved · ${r.originalKb} KB → ${r.savedKb} KB`);
    } catch (e) {
      onNotice(`Couldn't save the photo: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const del = async (p: PhotoMeta) => {
    setOpen(null);
    setPhotos((cur) => (cur ?? []).filter((x) => x.id !== p.id));
    await fetch(`/api/photos/${p.id}`, { method: "DELETE", headers: { "x-app-key": appKey } }).catch(() => load());
  };

  const first = photos?.[0];
  const last = photos && photos.length > 1 ? photos[photos.length - 1] : null;

  return (
    <Section
      title="Progress photos"
      action={
        <button className="text-btn small-btn" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="plus" size={15} stroke={2.4} /> {busy ? "Saving…" : "Add"}
        </button>
      }
      footer="Same spot, same light, same pose every 2 weeks. Photos are shrunk on your phone before upload and only you can see them."
    >
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {photos === null && !error && (
        <div className="photo-grid">
          {[0, 1, 2].map((i) => (
            <span key={i} className="photo-thumb">
              <span className="photo-skel" />
            </span>
          ))}
        </div>
      )}
      {error && (
        <button className="row" onClick={load}>
          <span className="grow secondary">Couldn&apos;t load photos.</span>
          <span className="text-btn">Try again</span>
        </button>
      )}
      {photos && photos.length === 0 && (
        <button className="empty-cta" onClick={() => input.current?.click()}>
          <span className="empty-icon">
            <Icon name="sparkle" size={22} stroke={2.2} />
          </span>
          <b>Add your first photo</b>
          <span className="secondary small">Front and side, before you start. You&apos;ll be glad you did.</span>
        </button>
      )}
      {first && last && (
        <div className="compare">
          <Thumb p={first} appKey={appKey} onOpen={() => setOpen(first)} />
          <Thumb p={last} appKey={appKey} onOpen={() => setOpen(last)} />
          {first.weight && last.weight && Math.abs(last.weight - first.weight) >= 0.1 ? (
            <span className="compare-delta">
              {last.weight - first.weight <= 0 ? "−" : "+"}
              {Math.abs(Math.round((last.weight - first.weight) * 10) / 10)} kg
            </span>
          ) : null}
        </div>
      )}
      {photos && (photos.length === 1 || photos.length > 2) && (
        <div className="photo-grid">
          {[...photos].reverse().map((p) => (
            <Thumb key={p.id} p={p} appKey={appKey} onOpen={() => setOpen(p)} />
          ))}
        </div>
      )}
      {open && <Viewer p={open} appKey={appKey} onClose={() => setOpen(null)} onDelete={() => del(open)} />}
    </Section>
  );
}
