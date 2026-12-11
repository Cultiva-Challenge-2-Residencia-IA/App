import { describe, expect, it } from "vitest"
import { MODELOS, precisaEscolherModelo } from "./modelo-ia"

describe("escolha do modelo", () => {
  it("é pedida quando o servidor oferece a IA externa e ainda não houve escolha", () => {
    expect(precisaEscolherModelo({}, true)).toBe(true)
    expect(precisaEscolherModelo({ ia_modelo: "outro" }, true)).toBe(true)
  })

  it("não é pedida sem a IA externa no servidor", () => {
    expect(precisaEscolherModelo({}, false)).toBe(false)
  })

  it("não é pedida de novo a quem já escolheu", () => {
    expect(precisaEscolherModelo({ ia_modelo: "cultiva" }, true)).toBe(false)
    expect(precisaEscolherModelo({ ia_modelo: "externo" }, true)).toBe(false)
  })

  it("diz para onde vão os dados na IA externa", () => {
    expect(MODELOS.externo.descricao).toContain("DeepSeek, uma empresa na China")
  })
})
