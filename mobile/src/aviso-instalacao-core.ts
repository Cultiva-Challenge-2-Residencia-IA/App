export const chaveAvisoInstalacao = "cultiva:aviso-instalacao-dispensado"

export type AmbienteDoNavegador = {
  userAgent: string
  platform: string
  maxTouchPoints: number
  /** App aberto pela Tela de Início (`navigator.standalone` ou `display-mode: standalone`). */
  instalado: boolean
  dispensado: boolean
}

/**
 * O iOS não oferece botão "Instalar" nem deixa o site abrir o menu Compartilhar: o aviso ensina o caminho. Aparece só
 * no iPhone e no iPad (que desde o iPadOS 13 se identifica como Mac com toque), no Safari ou no Chrome do iOS, com o
 * app aberto no navegador e sem a pessoa ter dispensado.
 */
export function deveAvisarInstalacao(ambiente: AmbienteDoNavegador) {
  if (ambiente.instalado || ambiente.dispensado) return false
  const { userAgent, platform, maxTouchPoints } = ambiente
  const dispositivoApple = /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)
  if (!dispositivoApple) return false
  if (/CriOS/.test(userAgent)) return true
  return /Safari\//.test(userAgent) && !/FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(userAgent)
}
