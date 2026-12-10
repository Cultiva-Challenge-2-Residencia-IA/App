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
}

export function textoDaResposta(agent: ChatAgent, response: RespostaChatApp) {
  let texto = response.texto.trim()
  const redirecionamento = typeof response.redirecionamento === "string"
    ? response.redirecionamento.trim()
    : ""
  if (redirecionamento && !texto.includes(redirecionamento))
    texto = [texto, redirecionamento].filter(Boolean).join("\n\n")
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
