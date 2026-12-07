import { Alert, Platform, type AlertButton, type AlertOptions } from "react-native"

/**
 * O `Alert.alert` do react-native-web é um no-op: sem este adaptador, as confirmações da versão web somem.
 * Com um botão só vira `window.alert`; com dois ou mais vira `window.confirm`, em que OK aciona o último botão que
 * não é de cancelamento e Cancelar aciona o botão de cancelamento (ou `onDismiss`).
 */
export function alertaParaWeb(titulo: string, mensagem?: string, botoes?: AlertButton[], opcoes?: AlertOptions) {
  const texto = mensagem ? titulo + "\n\n" + mensagem : titulo
  const lista = botoes ?? []
  if (lista.length < 2) {
    window.alert(texto)
    lista[0]?.onPress?.()
    return
  }
  const cancelar = lista.find(botao => botao.style === "cancel")
  const confirmar = [...lista].reverse().find(botao => botao.style !== "cancel")
  if (window.confirm(texto)) confirmar?.onPress?.()
  else if (cancelar?.onPress) cancelar.onPress()
  else opcoes?.onDismiss?.()
}

export function instalarAlertaWeb() {
  if (Platform.OS === "web") Alert.alert = alertaParaWeb
}
