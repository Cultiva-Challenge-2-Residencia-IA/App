import { describe, expect, it } from "vitest"
import { chatsIndicados } from "./chat-response"

describe("chats indicados na resposta", () => {
  it("acha o chat da área", () => {
    const texto = "Essa parte da pergunta é da área de Saúde Física. Pergunte no chat de Saúde Física ou no chat geral."
    expect(chatsIndicados(texto, "nutrition")).toEqual(["physical"])
  })
  it("acha mais de uma área e ignora o chat atual", () => {
    const texto = "Ok.\n\nEssa parte da pergunta é das áreas de Nutrição e Saúde Física. Pergunte na aba correspondente."
    expect(chatsIndicados(texto, "nutrition")).toEqual(["physical"])
  })
  it("não indica nada sem o aviso", () => {
    expect(chatsIndicados("A Saúde Física estuda isso.", "nutrition")).toEqual([])
  })
})
