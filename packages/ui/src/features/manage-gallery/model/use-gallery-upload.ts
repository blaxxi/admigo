import type { Id, OperationDef } from "@admigo/core";
import { nanoid } from "nanoid";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAdmin } from "@/shared/api";
import { messageOf, useNotify } from "@/shared/lib";
import { bodyName, pathInput } from "@/entities/resource";

export interface PendingUpload {
  readonly id: string;
  readonly name: string;
  readonly preview: string | undefined;
  readonly error: string | undefined;
  readonly percent: number | undefined;
}

export interface GalleryUpload {
  readonly pending: readonly PendingUpload[];
  readonly add: (files: readonly File[]) => void;
  readonly retry: (id: string) => void;
  readonly cancel: (id: string) => void;
}

interface Upload {
  readonly file: File;
  readonly preview: string;
  abort: AbortController | undefined;
}

const NOTHING: readonly PendingUpload[] = [];
const WHOLE = 100;

function release(upload: Upload): void {
  upload.abort?.abort();
  URL.revokeObjectURL(upload.preview);
}

export function useGalleryUpload(
  operation: OperationDef | undefined,
  recordId: Id,
  onUploaded: () => void,
): GalleryUpload | undefined {
  const admin = useAdmin();
  const notify = useNotify();
  const [pending, setPending] = useState<readonly PendingUpload[]>(NOTHING);
  const uploads = useRef(new Map<string, Upload>());
  const uploaded = useRef(onUploaded);
  useEffect(() => {
    uploaded.current = onUploaded;
  }, [onUploaded]);
  const field = operation === undefined ? undefined : bodyName(operation, "binary");

  useEffect(() => {
    const known = uploads.current;
    return () => {
      known.forEach(release);
      known.clear();
      setPending(NOTHING);
    };
  }, [admin, operation, recordId]);

  const change = useCallback((id: string, next: Partial<PendingUpload>) => {
    setPending((list) => list.map((item) => (item.id === id ? { ...item, ...next } : item)));
  }, []);

  const forget = useCallback((id: string) => {
    const upload = uploads.current.get(id);
    if (upload !== undefined) release(upload);
    uploads.current.delete(id);
    setPending((list) => list.filter((item) => item.id !== id));
  }, []);

  const send = useCallback(
    (id: string) => {
      const upload = uploads.current.get(id);
      if (operation === undefined || field === undefined || upload === undefined) return;
      const abort = new AbortController();
      upload.abort = abort;
      change(id, { error: undefined, percent: undefined });
      admin
        .invoke(
          operation.id,
          { path: pathInput(operation, [recordId]), body: { [field]: upload.file } },
          {
            signal: abort.signal,
            onUploadProgress: (loaded, total) => {
              if (!abort.signal.aborted && total > 0)
                change(id, { percent: Math.round((loaded / total) * WHOLE) });
            },
          },
        )
        .then(
          () => {
            if (abort.signal.aborted) return;
            forget(id);
            uploaded.current();
          },
          (error: unknown) => {
            if (!abort.signal.aborted) change(id, { error: messageOf(error) });
          },
        );
    },
    [admin, operation, field, recordId, change, forget],
  );

  if (field === undefined) return undefined;
  return {
    pending,
    add: (chosen) => {
      for (const file of chosen) {
        if (!file.type.startsWith("image/")) {
          notify.error(($) => $.gallery.notImage, { name: file.name });
          continue;
        }
        const id = nanoid();
        const preview = URL.createObjectURL(file);
        uploads.current.set(id, { file, preview, abort: undefined });
        setPending((list) => [
          ...list,
          { id, name: file.name, preview, error: undefined, percent: undefined },
        ]);
        send(id);
      }
    },
    retry: send,
    cancel: forget,
  };
}
