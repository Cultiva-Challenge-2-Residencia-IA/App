import { describe, expect, it } from "vitest"

import {
  detectRiskSignal,
  validateCheckIn,
  validateAgeConsent,
  validatePassword,
  validateRegistration,
} from "./validation"

describe("registration validation", () => {
  it("accepts a valid local account", () => {
    expect(() =>
      validateRegistration("Ana Silva", "ana@example.com", "segredo"),
    ).not.toThrow()
  })

  it("rejects incomplete account data", () => {
    expect(() =>
      validateRegistration("", "ana@example.com", "segredo"),
    ).toThrow()

    expect(() => validateRegistration("Ana", "invalid", "segredo")).toThrow()

    expect(() =>
      validateRegistration("Ana", "ana@example.com", "123"),
    ).toThrow()
  })

  it("uses the same six-character minimum for password changes and recovery", () => {
    expect(() => validatePassword("123456")).not.toThrow()
    expect(() => validatePassword("12345")).toThrow(
      "A senha precisa ter pelo menos 6 caracteres.",
    )
  })

  it("requires an explicit declaration of adulthood", () => {
    expect(() => validateAgeConsent(true)).not.toThrow()
    expect(() => validateAgeConsent(false)).toThrow(
      "Confirme que você tem 18 anos ou mais.",
    )
  })
})

describe("check-in validation", () => {
  it("accepts bounded wellbeing values", () => {
    expect(() =>
      validateCheckIn({
        userId: "user-1",

        water: 6,

        mood: 4,

        energy: 3,

        stress: 2,

        priority: "Estudar",
      }),
    ).not.toThrow()
  })

  describe("risk signal detection", () => {
    it("detects direct self-harm language without flagging ordinary text", () => {
      expect(detectRiskSignal("Estou pensando em me machucar")).toBe(true)
      expect(detectRiskSignal("Hoje quero organizar meus estudos")).toBe(false)
    })
  })

  it("rejects invalid ranges and missing priority", () => {
    expect(() =>
      validateCheckIn({
        userId: "user-1",

        water: 11,

        mood: 4,

        energy: 3,

        stress: 2,

        priority: "Estudar",
      }),
    ).toThrow()

    expect(() =>
      validateCheckIn({
        userId: "user-1",

        water: 6,

        mood: 4,

        energy: 3,

        stress: 2,

        priority: " ",
      }),
    ).toThrow()
  })
})
