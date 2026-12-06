import type { Message } from "./backend"

type Linha = Pick<Message, "role" | "content" | "created_at">

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

/** Texto da conversa inteira, na ordem em que aconteceu, com quem falou, a hora e as fontes de cada resposta. */
export function formatarConversa(
  agente: string,
  mensagens: Linha[],
  agora: Date = new Date(),
  formatar: (iso: string) => string = dataHora,
): string {
  const blocos = mensagens.map(mensagem =>
    "[" + formatar(mensagem.created_at) + "] " + (mensagem.role === "assistant" ? agente : "Você") + "\n" + mensagem.content.trim())
  return ["Conversa com " + agente, "Copiada em " + formatar(agora.toISOString()), "", ...blocos.flatMap(bloco => [bloco, ""])]
    .join("\n").trimEnd() + "\n"
}
