import { describe, expect, it } from "vitest"
import { conversaLonga } from "./chat-response"

describe("aviso de conversa longa", () => {
  it("só aparece depois da janela do modelo escolhido", () => {
    expect(conversaLonga(20)).toBe(false)
    expect(conversaLonga(21)).toBe(true)
    expect(conversaLonga(40, "externo")).toBe(false)
    expect(conversaLonga(41, "externo")).toBe(true)
  })
})
