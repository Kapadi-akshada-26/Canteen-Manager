import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";

const MAX_BYTES = 500 * 1024;
const PREFIX = "data:image/jpeg;base64,";

// The website shrinks every photo and sends it as a JPEG data URL.
// undefined = leave the photo as it is, null = remove it.
export const menuImage = z
  .string()
  .startsWith(PREFIX, "Use a JPEG photo")
  .transform((s, ctx) => {
    const data = Buffer.from(s.slice(PREFIX.length), "base64");
    const isJpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (!isJpeg) ctx.addIssue({ code: "custom", message: "This file is not a photo" });
    if (data.length > MAX_BYTES) ctx.addIssue({ code: "custom", message: "The photo is too large" });
    return data;
  })
  .nullish();

// Saves or removes an item's photo and returns the imageKey to store on the item.
// Every photo gets a new key, so browsers can keep a photo forever and still show a new one at once.
export async function replaceImage(tx, oldKey, image) {
  if (image === undefined) return oldKey;
  if (oldKey) await tx.menuImage.deleteMany({ where: { key: oldKey } });
  if (image === null) return null;
  const { key } = await tx.menuImage.create({ data: { key: randomUUID(), data: image } });
  return key;
}

// Public, because an <img> tag can't send the login token. The keys can't be guessed.
const router = Router();
router.get("/:key", validate({ params: z.object({ key: z.uuid() }) }), async (req, res) => {
  const image = await prisma.menuImage.findUnique({ where: { key: req.valid.params.key } });
  if (!image) throw new AppError(404, "Photo not found");
  res.set({
    "Content-Type": "image/jpeg",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin", // the website and the API are on different addresses
  });
  res.send(Buffer.from(image.data));
});

export default router;
