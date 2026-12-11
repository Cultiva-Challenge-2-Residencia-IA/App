import type { ChatAgent } from "./backend"

const nomesDasAreas: Record<string, string> = {
  nutricao: "Nutrição",
  saude_fisica: "Saúde física",
  estudos: "Estudos",
}

export type RespostaChatApp = {
  texto: string
  citacoes?: string[]
  acoes?: unknown
  resposta_id?: unknown
  areas?: unknown
  modo_sincronizacao?: unknown
  redirecionamento?: unknown
  contexto_campos_entregues?: unknown
}

const nomesDosRegistros: Record<string, string> = {
  "checkin.humor": "humor de hoje",
  "checkin.energia": "energia de hoje",
  "checkin.estresse": "estresse de hoje",
  "checkin.agua": "água de hoje",
  "checkin.atividade": "atividade de hoje",
  "checkin.prioridade": "prioridade de hoje",
  "checkin.agenda": "agenda de hoje",
  "checkin.agenda_mes": "agenda do mês",
  "nutricao.refeicoes": "plano alimentar",
  "nutricao.registros": "refeições de hoje",
  "treino.treino_ativo": "treino ativo",
  "treino.progresso": "progresso do treino de hoje",
  "estudos.materias": "matérias",
  "estudos.tarefas_proximas": "tarefas de estudo",
}

/** "Considerei do app: ..." com os registros que a API entregou ao assistente; vazio sem nenhum. */
export function registrosConsiderados(campos: unknown) {
  if (!campos || typeof campos !== "object") return ""
  const nomes = Object.values(campos as Record<string, unknown>)
    .flatMap(lista => Array.isArray(lista) ? lista : [])
    .map(campo => nomesDosRegistros[String(campo)])
    .filter(Boolean)
  const unicos = [...new Set(nomes)]
  return unicos.length ? "Considerei do app: " + unicos.join(", ") + "." : ""
}

export function textoDaResposta(agent: ChatAgent, response: RespostaChatApp) {
  let texto = response.texto.trim()
  const redirecionamento = typeof response.redirecionamento === "string"
    ? response.redirecionamento.trim()
    : ""
  if (redirecionamento && !texto.includes(redirecionamento))
    texto = [texto, redirecionamento].filter(Boolean).join("\n\n")
  texto = [texto, registrosConsiderados(response.contexto_campos_entregues)].filter(Boolean).join("\n\n")
  if (agent !== "geral") return texto

  const areas = Array.isArray(response.areas)
    ? response.areas
      .filter((area): area is string => typeof area === "string")
      .map(area => nomesDasAreas[area] ?? area)
    : []
  const detalhes = [
    areas.length ? "Áreas que responderam: " + areas.join(", ") + "." : "",
    response.modo_sincronizacao === "lado_a_lado"
      ? "As respostas aparecem lado a lado porque não foi possível integrá-las."
      : "",
  ].filter(Boolean)
  return [...detalhes, texto].filter(Boolean).join("\n\n")
}

const chatDaArea: [string, ChatAgent][] = [["Nutrição", "nutrition"], ["Saúde Física", "physical"], ["Estudos", "study"]]

/** Chats indicados pelo aviso "Essa parte da pergunta é da área de ..." que a API escreve na resposta. */
export function chatsIndicados(texto: string, atual: ChatAgent): ChatAgent[] {
  const areas = /Essa parte da pergunta é d(?:a área|as áreas) de (.+?)\. Pergunte/i.exec(texto)?.[1].toLowerCase()
  if (!areas) return []
  return chatDaArea.filter(([nome, chat]) => chat !== atual && areas.includes(nome.toLowerCase())).map(([, chat]) => chat)
}

/** Mensagens que o servidor da IA considera por modelo (CULTIVA_JANELA_HISTORICO e _EXTERNO). */
export const JANELA_DO_HISTORICO = { cultiva: 20, externo: 40 } as const

/** Se a conversa passou da janela: o assistente deixa de considerar as mensagens mais antigas. */
export function conversaLonga(mensagens: number, modelo: keyof typeof JANELA_DO_HISTORICO = "cultiva") {
  return mensagens > JANELA_DO_HISTORICO[modelo]
}
