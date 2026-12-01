import { useState } from "react"
import { Platform, Pressable, StyleSheet, Text, View } from "react-native"
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker"
import { Button, Copy, usePalette } from "./ui"
import { Icon } from "./icons"
import { localDay, validDay } from "./local-date"

const dayLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "long", year: "numeric" })

function dayToDate(day: string) {
  return new Date((validDay(day) ? day : localDay()) + "T12:00:00")
}

function timeToDate(time: string) {
  const date = new Date()
  const [hours, minutes] = /^\d{2}:\d{2}$/.test(time) ? time.split(":").map(Number) : [date.getHours(), 0]
  date.setHours(hours, minutes, 0, 0)
  return date
}

function dateToTime(date: Date) {
  return [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, "0")).join(":")
}

/** Shows the value as a button and opens the native picker: a dialog on Android, an inline picker on iOS. */
function PickerField({ label, mode, display, value, placeholder, onPick, onClear }: {
  label: string
  mode: "date" | "time"
  display: string
  value: Date
  placeholder?: boolean
  onPick: (date: Date) => void
  onClear?: () => void
}) {
  const color = usePalette()
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const dark = parseInt(color.paper.slice(1, 3), 16) < 128

  function press() {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value,
        mode,
        is24Hour: true,
        onValueChange: (_event, date) => onPick(date),
      })
    } else {
      // The spinner starts on the suggested time, so opening it on an empty field picks that time.
      if (!open && placeholder) onPick(value)
      setOpen(!open)
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <Copy label={label} />
      <View style={styles.line}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ": " + display}
          accessibilityHint={"Abre o seletor de " + (mode === "date" ? "data" : "horário")}
          accessibilityState={{ expanded: Platform.OS === "ios" ? open : undefined }}
          onPress={press}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.field,
            {
              borderColor: color.muted,
              backgroundColor: color.paper,
              outlineColor: color.ink,
              outlineWidth: focused ? 2 : 0,
            },
          ]}
        >
          <Icon name={mode === "date" ? "calendar" : "clock"} color={color.muted} size={20} />
          <Text style={[styles.value, { color: placeholder ? color.muted : color.ink }]}>{display}</Text>
        </Pressable>
        {onClear && !placeholder && (
          <Button label={"Remover " + label.toLowerCase()} icon="close" iconOnly selected={false} onPress={() => {
            setOpen(false)
            onClear()
          }} />
        )}
      </View>
      {Platform.OS === "ios" && open && (
        <View style={{ gap: 8 }}>
          <DateTimePicker
            value={value}
            mode={mode}
            display={mode === "date" ? "inline" : "spinner"}
            locale="pt-BR"
            themeVariant={dark ? "dark" : "light"}
            accentColor={color.accent}
            onValueChange={(_event, date) => onPick(date)}
          />
          <Button label="Concluir" selected={false} onPress={() => setOpen(false)} />
        </View>
      )}
    </View>
  )
}

/** Date field storing the value as AAAA-MM-DD. */
export function DateField({ label, value, onChange }: {
  label: string
  value: string
  onChange: (day: string) => void
}) {
  const date = dayToDate(value)
  return (
    <PickerField
      label={label}
      mode="date"
      value={date}
      display={dayLabel.format(date)}
      onPick={picked => onChange(localDay(picked))}
    />
  )
}

/** Time field storing the value as HH:MM, or "" when optional and empty. */
export function TimeField({ label, value, onChange, optional }: {
  label: string
  value: string
  onChange: (time: string) => void
  optional?: boolean
}) {
  return (
    <PickerField
      label={label}
      mode="time"
      value={timeToDate(value)}
      display={value || "Sem horário"}
      placeholder={!value}
      onPick={picked => onChange(dateToTime(picked))}
      onClear={optional ? () => onChange("") : undefined}
    />
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  field: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  value: { fontSize: 16 },
})
