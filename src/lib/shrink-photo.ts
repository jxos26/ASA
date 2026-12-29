// Browser only (used by the registration and petition forms).
/** Shrinks a phone photo to at most 1200 px (JPEG, about 200 KB) before upload, so up to five pictures fit in one request. */
export async function shrinkPhoto(input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file || !file.type.startsWith("image/") || file.size < 300_000) return;
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
  if (!blob) return;
  const dt = new DataTransfer();
  dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
  input.files = dt.files;
}
