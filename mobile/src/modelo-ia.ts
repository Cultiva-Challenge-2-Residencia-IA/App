export type Modelo = "cultiva" | "externo"

/** Textos da escolha, iguais no menu do chat e na tela do primeiro acesso. */
export const MODELOS: Record<Modelo, { titulo: string; descricao: string }> = {
  cultiva: {
    titulo: "IA do Cultiva",
    descricao: "Mais privada: suas mensagens são processadas só nos computadores da equipe. Pode demorar mais e dar respostas menos completas. Lembra cerca de 10 perguntas anteriores.",
  },
  externo: {
    titulo: "IA externa (DeepSeek)",
    descricao: "Pode responder mais rápido e melhor. Suas mensagens e os dados usados na resposta são enviados ao DeepSeek, uma empresa na China. Lembra cerca de 20 perguntas anteriores.",
  },
}

export const VERSAO_DA_ESCOLHA = "2026-12-11"

/** Só há o que escolher quando o servidor oferece a IA externa e a pessoa ainda não escolheu. */
export function precisaEscolherModelo(values: Record<string, unknown>, temEscolha: boolean) {
  return temEscolha && values.ia_modelo !== "cultiva" && values.ia_modelo !== "externo"
}
