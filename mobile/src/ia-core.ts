export class IaErro extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = "IaErro"
  }
}

export class IaLocalIndisponivel extends IaErro {
  constructor(readonly externoDisponivel: boolean, readonly limiteExterno = false) {
    super("A IA local não está disponível agora.", 503)
    this.name = "IaLocalIndisponivel"
  }
}

export class MemoriaNaoConsentida extends IaErro {
  constructor(message = "Aceite o uso de memória antes de salvar o perfil.") {
    super(message, 409)
    this.name = "MemoriaNaoConsentida"
  }
}

export type ConsentimentoMemoria = { memoria: boolean; saude: boolean }

export type PerfilOnboardingIA = {
  objetivo_alimentar?: string | null
  padrao_alimentar?: string | null
  jejum_horarios?: string | null
  restricao_alergia?: string[]
  objetivo_treino?: string | null
  frequencia_treino?: string | null
  atividade_praticada?: string[]
  limitacao_fisica?: string[]
  condicao_saude?: string[]
}

export type PedidoIA = {
  baseUrl: string
  token: string
  caminho: string
  corpo?: FormData | object
  metodo?: "GET" | "POST" | "PUT" | "DELETE"
  timeoutMs: number
  connectionClose?: boolean
  fetcher?: typeof fetch
}

function detalhe(corpo: unknown): string | undefined {
  const valor = (corpo as { detail?: unknown } | null)?.detail
  return typeof valor === "string" && valor.trim() ? valor : undefined
}

export function erroDaResposta(status: number, corpo: unknown): IaErro {
  if (status === 401) return new IaErro("Sua sessão expirou. Entre novamente para usar a IA.", 401)
  if (status === 409) {
    const dados = corpo as { codigo?: unknown } | null
    if (dados?.codigo === "memoria_nao_consentida") return new MemoriaNaoConsentida(detalhe(corpo))
  }
  if (status === 429) return new IaErro("Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.", 429)
  if (status === 503) {
    const dados = corpo as { codigo?: unknown; externo_disponivel?: unknown; limite_externo?: unknown } | null
    if (dados?.codigo === "ia_local_indisponivel")
      return new IaLocalIndisponivel(dados.externo_disponivel === true, dados.limite_externo === true)
    return new IaErro("O serviço de IA está indisponível agora. Tente de novo em instantes.", 503)
  }
  const texto = detalhe(corpo)
  if (status >= 500) return new IaErro("O serviço de IA falhou. Tente de novo em instantes.", status)
  return new IaErro(texto ?? "Não foi possível processar o pedido.", status)
}

export async function requisitar<T>(pedido: PedidoIA): Promise<T> {
  const enviar = pedido.fetcher ?? fetch
  const controle = new AbortController()
  const prazo = setTimeout(() => controle.abort(), pedido.timeoutMs)
  const metodo = pedido.metodo ?? "POST"
  const formulario = typeof FormData !== "undefined" && pedido.corpo instanceof FormData
  const semCorpo = metodo === "GET" || metodo === "DELETE" || pedido.corpo === undefined
  try {
    const resposta = await enviar(pedido.baseUrl.replace(/\/+$/, "") + pedido.caminho, {
      method: metodo,
      headers: {
        Authorization: "Bearer " + pedido.token,
        Accept: "application/json",
        ...(pedido.connectionClose ? { Connection: "close" } : {}),
        ...(formulario || semCorpo ? {} : { "Content-Type": "application/json" }),
      },
      body: semCorpo ? undefined : formulario ? (pedido.corpo as FormData) : JSON.stringify(pedido.corpo),
      signal: controle.signal,
    })
    const corpo = await resposta.json().catch(() => null)
    if (!resposta.ok) throw erroDaResposta(resposta.status, corpo)
    return corpo as T
  } catch (erro) {
    if (erro instanceof IaErro) throw erro
    if (controle.signal.aborted)
      throw new IaErro("A IA demorou demais para responder. Tente de novo.")
    const causa = erro instanceof Error ? erro.message : String(erro)
    throw new IaErro("Não foi possível falar com o serviço de IA. Verifique a conexão. (" + causa.slice(0, 160) + ")")
  } finally {
    clearTimeout(prazo)
  }
}

export type Rotulo = {
  tem_tabela?: boolean
  base?: string
  porcao?: string | null
  nutrientes?: { nutriente: string; unidade: string; por_100: string | null; por_porcao: string | null }[]
  nao_confirmados?: string[]
  alto_em?: string[]
  avisos?: string[]
  resposta_fixa?: string | null
}

const selos: Record<string, string> = {
  acucares_adicionados: "açúcares adicionados",
  gorduras_saturadas: "gorduras saturadas",
  sodio: "sódio",
}

