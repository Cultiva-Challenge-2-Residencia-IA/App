import { Alert } from "react-native"
import { File, Paths } from "expo-file-system"
import { client } from "./backend"
import { IaLocalIndisponivel, requisitar } from "./ia-core"

export * from "./ia-core"

const baseUrl = process.env.EXPO_PUBLIC_CULTIVA_API_URL

export const timeouts = { chat: 120_000, plano: 120_000, transcricao: 60_000, rotulo: 90_000 }

export async function chamarIA<T>(
  caminho: string,
  corpo?: FormData | object,
  opcoes?: { timeoutMs?: number; metodo?: "POST" | "DELETE" },
) {
  if (!baseUrl) throw new Error("Configure EXPO_PUBLIC_CULTIVA_API_URL com o endereço da API de IA.")
  const { data, error } = await client().auth.getSession()
  const token = data.session?.access_token
  if (error || !token) throw new Error("Sua sessão expirou. Entre novamente para usar a IA.")
  return requisitar<T>({
    baseUrl, token, caminho, corpo, metodo: opcoes?.metodo, timeoutMs: opcoes?.timeoutMs ?? timeouts.chat,
    fetcher: corpo instanceof FormData ? fetchPorXhr : undefined,
  })
}

/** Apaga no servidor da IA o histórico das conversas do usuário (LGPD): é o que o agente lê como contexto. */
export function apagarHistoricoDaIA(usuarioId: string) {
  return chamarIA<{ apagadas: number }>("/chat/usuarios/" + encodeURIComponent(usuarioId), undefined, { metodo: "DELETE", timeoutMs: 30_000 })
}

function pedirConsentimento() {
  return new Promise<boolean>(resolve =>
    Alert.alert(
      "Enviar ao provedor externo?",
      "A IA local não está disponível agora. Posso enviar este conteúdo ao Groq, um provedor externo nos EUA, para fazer a leitura. Você revisa o resultado antes de salvar.",
      [
        { text: "Preencher manualmente", style: "cancel", onPress: () => resolve(false) },
        { text: "Enviar ao Groq", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  )
}

/** Executa o pedido; se a IA local estiver fora e o provedor externo existir, pergunta e repete com consentimento. */
export async function comConsentimento<T>(pedido: (permitirExterno: boolean) => Promise<T>): Promise<T> {
  try {
    return await pedido(false)
  } catch (erro) {
    if (!(erro instanceof IaLocalIndisponivel)) throw erro
    if (erro.externoDisponivel && (await pedirConsentimento())) return pedido(true)
    throw new Error("A IA local está indisponível. Preencha manualmente por enquanto.")
  }
}

export type Arquivo = { uri: string; name: string; type: string }

export function formulario(campos: Record<string, string | boolean | Arquivo | undefined>) {
  const dados = new FormData()
  for (const [chave, valor] of Object.entries(campos)) {
    if (valor === undefined) continue
    if (typeof valor === "object") dados.append(chave, valor as unknown as Blob)
    else dados.append(chave, String(valor))
  }
  return dados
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
