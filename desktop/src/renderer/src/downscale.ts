// The downscale of an image before the send (openspec image-attachments, design D3). An image of
// 2.5 MiB or less goes as it is. A larger image is scaled to a long side of at most 4096 px and
// encoded as JPEG at quality 0.85; while it is larger than 2.5 MiB, it is scaled by 0.8 again.
import { MAX_ATTACHMENT_BYTES, type AttachmentType } from "@aw/client/attachments";
import { isAttachmentType } from "../../shared/attachments.ts";

/** The largest input file: 50 MiB. */
export const MAX_INPUT_BYTES = 50 * 1024 * 1024;
/** The longest side of a downscaled image, in px. */
export const MAX_SIDE = 4096;
export const JPEG_QUALITY = 0.85;
const STEP = 0.8;

export const TOO_LARGE = "Image too large";
export const WRONG_TYPE = "Only PNG, JPEG, WebP or GIF images";

/** The error of an image that the box refuses: the text shows in the box. */
export class ImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageError";
  }
}

/** A decoded image. */
export interface DecodedImage {
  width: number;
  height: number;
  close(): void;
}

/** The canvas part: decode a file and encode it as a JPEG of a size. A fake replaces it in tests. */
export interface ImageCodec {
  decode(blob: Blob): Promise<DecodedImage>;
  /** A JPEG of the image at `width` × `height`, on a white background. */
  encodeJpeg(image: DecodedImage, width: number, height: number, quality: number): Promise<Blob>;
}

/** The codec of the browser: `createImageBitmap` and `OffscreenCanvas.convertToBlob`. */
export const browserCodec: ImageCodec = {
  decode: (blob) => createImageBitmap(blob),
  async encodeJpeg(image, width, height, quality) {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new ImageError("The app cannot read this image");
    // JPEG has no alpha: a transparent part becomes white.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    // The image of `decode` above is an ImageBitmap.
    context.drawImage(image, 0, 0, width, height);
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  },
};

/** The image to upload: the bytes, the type and the file name. */
export interface PreparedImage {
  blob: Blob;
  type: AttachmentType;
  name: string;
}

/** The check of a chosen file: the type and the input size. It throws an ImageError. */
export function checkImage(file: Blob): AttachmentType {
  if (!isAttachmentType(file.type)) throw new ImageError(WRONG_TYPE);
  if (file.size > MAX_INPUT_BYTES) throw new ImageError(TOO_LARGE);
  return file.type;
}

/** The name with a `.jpg` extension, for a re-encoded image. */
function jpegName(name: string): string {
  const base = name.replace(/\.[^.]*$/, "");
  return `${base || "image"}.jpg`;
}

/** The image to send: the same file, or a JPEG of at most 2.5 MiB. */
export async function downscale(
  file: Blob,
  name: string,
  codec: ImageCodec = browserCodec,
): Promise<PreparedImage> {
  const type = checkImage(file);
  if (file.size <= MAX_ATTACHMENT_BYTES) return { blob: file, type, name };
  const image = await codec.decode(file).catch(() => {
    throw new ImageError("The app cannot read this image");
  });
  try {
    const long = Math.max(image.width, image.height);
    let scale = Math.min(1, MAX_SIDE / long);
    for (;;) {
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const blob = await codec.encodeJpeg(image, width, height, JPEG_QUALITY);
      if (blob.size <= MAX_ATTACHMENT_BYTES) {
        return { blob, type: "image/jpeg", name: jpegName(name) };
      }
      if (width === 1 && height === 1) throw new ImageError(TOO_LARGE);
      scale *= STEP;
    }
  } finally {
    image.close();
  }
}
