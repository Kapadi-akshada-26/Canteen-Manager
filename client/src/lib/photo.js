import { api } from "@/lib/api";

const MAX_SIDE = 800;

export const photoUrl = (key) => `${api.defaults.baseURL}/menu-images/${key}`;

// Shrinks a photo to at most 800 px and turns it into a JPEG data URL of about 100 KB.
// Drawing it again also drops hidden details, such as where the photo was taken.
export async function shrinkPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo can't be opened. Use a JPG, PNG or WebP file.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // behind see-through PNGs
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}
