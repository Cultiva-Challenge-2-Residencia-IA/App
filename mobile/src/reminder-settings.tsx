import { useEffect, useState } from "react"
import { Platform } from "react-native"
import { getReminders, setReminder, getWeeklyReminder, setWeeklyReminder } from "./reminders"
import { ProfileSection, SettingsToggle } from "./profile-view"
import { Button, Copy, Row, Status, useAction } from "./ui"
import { TimeField } from "./date-time-field"
import { useAccount } from "./session"
import { validOptionalTime } from "./local-date"

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]

export function ReminderSettings() {
  const [values, setValues] =
    useState<Awaited<ReturnType<typeof getReminders>>>()
  const action = useAction()
  const account = useAccount()
  const [weekly, setWeekly] = useState<Awaited<ReturnType<typeof getWeeklyReminder>>>()
  const [weekday, setWeekday] = useState(2)
  const [time, setTime] = useState("09:00")
  async function load() {
    const [daily, schedule] = await Promise.all([getReminders(), getWeeklyReminder()])
    setValues(daily)
    setWeekly(schedule)
    setWeekday(schedule.weekday)
    setTime(schedule.time)
  }
  function saveWeekly(enabled: boolean) {
    void action.run(async () => {
      await setWeeklyReminder(account.id, enabled, weekday, time)
      setWeekly({ enabled, weekday, time })
    })
  }
  useEffect(() => {
    void action.run(load)
  }, [])
  return (
    <ProfileSection>
      <Copy muted label="Horários locais deste aparelho" />
      {values &&
        (["checkin", "study"] as const).map((key) => (
          <SettingsToggle
            key={key}
            label={key === "checkin" ? "Check-in às 9h" : "Revisão às 18h"}
            enabled={values[key]}
            disabled={action.busy}
            change={enabled =>
              void action.run(async () => {
                await setReminder(key, enabled)
                await load()
              })
            }
          />
        ))}
      {Platform.OS === "web" ? <Copy muted label="Abra o resumo semanal em Hoje. O lembrete automático é agendado no app Android." />
        : weekly && <>
          <SettingsToggle label="Lembrete do resumo semanal" enabled={weekly.enabled}
            disabled={action.busy || (!weekly.enabled && (!time || !validOptionalTime(time)))} change={saveWeekly} />
          <Row>{weekdays.map((label, index) => <Button key={label} label={label}
            selected={weekday === index + 1} disabled={action.busy} onPress={() => setWeekday(index + 1)} />)}</Row>
          <TimeField label="Horário do resumo" value={time} onChange={setTime} />
          {weekly.enabled && (weekly.weekday !== weekday || weekly.time !== time) && <Button label="Salvar horário"
            disabled={action.busy || !time || !validOptionalTime(time)} onPress={() => saveWeekly(true)} />}
        </>}
      <Status {...action} />
      {!!action.error && (
        <Button
          label="Atualizar lembretes"
          onPress={() => void action.run(load)}
        />
      )}
    </ProfileSection>
  )
}
