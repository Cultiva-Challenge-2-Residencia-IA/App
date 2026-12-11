import { Alert, Platform } from "react-native"
import { client } from "./backend"
import {
  comDeepseekNoDocumento,
  requisitar,
  type ConsentimentoMemoria,
  type StatusDaIa,
  type PerfilOnboardingIA,
} from "./ia-core"

export * from "./ia-core"

const baseUrl = process.env.EXPO_PUBLIC_CULTIVA_API_URL

export const timeouts = { chat: 120_000, plano: 120_000, transcricao: 60_000, rotulo: 90_000 }

export async function chamarIA<T>(
  caminho: string,
  corpo?: FormData | object,
  opcoes?: { timeoutMs?: number; metodo?: "GET" | "POST" | "PUT" | "DELETE" },
) {
  if (!baseUrl) throw new Error("Configure EXPO_PUBLIC_CULTIVA_API_URL com o endereço da API de IA.")
  const { data, error } = await client().auth.getSession()
  const token = data.session?.access_token
  if (error || !token) throw new Error("Sua sessão expirou. Entre novamente para usar a IA.")
  return requisitar<T>({
    baseUrl, token, caminho, corpo, metodo: opcoes?.metodo, timeoutMs: opcoes?.timeoutMs ?? timeouts.chat,
    connectionClose: Platform.OS !== "web",
    fetcher: corpo instanceof FormData ? fetchPorXhr : undefined,
  })
}

/** Apaga no servidor da IA o histórico das conversas do usuário (LGPD): é o que o agente lê como contexto. */
export function apagarHistoricoDaIA(usuarioId: string) {
  return chamarIA<{ apagadas: number }>("/chat/usuarios/" + encodeURIComponent(usuarioId), undefined, { metodo: "DELETE", timeoutMs: 30_000 })
}

/** Registra ou revoga o consentimento de memória (e condição de saúde à parte) no backend da IA (#7). */
export function definirConsentimentoMemoria(usuarioId: string, consentimento: ConsentimentoMemoria) {
  return chamarIA<ConsentimentoMemoria>(
    "/chat/usuarios/" + encodeURIComponent(usuarioId) + "/memoria",
    consentimento,
    { metodo: "PUT", timeoutMs: 30_000 },
  )
}

/** Envia os fatos do onboarding (`origem: perfil`) ao backend da IA; requer memória consentida (#7). */
export function salvarPerfilIA(usuarioId: string, perfil: PerfilOnboardingIA) {
  return chamarIA<{ fatos: unknown[] }>(
    "/chat/usuarios/" + encodeURIComponent(usuarioId) + "/perfil",
    perfil,
    { metodo: "PUT", timeoutMs: 30_000 },
  )
}

function pedirConsentimentoDeDocumento() {
  return new Promise<boolean>(resolve =>
    Alert.alert(
      "IA do Cultiva indisponível",
      "O computador que roda a IA do Cultiva está fora do ar. Posso enviar este documento ou foto ao DeepSeek, uma empresa na China, para ele ser lido, e fazer o mesmo com os próximos desta sessão do app.\n\nSe você não autorizar, ele não sai: você pode preencher manualmente ou tentar mais tarde.",
      [
        { text: "Não enviar", style: "cancel", onPress: () => resolve(false) },
        { text: "Enviar ao DeepSeek", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  )
}

/** Leitura de documento com o aceite do DeepSeek (ver `comDeepseekNoDocumento`). */
export async function comAceiteDeDocumento<T>(pedido: (permitirDeepseek: boolean) => Promise<T>): Promise<T> {
  const usuario = (await client().auth.getSession()).data.session?.user.id
  const consultarStatus = () =>
    chamarIA<StatusDaIa>("/chat/status", undefined, { metodo: "GET", timeoutMs: 8_000 }).catch(() => undefined)
  return comDeepseekNoDocumento(pedido, usuario, consultarStatus, pedirConsentimentoDeDocumento)
}

export { apagarCopia, copiaLocal } from "./arquivos"

/** Na web, `file` é o `File` do navegador devolvido pelo seletor: não existe caminho de arquivo para o XMLHttpRequest ler. */
export type Arquivo = { uri: string; name: string; type: string; file?: Blob }

export function formulario(campos: Record<string, string | boolean | Arquivo | undefined>) {
  const dados = new FormData()
  for (const [chave, valor] of Object.entries(campos)) {
    if (valor === undefined) continue
    if (typeof valor === "object") {
      if (Platform.OS === "web") {
        if (!valor.file) throw new Error("Não foi possível ler o arquivo escolhido.")
        dados.append(chave, valor.file, valor.name)
      } else dados.append(chave, valor as unknown as Blob)
    } else dados.append(chave, String(valor))
  }
  return dados
}

/**
 * Envio de formulário com arquivos por XMLHttpRequest. O `fetch` do Expo lê o arquivo inteiro em JavaScript pela
 * API de arquivos, que no Expo Go recusa os arquivos do seletor de documentos ("Missing READ permission"); o
 * XMLHttpRequest do React Native lê o arquivo (`{ uri, name, type }`) pelo lado nativo.
 */
export const fetchPorXhr = ((url: string, init: RequestInit) =>
  new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(init.method ?? "POST", String(url))
    for (const [chave, valor] of Object.entries((init.headers ?? {}) as Record<string, string>)) xhr.setRequestHeader(chave, valor)
    xhr.onload = () => resolve({
      ok: xhr.status >= 200 && xhr.status < 300,
      status: xhr.status,
      json: async () => JSON.parse(xhr.responseText),
    } as Response)
    xhr.onerror = () => reject(new TypeError("falha de rede ao enviar o arquivo"))
    xhr.onabort = () => reject(Object.assign(new Error("abortado"), { name: "AbortError" }))
    init.signal?.addEventListener("abort", () => xhr.abort())
    xhr.send(init.body as XMLHttpRequestBodyInit)
  })) as unknown as typeof fetch

/** Lê um arquivo de texto local pelo lado nativo (XMLHttpRequest), sem a API de arquivos do Expo. */
export function lerTextoLocal(uri: string) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("GET", uri)
    xhr.onload = () => resolve(xhr.responseText)
    xhr.onerror = () => reject(new Error("Não foi possível ler o arquivo."))
    xhr.send()
  })
}
