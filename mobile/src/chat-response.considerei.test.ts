import { describe, expect, it } from "vitest"
import { registrosConsiderados, textoDaResposta } from "./chat-response"

describe("registros considerados", () => {
  it("lista os nomes sem repetir e ignora a data", () => {
    expect(registrosConsiderados({ nutricao: ["data_local", "checkin.agua"], saude_fisica: ["checkin.agua"] }))
      .toBe("Considerei do app: água de hoje.")
  })
  it("não acrescenta nada sem registros", () => {
    expect(textoDaResposta("nutrition", { texto: "Oi", contexto_campos_entregues: {} })).toBe("Oi")
  })
})
