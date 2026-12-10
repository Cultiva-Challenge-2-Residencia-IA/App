/** A versão web não agenda notificações locais: o navegador só entrega push com o app aberto ou service worker. */
const indisponivel = "Lembretes funcionam só no app Android. Na versão web eles não estão disponíveis."

export async function getReminders() {
  return { checkin: false, study: false }
}

export async function setReminder(_reminder: "checkin" | "study", enabled: boolean) {
  if (enabled) throw new Error(indisponivel)
}

export async function getWeeklyReminder() {
  return { enabled: false, weekday: 2, time: "09:00" }
}

export async function setWeeklyReminder(_accountId: string, enabled: boolean, _weekday?: number, _time?: string) {
  if (enabled) throw new Error(indisponivel)
}

export async function hasTaskReminder(_id: string) {
  return false
}

export async function setTaskReminder(_id: string, _label: string, date: Date | null) {
  if (date) throw new Error(indisponivel)
}

export async function clearReminders() {}
