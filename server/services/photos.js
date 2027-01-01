import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { unlink, readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { v2 as cloud } from "cloudinary";
import { env } from "../config/db.js";
import { fail } from "../middleware/access.js";
const remote = env.NODE_ENV !== "test" && !!env.CLOUDINARY_URL;
const photos = () => mongoose.connection.db.collection("issue_photos");
if (remote) cloud.config({ secure: true });
export async function upload(file) {
  if (!file) return;
  let data;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 25000000 });
    const { format } = await image.metadata();
    if (
      !["png", "jpeg", "webp"].includes(format) ||
      file.mimetype !== "image/" + format
    )
      throw Error();
    data = await image
      .rotate()
      .resize({
        width: 1700,
        height: 1700,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg()
      .toBuffer();
  } catch {
    fail(400, "Select a valid JPEG, PNG or WebP photo up to 25 MP.");
  }
  const key = randomUUID();
  if (remote) {
    await cloud.uploader.upload(
      "data:image/jpeg;base64," + data.toString("base64"),
      { public_id: key, type: "authenticated" },
    );
    return "cloud:" + key;
  }
  await photos().insertOne({ _id: key, data, createdAt: new Date() });
  return "mongo:" + key;
}
export async function remove(key) {
  if (key.startsWith("mongo:"))
    return photos().deleteOne({ _id: key.slice(6) });
  if (key.startsWith("cloud:"))
    return cloud.uploader.destroy(key.slice(6), { type: "authenticated" });
  await unlink("uploads/" + key);
}
export async function photo(key, res) {
  if (!key) fail(404, "No attachment.");
  if (key.startsWith("mongo:")) {
    const stored = await photos().findOne(
      { _id: key.slice(6) },
      { promoteBuffers: true },
    );
    if (!stored) fail(404, "Photo unavailable.");
    return res.type("jpg").send(stored.data);
  }
  if (key.startsWith("cloud:")) {
    const url = cloud.utils.private_download_url(key.slice(6), "jpg", {
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    });
    const result = await fetch(url);
    if (!result.ok) fail(502, "Photo unavailable.");
    return res.type("jpg").send(Buffer.from(await result.arrayBuffer()));
  }
  res.type("jpg").send(await readFile("uploads/" + key));
}
