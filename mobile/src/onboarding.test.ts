import { describe, expect, it, vi } from "vitest"
import { requisitar } from "./ia-core"
import {
  atualizarPerfil, escolherPermissao, escolhasDoPerfil, lerPerfil, respostasAutorizadas,
  sincronizarConsentimentoMemoria, termosDoPerfil, ultimoConsentimento,
} from "./onboarding"

const respostas = {
  objetivoCheckin: "Ter mais energia",
  objetivoNutricao: "Planejar refeições",
  alergias: "Amendoim",
  atividade: "Caminhada",
  condicaoSaude: "Condição de exemplo",
  horariosEstudo: "Terça às 18h",
}
const agora = "2026-12-08T15:00:00.000Z"

describe("perfil e consentimentos", () => {
  it("nega por padrão, inclusive para contas com a opção anterior de check-in", () => {
    const perfil = lerPerfil({ share_checkin: true, respostas })
    expect(respostasAutorizadas(perfil)).toEqual({})
  })

  it("projeta apenas os campos das áreas autorizadas", () => {
    const vazio = lerPerfil(undefined)
    const escolhas = { ...escolhasDoPerfil(vazio), nutricao: true, estudos: true }
    const perfil = atualizarPerfil(vazio, escolhas, respostas)
    expect(perfil.respostas.atividade).toBe("Caminhada")
    expect(respostasAutorizadas(perfil)).toEqual({
      objetivoNutricao: "Planejar refeições",
      alergias: "Amendoim",
      horariosEstudo: "Terça às 18h",
    })
  })

  it("exige consentimento de saúde separado, área física e memória confirmada", () => {
    const vazio = lerPerfil(undefined)
    const base = { ...escolhasDoPerfil(vazio), treino: true, memoria: true }
    const semSaude = atualizarPerfil(vazio, base, respostas)
    expect(semSaude.respostas).not.toHaveProperty("condicaoSaude")
    expect(respostasAutorizadas({ ...semSaude, respostas, memoriaPendente: false })).toEqual({ atividade: "Caminhada" })

    const comSaude = atualizarPerfil(semSaude, { ...base, saude: true }, respostas)
    expect(respostasAutorizadas(comSaude)).not.toHaveProperty("condicaoSaude")
    expect(respostasAutorizadas({ ...comSaude, memoriaPendente: false })).toEqual({
      atividade: "Caminhada", condicaoSaude: "Condição de exemplo",
    })
    const semArea = atualizarPerfil({ ...comSaude, memoriaPendente: false }, { ...base, treino: false, saude: true })
    expect(respostasAutorizadas(semArea)).toEqual({})
  })

  it("não reaproveita um consentimento de versão anterior", () => {
    const perfil = lerPerfil({
      respostas,
      consentimentos: [{ permissao: "nutricao", autorizado: true, registradoEm: agora, versao: "0.9" }],
    })
    expect(respostasAutorizadas(perfil)).toEqual({})
  })

  it("preserva o aceite anterior e registra a revogação com data, hora e versão", () => {
    const vazio = lerPerfil(undefined)
    const escolhas = { ...escolhasDoPerfil(vazio), checkin: true }
    const perfil = atualizarPerfil(vazio, escolhas, respostas, agora)
    const depois = "2026-12-08T16:00:00.000Z"
    const revogado = atualizarPerfil(perfil, { ...escolhas, checkin: false }, undefined, depois)
    expect(ultimoConsentimento(revogado, "checkin")).toEqual({
      permissao: "checkin", autorizado: false, registradoEm: depois, versao: termosDoPerfil,
    })
    expect(revogado.consentimentos).toEqual([...perfil.consentimentos, ultimoConsentimento(revogado, "checkin")])
    expect(respostasAutorizadas(revogado)).toEqual({})
  })

  it("revoga a memória e a condição de saúde pelo contrato da API", async () => {
    const vazio = lerPerfil(undefined)
    const escolhas = { ...escolhasDoPerfil(vazio), treino: true, memoria: true, saude: true }
    const perfil = { ...atualizarPerfil(vazio, escolhas, respostas), memoriaPendente: false }
    const revogado = atualizarPerfil(perfil, escolherPermissao(escolhas, "memoria", false))
    expect(revogado.memoriaPendente).toBe(true)
    expect(revogado.revogacaoPendente).toBe(true)
    expect(revogado.respostas).not.toHaveProperty("condicaoSaude")
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ memoria: false, saude: false })),
    )
    await sincronizarConsentimentoMemoria("usuario", revogado, (caminho, corpo) =>
      requisitar({ baseUrl: "https://api.exemplo", token: "t", metodo: "PUT", caminho, corpo, timeoutMs: 100, fetcher }),
    )
    expect(fetcher).toHaveBeenCalledWith("https://api.exemplo/chat/usuarios/usuario/memoria", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ memoria: false, saude: false }),
    }))
    await expect(sincronizarConsentimentoMemoria("usuario", revogado, async () => ({ memoria: true, saude: true })))
      .rejects.toThrow("não confirmou")
  })
})
