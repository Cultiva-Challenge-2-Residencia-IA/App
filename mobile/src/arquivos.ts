import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import { randomUUID } from "expo-crypto"

/** Arquivo devolvido por um seletor (documentos ou imagens). `file` só existe na web. */
export type Escolhido = { uri: string; size?: number; fileSize?: number; mimeType?: string; file?: Blob }

/** Cópia do arquivo na pasta de cache do app, para ser apagada depois do envio. Na web não há cópia. */
export function copiaLocal(uri: string): File | undefined {
  return new File(uri)
}

/** Apaga o arquivo temporário do seletor, se estiver na pasta de cache do app. Nunca falha. */
export function apagarCopia(arquivo?: File) {
  try {
    const cache = Paths.cache.uri.replace(/\/$/, "") + "/"
    if (arquivo && arquivo.uri.startsWith(cache) && arquivo.exists) arquivo.delete()
  } catch {
    // arquivo fora do alcance do app: o sistema limpa o cache depois
  }
}

export function tamanhoDe(escolhido: Escolhido) {
  return escolhido.size ?? escolhido.fileSize ?? new File(escolhido.uri).size
}

export function tipoDe(escolhido: Escolhido) {
  return escolhido.mimeType || new File(escolhido.uri).type
}

export function lerBase64(escolhido: Escolhido) {
  return new File(escolhido.uri).base64()
}

export function lerBytes(escolhido: Escolhido): Promise<ArrayBuffer> {
  return new File(escolhido.uri).arrayBuffer()
}

/** Entrega um arquivo ao usuário pelo compartilhamento do sistema (na web, vira um download). */
export async function compartilhar(arquivo: { nome: string; extensao: string; mime: string; texto?: string; base64?: string; uti?: string }) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("O compartilhamento de arquivos está indisponível neste dispositivo.")
  const file = new File(Paths.cache, "cultiva-" + randomUUID() + "." + arquivo.extensao)
  file.create({ overwrite: true })
  try {
    if (arquivo.base64 !== undefined) file.write(arquivo.base64, { encoding: "base64" })
    else file.write(arquivo.texto ?? "")
    await Sharing.shareAsync(file.uri, { mimeType: arquivo.mime, UTI: arquivo.uti })
  } finally {
    if (file.exists) file.delete()
  }
}
