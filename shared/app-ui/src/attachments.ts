// The images that a person chose for one message (openspec image-attachments): the box rules (the
// type, the input size, at most 5 images) and the upload before the send.
import { MAX_ATTACHMENTS } from "@aw/client/attachments";
import { useCallback, useRef, useState } from "react";
import { call } from "./bridge.ts";
import { checkImage, downscale, ImageError, type ImageCodec } from "./downscale.ts";

export const TOO_MANY = "At most 5 images";

/** One chosen image: the file, its name and a `data:` URL for the chip. */
export interface PickedImage {
  id: string;
  file: Blob;
  name: string;
  /** The `data:` URL of the chip, or null while the app reads the file. */
  preview: string | null;
}

/** The file name of an image for awd: only letters, digits, `.`, `_` and `-`. */
export function imageName(name: string, type: string): string {
  const clean = name
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+/, "")
    .slice(0, 120);
  if (clean) return clean;
  return `image.${type === "image/jpeg" ? "jpg" : type.replace("image/", "")}`;
}

/** The result of an add: the images that the box takes and the error of the others. */
export function pickImages(
  current: number,
  files: readonly File[],
): { taken: File[]; error: string | null } {
  const taken: File[] = [];
  let error: string | null = null;
  for (const file of files) {
    try {
      checkImage(file);
    } catch (e) {
      error = e instanceof ImageError ? e.message : String(e);
      continue;
    }
    if (current + taken.length >= MAX_ATTACHMENTS) {
      error = TOO_MANY;
      continue;
    }
    taken.push(file);
  }
  return { taken, error };
}

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("The app cannot read this image"));
    reader.readAsDataURL(file);
  });
}

function readBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("The app cannot read this image"));
    reader.readAsArrayBuffer(file);
  });
}

let nextId = 0;

/** The chosen images of one box. */
export function useAttachments() {
  const [items, setItemsState] = useState<PickedImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The images at once, also before the next render: two adds in one event count each other.
  const current = useRef<PickedImage[]>([]);
  const setItems = useCallback((next: PickedImage[]) => {
    current.current = next;
    setItemsState(next);
  }, []);
  const add = useCallback(
    (files: readonly File[]) => {
      const { taken, error: refused } = pickImages(current.current.length, files);
      setError(refused);
      const added = taken.map((file) => ({
        id: `image-${++nextId}`,
        file,
        name: imageName(file.name, file.type),
        preview: null,
      }));
      setItems([...current.current, ...added]);
      for (const item of added) {
        readDataUrl(item.file).then(
          (preview) =>
            setItems(current.current.map((i) => (i.id === item.id ? { ...i, preview } : i))),
          () => undefined,
        );
      }
    },
    [setItems],
  );
  const remove = useCallback(
    (id: string) => {
      setItems(current.current.filter((i) => i.id !== id));
      setError(null);
    },
    [setItems],
  );
  const clear = useCallback(() => {
    setItems([]);
    setError(null);
  }, [setItems]);
  return { items, error, add, remove, clear };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** Downscales and uploads each image; the result is the upload ids, in order. */
export async function uploadImages(
  ws: string,
  images: readonly PickedImage[],
  codec?: ImageCodec,
): Promise<string[]> {
  const ids: string[] = [];
  for (const image of images) {
    const prepared = await downscale(image.file, image.name, codec);
    const bytes = await readBytes(prepared.blob);
    const reply = await call("uploadAttachment", {
      ws,
      name: imageName(prepared.name, prepared.type),
      type: prepared.type,
      bytes,
    });
    ids.push(reply.upload);
  }
  return ids;
}
