import {base64} from "./api";
export async function readIcon(file: File) {
  if (file.type !== "image/png" || file.size > 262144)
    throw new Error("Choose a 64 × 64 PNG under 256 KB.");
  const data = await base64(file),
    image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  if (image.naturalWidth !== 64 || image.naturalHeight !== 64)
    throw new Error(
      "The Minecraft server icon must be exactly 64 × 64 pixels.",
    );
  return data;
}
