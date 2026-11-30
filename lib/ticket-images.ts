export const MAX_TICKET_IMAGE_BYTES = 1024 * 1024;
export const MAX_TICKET_IMAGES_PER_MESSAGE = 2;

export type TicketImageInput = {
  fileName: string;
  mimeType: string;
  byteSize: number;
  base64Data: string;
};

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function parseTicketImages(value: unknown): { images?: TicketImageInput[]; error?: string } {
  if (value === undefined) return { images: [] };
  if (!Array.isArray(value) || value.length > MAX_TICKET_IMAGES_PER_MESSAGE) {
    return { error: `Pode anexar no máximo ${MAX_TICKET_IMAGES_PER_MESSAGE} imagens por mensagem.` };
  }

  const images: TicketImageInput[] = [];

  for (const image of value) {
    if (
      typeof image !== "object" ||
      image === null ||
      !("dataUrl" in image) ||
      !("fileName" in image) ||
      typeof image.dataUrl !== "string" ||
      typeof image.fileName !== "string"
    ) {
      return { error: "Um dos anexos é inválido." };
    }

    if (image.dataUrl.length > Math.ceil(MAX_TICKET_IMAGE_BYTES * 4 / 3) + 64 || image.fileName.length > 200) {
      return { error: "O anexo excede o tamanho permitido." };
    }

    const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.dataUrl);
    if (!match || !allowedImageTypes.has(match[1])) {
      return { error: "Anexe apenas imagens JPG, PNG, WebP ou GIF válidas." };
    }

    const decoded = Buffer.from(match[2], "base64");
    if (decoded.length === 0 || decoded.length > MAX_TICKET_IMAGE_BYTES) {
      return { error: "Cada imagem deve ter no máximo 1 MB." };
    }
    if (!matchesImageType(decoded, match[1])) {
      return { error: "O conteúdo do ficheiro não corresponde a uma imagem válida." };
    }

    images.push({
      fileName: image.fileName.replace(/[\u0000-\u001f]/g, "").slice(0, 120) || "imagem",
      mimeType: match[1],
      byteSize: decoded.length,
      base64Data: decoded.toString("base64"),
    });
  }

  return { images };
}

function matchesImageType(data: Buffer, mimeType: string) {
  if (mimeType === "image/jpeg") {
    return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimeType === "image/webp") {
    return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  }
  return mimeType === "image/gif" && ["GIF87a", "GIF89a"].includes(data.toString("ascii", 0, 6));
}
