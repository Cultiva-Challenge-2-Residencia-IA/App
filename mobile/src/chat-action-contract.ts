// Proposta de integração App #43 / backend #215. O backend atual ignora os
// campos adicionais de contexto e ainda não publica a rota de feedback.
export type ItemContextoChat = { id: string; texto: string; data: string }

export type DecisaoChat = "aceitou" | "editou" | "ignorou"

export const chatActionFeedbackPath = "/feedback/chat-action"

export type ChatActionFeedback = {
  resposta_id: string
  indice: number
  tipo: string
  decisao: DecisaoChat
}

export function idRespostaChat(value: unknown) {
  return typeof value === "string" && /^[\w-]{1,100}$/.test(value) ? value : undefined
}
