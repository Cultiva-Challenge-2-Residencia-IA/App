import { describe, expect, it } from "vitest"
import { formatarConversa } from "./chat-export"

const formatar = (iso: string) => iso.slice(0, 16).replace("T", " ")

describe("formatarConversa", () => {
  it("lista as mensagens em ordem, com quem falou, a hora e as fontes da resposta", () => {
    const texto = formatarConversa("Nutrição", [
      { role: "user", content: "Quanta fibra devo comer?", created_at: "2026-12-06T10:00:00Z" },
      { role: "assistant", content: "Resposta. ¹\n\nFontes:\n¹ Guia, p. 59", created_at: "2026-12-06T10:01:00Z" },
    ], new Date("2026-12-06T12:00:00Z"), formatar)
    expect(texto).toBe([
      "Conversa com Nutrição",
      "Copiada em 2026-12-06 12:00",
      "",
      "[2026-12-06 10:00] Você",
      "Quanta fibra devo comer?",
      "",
      "[2026-12-06 10:01] Nutrição",
      "Resposta. ¹",
      "",
      "Fontes:",
      "¹ Guia, p. 59",
      "",
    ].join("\n"))
  })

  it("sem mensagens, só o cabeçalho", () => {
    expect(formatarConversa("Saúde física", [], new Date("2026-12-06T12:00:00Z"), formatar))
      .toBe("Conversa com Saúde física\nCopiada em 2026-12-06 12:00\n")
  })
})
