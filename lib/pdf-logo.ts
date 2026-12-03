import type { jsPDF } from "jspdf"

export async function prepareLogoForPdf(
  logo: string | null | undefined,
): Promise<string | null> {
  if (!logo) return null

  const image = new Image()
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error("Não foi possível carregar o logótipo da empresa."))
    image.src = logo
  })
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error("O logótipo da empresa não contém uma imagem válida.")
  }

  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Não foi possível preparar o logótipo para o documento.")

  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL("image/png")
}

export function addLogoToPdf(
  pdf: jsPDF,
  logo: string | null,
  box: { x: number; y: number; width: number; height: number },
) {
  if (!logo) return

  const dimensions = pdf.getImageProperties(logo)
  const scale = Math.min(
    box.width / dimensions.width,
    box.height / dimensions.height,
  )
  const width = dimensions.width * scale
  const height = dimensions.height * scale
  pdf.addImage(
    logo,
    "PNG",
    box.x + (box.width - width) / 2,
    box.y + (box.height - height) / 2,
    width,
    height,
  )
}
