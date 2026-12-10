export const maxAudioSeconds = 120
export const maxAudioText = 4000

export type AudioReview =
  | { status: "review"; text: string }
  | { status: "confirmed" }
  | { status: "blocked"; text: string }

export function readAudioReply(value: unknown, stage: "transcricao" | "confirmacao"): AudioReview {
  const reply = value as {
    bloqueado?: boolean; resposta_fixa?: string; texto?: string; requer_confirmacao?: boolean; confirmado?: boolean
  } | undefined
  const fixed = typeof reply?.resposta_fixa === "string" ? reply.resposta_fixa.trim() : ""
  if (reply?.bloqueado === true || fixed) {
    return { status: "blocked", text: fixed || "Seu registro precisa de atenção. Procure apoio de alguém de confiança." }
  }
  if (stage === "confirmacao" && reply?.confirmado === true) return { status: "confirmed" }
  if (stage === "transcricao" && reply?.requer_confirmacao === true && typeof reply.texto === "string" &&
      reply.texto.trim() && reply.texto.trim().length <= maxAudioText) return { status: "review", text: reply.texto.trim() }
  throw new Error("A revisão de áudio não pôde ser concluída.")
}

export async function confirmAudio(text: string, gate: (editedText: string) => Promise<unknown>,
  save: (editedText: string) => Promise<void>) {
  const edited = text.trim()
  if (!edited || edited.length > maxAudioText) throw new Error("Revise o texto antes de confirmar.")
  const result = readAudioReply(await gate(edited), "confirmacao")
  if (result.status === "confirmed") await save(edited)
  return result
}
