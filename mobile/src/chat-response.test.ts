import { describe, expect, it } from "vitest"
import { textoDaResposta } from "./chat-response"

describe("textoDaResposta", () => {
  it("mostra áreas, modo lado a lado e redirecionamento no Chat geral", () => {
    expect(textoDaResposta("geral", {
      texto: "Resposta das áreas.",
      areas: ["nutricao", "saude_fisica"],
      modo_sincronizacao: "lado_a_lado",
      redirecionamento: "Pergunte também no chat de Estudos.",
    })).toBe(
      "Áreas que responderam: Nutrição, Saúde física.\n\n" +
      "As respostas aparecem lado a lado porque não foi possível integrá-las.\n\n" +
      "Resposta das áreas.\n\nPergunte também no chat de Estudos.",
    )
  })

  it("não altera a resposta de um chat de área", () => {
    expect(textoDaResposta("nutrition", { texto: "Resposta", areas: ["nutricao"] })).toBe("Resposta")
  })
})
