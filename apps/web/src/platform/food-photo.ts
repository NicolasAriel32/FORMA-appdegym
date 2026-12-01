// Prepara la foto de una comida antes de mandarla a la IA.
// - Rechaza fotos demasiado chicas: con menos de 512 px la IA no distingue un puré de una ensalada.
// - Achica las grandes a 1024 px del lado mayor para no gastar cuota de más.
// - Vuelve a codificar en JPEG: así se descartan los metadatos EXIF, incluida la ubicación GPS.
// Todavía no está conectada a ninguna pantalla: la usa el análisis por foto cuando se habilite.

export const FOOD_PHOTO_MIN_SIDE = 512;
export const FOOD_PHOTO_MAX_SIDE = 1024;
export const FOOD_PHOTO_MAX_INPUT_BYTES = 20 * 1024 * 1024;
const JPEG_QUALITY = 0.82;

export class FoodPhotoError extends Error {
  constructor(message: string, readonly code: "too_small" | "too_large_file" | "unsupported" | "encode_failed") {
    super(message);
    this.name = "FoodPhotoError";
  }
}

export type PhotoSize = { width: number; height: number };

/** Calcula el tamaño final manteniendo la proporción. Lanza un error si la foto es demasiado chica. */
export function planFoodPhotoSize(source: PhotoSize, maxSide = FOOD_PHOTO_MAX_SIDE, minSide = FOOD_PHOTO_MIN_SIDE): PhotoSize {
  const { width, height } = source;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new FoodPhotoError("No pudimos leer la foto.", "unsupported");
  }
  const longSide = Math.max(width, height);
  if (longSide < minSide) {
    throw new FoodPhotoError("La foto es muy chica para reconocer la comida. Sacala de nuevo con el plato completo.", "too_small");
  }
  if (longSide <= maxSide) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxSide / longSide;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Comprime la foto en el navegador. Devuelve siempre un JPEG nuevo, sin metadatos. */
export async function prepareFoodPhoto(file: Blob): Promise<Blob> {
  if (file.size > FOOD_PHOTO_MAX_INPUT_BYTES) {
    throw new FoodPhotoError("La foto pesa demasiado. Probá con otra.", "too_large_file");
  }
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
    throw new FoodPhotoError("Ese formato de imagen no es compatible.", "unsupported");
  }
  // imageOrientation respeta la rotación del celular antes de descartar el EXIF.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const target = planFoodPhotoSize({ width: bitmap.width, height: bitmap.height });
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) throw new FoodPhotoError("No pudimos procesar la foto.", "encode_failed");
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new FoodPhotoError("No pudimos procesar la foto.", "encode_failed");
    return blob;
  } finally {
    bitmap.close();
  }
}
