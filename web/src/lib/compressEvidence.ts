export async function compress(file: File) {
  if (
    !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
    file.size > 12000000
  )
    throw Error();
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * scale;
    c.height = img.height * scale;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const uri = c.toDataURL("image/jpeg", 0.74);
    if (uri.length > 1600000) throw Error();
    return { uri };
  } finally {
    img.close();
  }
}
