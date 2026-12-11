import { useEffect } from "react"
import { lerConsentimentos, perfilParaApi, type PerfilOnboardingLocal } from "./consentimentos"
import { chamarIA, definirConsentimentoMemoria, salvarPerfilIA } from "./ia"
import { usePreferences } from "./preferences"
import { useAccount } from "./session"

/**
 * Reenvia o consentimento e o perfil quando o servidor da IA não os tem (envio que falhou ou
 * histórico apagado). Sem o aceite de memória, não envia nada.
 */
export async function sincronizarPerfilIA(usuarioId: string, values: Record<string, unknown>) {
  const { memoria, saude } = lerConsentimentos(values)
  const perfil = values.perfil as (PerfilOnboardingLocal & { pulado?: boolean }) | undefined
  if (!perfil || perfil.pulado || !memoria.aceito) return
  const servidor = await chamarIA<{ memoria: boolean; fatos: { origem?: string }[] }>(
    "/chat/usuarios/" + encodeURIComponent(usuarioId) + "/fatos", undefined, { metodo: "GET", timeoutMs: 30_000 })
  if (servidor.memoria && servidor.fatos.some(f => f.origem === "perfil")) return
  await definirConsentimentoMemoria(usuarioId, { memoria: true, saude: saude.aceito })
  await salvarPerfilIA(usuarioId, perfilParaApi(perfil, saude.aceito))
}

/** Confere o perfil no servidor da IA uma vez a cada abertura do app; falha fica para a próxima. */
export function SincronizarPerfilIA() {
  const user = useAccount()
  const { values } = usePreferences()
  useEffect(() => {
    void sincronizarPerfilIA(user.id, values).catch(() => undefined)
  }, [user.id])
  return null
}
