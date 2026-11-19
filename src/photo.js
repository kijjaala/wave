import * as IM from "expo-image-manipulator";

const SIZE = 240;
const MAX_LEN = 68000;

// Crop a camera photo to a centred square, shrink it, and return a JPEG data URL.
export async function toSelfieDataUrl(photo) {
  const w = photo.width, h = photo.height;
  const side = Math.min(w, h);
  const crop = { originX: Math.round((w - side) / 2), originY: Math.round((h - side) / 2), width: side, height: side };

  for (const compress of [0.7, 0.55, 0.4]) {
    let base64;
    if (IM.ImageManipulator && typeof IM.ImageManipulator.manipulate === "function") {
      const ctx = IM.ImageManipulator.manipulate(photo.uri);
      ctx.crop(crop);
      ctx.resize({ width: SIZE, height: SIZE });
      const img = await ctx.renderAsync();
      const out = await img.saveAsync({ format: IM.SaveFormat.JPEG, compress, base64: true });
      base64 = out.base64;
    } else {
      const out = await IM.manipulateAsync(photo.uri, [{ crop }, { resize: { width: SIZE, height: SIZE } }],
        { compress, format: IM.SaveFormat.JPEG, base64: true });
      base64 = out.base64;
    }
    const url = "data:image/jpeg;base64," + base64;
    if (url.length <= MAX_LEN) return url;
  }
  throw new Error("Photo too large");
}
