import type { Escolhido } from "./arquivos"

export type { Escolhido }

/** Na web os seletores devolvem um `File` do navegador e não há pasta de cache para limpar. */
export function copiaLocal(_uri: string): undefined {
  return undefined
}

export function apagarCopia(_arquivo?: unknown) {}

export function tamanhoDe(escolhido: Escolhido) {
  return escolhido.size ?? escolhido.fileSize ?? escolhido.file?.size ?? 0
}

export function tipoDe(escolhido: Escolhido) {
  return escolhido.mimeType || escolhido.file?.type || ""
}

export function lerBase64(escolhido: Escolhido) {
  return new Promise<string>((resolve, reject) => {
    if (!escolhido.file) return reject(new Error("Não foi possível ler o arquivo."))
    const leitor = new FileReader()
    leitor.onload = () => resolve(String(leitor.result).split(",")[1] ?? "")
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo."))
    leitor.readAsDataURL(escolhido.file)
  })
}

export async function lerBytes(escolhido: Escolhido) {
  if (!escolhido.file) throw new Error("Não foi possível ler o arquivo.")
  return escolhido.file.arrayBuffer()
}

/** Na web o arquivo é baixado pelo navegador. */
export async function compartilhar(arquivo: { nome: string; extensao: string; mime: string; texto?: string; base64?: string; uti?: string }) {
  const partes = arquivo.base64 !== undefined
    ? [Uint8Array.from(atob(arquivo.base64), caractere => caractere.charCodeAt(0))]
    : [arquivo.texto ?? ""]
  const url = URL.createObjectURL(new Blob(partes, { type: arquivo.mime }))
  const ancora = document.createElement("a")
  ancora.href = url
  ancora.download = arquivo.nome
  document.body.appendChild(ancora)
  ancora.click()
  ancora.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
