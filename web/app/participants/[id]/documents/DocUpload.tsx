"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishDocUploadAction, startDocUploadAction } from "@/app/participants/actions";

/** Admin: add a document to the participant (PDF, image or Word file). */
export function ParticipantDocUpload({ participant }: { participant: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const pick = (f: File | null) => {
    setFile(f);
    setResult(null);
    if (f) setName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim());
  };
  const upload = async () => {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const s = await startDocUploadAction(file.name);
      const put = await fetch(s.url, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" }, body: file });
      if (!put.ok) throw new Error("Upload failed. Please try again.");
      const r = await finishDocUploadAction(participant, { id: s.id, path: s.path, name, fileName: file.name, mime: file.type });
      setResult(r);
      if (r.ok) {
        setFile(null);
        setName("");
        if (input.current) input.current.value = "";
        router.refresh();
      }
    } catch (e) {
      setResult({ ok: false, message: (e as Error).message || "Upload failed. Please try again." });
    }
    setBusy(false);
  };

  return (
    <div className="stack doc-upload">
      <label className="upload">
        <input ref={input} type="file" accept="application/pdf,image/*,.doc,.docx" onChange={(e) => pick(e.target.files?.[0] ?? null)} disabled={busy} hidden />
        <span className="button secondary">{file ? file.name : "Choose a file"}</span>
      </label>
      {file && (
        <>
          <label>Document name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} /></label>
          <button type="button" className="button" onClick={upload} disabled={busy || !name.trim()}>{busy ? "Uploading…" : "Upload document"}</button>
        </>
      )}
      {result && <p className={`banner ${result.ok ? "ok" : "warn"}`}>{result.message}</p>}
    </div>
  );
}
