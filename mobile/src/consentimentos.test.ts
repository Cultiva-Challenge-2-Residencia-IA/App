import { describe, expect, it } from "vitest"
import {
  atualizarConsentimento,
  lerConsentimentos,
  perfilParaApi,
  VERSAO_TERMO_IA,
} from "./consentimentos"

describe("consentimentos granulares (#7)", () => {
  it("inicia tudo desligado por padrão e migra share_checkin legado", () => {
    const padrao = lerConsentimentos({})
    expect(padrao.checkin.aceito).toBe(false)
    expect(padrao.nutricao.aceito).toBe(false)
    expect(padrao.saude_fisica.aceito).toBe(false)
    expect(padrao.estudos.aceito).toBe(false)
    expect(padrao.memoria.aceito).toBe(false)
    expect(padrao.saude.aceito).toBe(false)

    const legado = lerConsentimentos({ share_checkin: true })
    expect(legado.checkin.aceito).toBe(true)
    expect(legado.nutricao.aceito).toBe(false)
  })

  it("registra data/hora e versão do termo ao aceitar ou revogar", () => {
    const inicial = lerConsentimentos({})
    const comMemoria = atualizarConsentimento(inicial, "memoria", true, "2026-12-08T11:00:00Z")
    expect(comMemoria.memoria).toEqual({
      aceito: true,
      atualizado_em: "2026-12-08T11:00:00Z",
      versao_termo: VERSAO_TERMO_IA,
    })

    const comSaude = atualizarConsentimento(comMemoria, "saude", true, "2026-12-08T11:01:00Z")
    expect(comSaude.saude.aceito).toBe(true)

    // Revogar memória revoga saúde automaticamente
    const revogado = atualizarConsentimento(comSaude, "memoria", false, "2026-12-08T11:02:00Z")
    expect(revogado.memoria.aceito).toBe(false)
    expect(revogado.saude.aceito).toBe(false)
  })

  it("nunca envia condição de saúde sem consentimento de saúde", () => {
    const perfil = {
      objetivo_alimentar: "mais energia",
      restricao_alergia: ["lactose", " "],
      condicao_saude: ["diabetes"],
      horarios_estudo: "19h às 21h",
    }

    const semSaude = perfilParaApi(perfil, false)
    expect(semSaude.condicao_saude).toEqual([])
    expect(semSaude.restricao_alergia).toEqual(["lactose"])
    expect("horarios_estudo" in semSaude).toBe(false)

    const comSaude = perfilParaApi(perfil, true)
    expect(comSaude.condicao_saude).toEqual(["diabetes"])
  })
})