export function formatarRotulo(rotulo: Rotulo): string {
  if (rotulo.resposta_fixa) return rotulo.resposta_fixa
  const linhas: string[] = []
  if (rotulo.porcao) linhas.push("Porção: " + rotulo.porcao)
  for (const n of rotulo.nutrientes ?? []) {
    if (n.por_100 === null && n.por_porcao === null) continue
    const partes = [
      n.por_100 !== null ? n.por_100 + " " + n.unidade + " por " + (rotulo.base ?? "100 g") : "",
      n.por_porcao !== null ? n.por_porcao + " " + n.unidade + " por porção" : "",
    ].filter(Boolean)
    linhas.push(n.nutriente + ": " + partes.join("; "))
  }
  if (rotulo.nao_confirmados?.length)
    linhas.push("Sem número confirmado (confira na embalagem): " + rotulo.nao_confirmados.join(", "))
  if (rotulo.alto_em?.length)
    linhas.push("Selo ALTO EM: " + rotulo.alto_em.map(campo => selos[campo] ?? campo).join(", "))
  if (rotulo.avisos?.length) linhas.push("", ...rotulo.avisos)
  return linhas.join("\n")
}

/** Uma conversa contínua por usuário e agente: o backend guarda o histórico e o agente lembra o contexto. */
export function conversaId(usuario: string, agente: string) {
  return usuario + ":" + agente
}

const marcadorDeFontes = "\n\nFontes:\n"

export function comFontes(texto: string, citacoes?: string[]) {
  const fontes = (citacoes ?? []).map(item => item.trim()).filter(Boolean)
  return fontes.length ? texto + marcadorDeFontes + fontes.join("\n\n") : texto
}

export function separarFontes(conteudo: string): { texto: string; fontes: string[] } {
  const posicao = conteudo.lastIndexOf(marcadorDeFontes)
  if (posicao < 0) return { texto: conteudo, fontes: [] }
  const fontes = conteudo.slice(posicao + marcadorDeFontes.length).split(/\n{2,}/).map(item => item.trim()).filter(Boolean)
  return fontes.length ? { texto: conteudo.slice(0, posicao), fontes } : { texto: conteudo, fontes: [] }
}

let consentidoPara: string | undefined

/** Só para os testes: apaga o consentimento da sessão. */
export function reiniciarConsentimento() {
  consentidoPara = undefined
}

export function consentiuGroqNaSessao(usuario: string | undefined) {
  return !!usuario && consentidoPara === usuario
}

export type AvisoStatusIa = "groq" | "local-retornou" | undefined

export function avisoStatusIa(iaLocal: boolean, statusAnterior: boolean | undefined): AvisoStatusIa {
  if (!iaLocal) return "groq"
  return statusAnterior === false ? "local-retornou" : undefined
}

export type ContextoDaIa = "chat" | "documento"

export const mensagemLimiteExterno = "O limite de uso da IA externa foi atingido agora. Tente de novo em alguns segundos."

export function mensagemSemIa(recusou: boolean, contexto: ContextoDaIa) {
  const motivo = recusou
    ? "A IA do Cultiva está indisponível agora e você não autorizou o envio a uma IA externa."
    : "A IA do Cultiva está indisponível agora."
  if (contexto === "documento") return motivo + " Você pode preencher manualmente por enquanto."
  return motivo + (recusou ? " Tente de novo mais tarde ou autorize quando for pedido." : " Tente de novo mais tarde.")
}

/**
 * Executa o pedido. Com o consentimento da sessão, já envia `permitir_externo=true` (o servidor usa o Ollama
 * primeiro e só recorre ao Groq se ele estiver fora). Sem consentimento e com a IA local fora, pergunta uma vez
 * por sessão; recusando ou sem reserva externa, falha com o motivo, sem resposta extrativa.
 */
export async function comConsentimentoDaSessao<T>(
  pedido: (permitirExterno: boolean) => Promise<T>,
  usuario: string | undefined,
  perguntar: () => Promise<boolean>,
  contexto: ContextoDaIa = "chat",
  aoConsentir?: () => void,
): Promise<T> {
  const consentido = !!usuario && consentidoPara === usuario
  try {
    return await pedido(consentido)
  } catch (erro) {
    if (!(erro instanceof IaLocalIndisponivel)) throw erro
    if (erro.limiteExterno) throw new IaErro(mensagemLimiteExterno, 503)
    if (!consentido && erro.externoDisponivel && (await perguntar())) {
      consentidoPara = usuario
      aoConsentir?.()
      return pedido(true)
    }
    throw new IaErro(mensagemSemIa(!consentido && erro.externoDisponivel, contexto), 503)
  }
}
