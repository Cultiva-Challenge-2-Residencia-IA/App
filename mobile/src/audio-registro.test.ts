import { describe, expect, it, vi } from "vitest"
import { confirmAudio, readAudioReply } from "./audio-registro"
import { atualizarConsentimento, lerConsentimentos } from "./consentimentos"

describe("registro por áudio", () => {
  it("exibe uma proposta de transcrição sem gravar o texto", () => {
    expect(readAudioReply({ texto: "Transcrição", requer_confirmacao: true }, "transcricao"))
      .toEqual({ status: "review", text: "Transcrição" })
    expect(() => readAudioReply({ texto: "Sem portão confirmado" }, "transcricao")).toThrow()
  })

  it("salva o texto editado apenas após passar pelo portão de confirmação", async () => {
    const save = vi.fn()
    const gate = vi.fn(async () => ({ confirmado: true, texto: "Texto diferente da revisão" }))
    await confirmAudio("Texto revisado", gate, save)
    expect(gate).toHaveBeenCalledExactlyOnceWith("Texto revisado")
    expect(save).toHaveBeenCalledExactlyOnceWith("Texto revisado")
    expect(gate.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0])
  })

  it("bloqueia salvamento se a revisão aciona risco ou se o servidor não autorizou", async () => {
    const save = vi.fn()
    const blocked = { bloqueado: true, resposta_fixa: "Mensagem de acolhimento", texto: "privado" }
    expect(readAudioReply(blocked, "transcricao")).toEqual({ status: "blocked", text: "Mensagem de acolhimento" })
    await expect(confirmAudio("Revisão", async () => ({ ...blocked, confirmado: true }), save))
      .resolves.toMatchObject({ status: "blocked" })
    await expect(confirmAudio("Revisão", async () => ({}), save)).rejects.toThrow()
    expect(save).not.toHaveBeenCalled()
  })

  it("exige consentimento independente e permite a revogação", () => {
    const original = lerConsentimentos({ share_checkin: true })
    expect(original.audio.aceito).toBe(false)
    const allowed = atualizarConsentimento(original, "audio", true)
    const revoked = atualizarConsentimento(allowed, "audio", false)
    expect(lerConsentimentos({ consentimentos_ia: revoked }).audio.aceito).toBe(false)
    expect(revoked.checkin.aceito).toBe(true)
  })
})
