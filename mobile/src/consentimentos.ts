import type { PerfilOnboardingIA } from "./ia-core"
import type { ObjetivoCultiva } from "./onboarding-etapas"

// 2026-12-11: o check-in passa a incluir a agenda de hoje até 30 dias e a hora local do aparelho.
export const VERSAO_TERMO_IA = "2026-12-11"

export type ChaveConsentimento =
  | "checkin"
  | "nutricao"
  | "saude_fisica"
  | "estudos"
  | "memoria"
  | "saude"
  | "audio"

export type RegistroConsentimento = {
  aceito: boolean
  atualizado_em: string
  versao_termo: string
}

export type ConsentimentosIA = Record<ChaveConsentimento, RegistroConsentimento>

export type PerfilOnboardingLocal = {
  /** Áreas escolhidas na Etapa 1 do onboarding. Fica só no App, não vai para a API. */
  objetivos?: ObjetivoCultiva[]
  objetivo_alimentar?: string
  padrao_alimentar?: string
  jejum_horarios?: string
  restricao_alergia?: string[]
  objetivo_treino?: string
  frequencia_treino?: string
  atividade_praticada?: string[]
  limitacao_fisica?: string[]
  condicao_saude?: string[]
  horarios_estudo?: string
  concluido_em?: string
  pulado?: boolean
}

const CHAVES: ChaveConsentimento[] = [
  "checkin",
  "nutricao",
  "saude_fisica",
  "estudos",
  "memoria",
  "saude",
  "audio",
]

function registroVazio(): RegistroConsentimento {
  return { aceito: false, atualizado_em: "", versao_termo: VERSAO_TERMO_IA }
}

export function lerConsentimentos(values: Record<string, unknown>): ConsentimentosIA {
  const bruto = (values.consentimentos_ia as Record<string, unknown> | undefined) ?? {}
  const resultado = {} as ConsentimentosIA
  for (const chave of CHAVES) {
    const item = bruto[chave] as Partial<RegistroConsentimento> | undefined
    if (item && typeof item.aceito === "boolean") {
      resultado[chave] = {
        aceito: item.aceito,
        atualizado_em: typeof item.atualizado_em === "string" ? item.atualizado_em : "",
        versao_termo: typeof item.versao_termo === "string" ? item.versao_termo : VERSAO_TERMO_IA,
      }
    } else if (chave === "checkin" && values.share_checkin === true) {
      resultado[chave] = { aceito: true, atualizado_em: "", versao_termo: VERSAO_TERMO_IA }
    } else {
      resultado[chave] = registroVazio()
    }
  }
  if (!resultado.memoria.aceito && resultado.saude.aceito) {
    resultado.saude = { ...resultado.saude, aceito: false }
  }
  return resultado
}

export function atualizarConsentimento(
  atual: ConsentimentosIA,
  chave: ChaveConsentimento,
  aceito: boolean,
  agoraIso = new Date().toISOString(),
): ConsentimentosIA {
  const proximo: ConsentimentosIA = {
    ...atual,
    [chave]: { aceito, atualizado_em: agoraIso, versao_termo: VERSAO_TERMO_IA },
  }
  if (chave === "memoria" && !aceito) {
    proximo.saude = { aceito: false, atualizado_em: agoraIso, versao_termo: VERSAO_TERMO_IA }
  }
  if (chave === "saude" && aceito && !proximo.memoria.aceito) {
    proximo.memoria = { aceito: true, atualizado_em: agoraIso, versao_termo: VERSAO_TERMO_IA }
  }
  return proximo
}

function limparTexto(valor?: string): string | undefined {
  const texto = valor?.trim()
  return texto ? texto : undefined
}

function limparLista(valores?: string[]): string[] {
  return (valores ?? []).map(v => v.trim()).filter(Boolean)
}

/**
 * Converte `preferences.perfil` para o payload aceito por `PUT /chat/usuarios/{id}/perfil`.
 * A condição de saúde nunca é incluída sem consentimento separado (`saudeConsentida`).
 */
export function perfilParaApi(
  perfil: PerfilOnboardingLocal,
  saudeConsentida: boolean,
): PerfilOnboardingIA {
  const payload: PerfilOnboardingIA = {
    objetivo_alimentar: limparTexto(perfil.objetivo_alimentar),
    padrao_alimentar: limparTexto(perfil.padrao_alimentar),
    jejum_horarios: limparTexto(perfil.jejum_horarios),
    restricao_alergia: limparLista(perfil.restricao_alergia),
    objetivo_treino: limparTexto(perfil.objetivo_treino),
    frequencia_treino: limparTexto(perfil.frequencia_treino),
    atividade_praticada: limparLista(perfil.atividade_praticada),
    limitacao_fisica: limparLista(perfil.limitacao_fisica),
    condicao_saude: saudeConsentida ? limparLista(perfil.condicao_saude) : [],
  }
  return payload
}
