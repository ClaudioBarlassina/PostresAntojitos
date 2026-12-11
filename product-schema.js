const PRODUCT_ID_PATTERN = /^[a-z0-9-]{1,60}$/;
const LOCAL_IMAGE_PATTERN = /^\.\/assets\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i;

export function slugifyProductId(name) {
  const base = String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");

  return base || "producto";
}

export function normalizeProduct(input, { id = input?.id, cloudName }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Los datos del producto no son válidos.");
  }

  if (typeof id !== "string" || !PRODUCT_ID_PATTERN.test(id)) {
    throw new Error("El identificador del producto no es válido.");
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  const image = typeof input.image === "string" ? input.image.trim() : "";
  const imagePublicId =
    typeof input.imagePublicId === "string" ? input.imagePublicId.trim() : "";

  if (!name || name.length > 80) {
    throw new Error("El nombre debe tener entre 1 y 80 caracteres.");
  }
  if (description.length > 200) {
    throw new Error("La descripción no puede superar los 200 caracteres.");
  }
  if (!Number.isSafeInteger(input.price) || input.price < 0) {
    throw new Error("El precio debe ser un número entero igual o mayor a cero.");
  }
  const isNew = input.isNew === undefined ? false : input.isNew;
  if (typeof isNew !== "boolean") {
    throw new Error("El estado de novedad no es válido.");
  }
  if (!Number.isSafeInteger(input.sortOrder) || input.sortOrder < 0) {
    throw new Error("El orden del producto no es válido.");
  }
  if (image.length > 2048) {
    throw new Error("El enlace de la imagen es demasiado largo.");
  }

  const stock = input.stock === undefined || input.stock === null ? null : input.stock;
  if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
    throw new Error(
      "El stock debe ser un número entero igual o mayor a cero, o quedar vacío para no limitarlo.",
    );
  }
  const soldOut = input.soldOut === undefined ? false : input.soldOut;
  if (typeof soldOut !== "boolean") {
    throw new Error("El estado de agotado no es válido.");
  }

  if (LOCAL_IMAGE_PATTERN.test(image)) {
    if (imagePublicId) {
      throw new Error("La imagen local no puede tener un identificador de Cloudinary.");
    }
  } else {
    let imageUrl;
    try {
      imageUrl = new URL(image);
    } catch {
      throw new Error("La imagen debe ser una foto local inicial o una URL de Cloudinary.");
    }

    if (
      imageUrl.protocol !== "https:" ||
      imageUrl.hostname !== "res.cloudinary.com" ||
      !imageUrl.pathname.startsWith(`/${cloudName}/image/upload/`) ||
      !imagePublicId ||
      imagePublicId.length > 500
    ) {
      throw new Error("La imagen debe haberse subido a la cuenta de Cloudinary configurada.");
    }
  }

  return {
    id,
    name,
    description,
    price: input.price,
    image,
    imagePublicId: imagePublicId || null,
    isNew,
    sortOrder: input.sortOrder,
    stock,
    soldOut,
  };
}
