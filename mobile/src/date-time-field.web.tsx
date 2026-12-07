import { useState, type CSSProperties } from "react"
import { View } from "react-native"
import { Button, Copy, usePalette } from "./ui"
import { localDay, validDay } from "./local-date"

function Entrada({ label, tipo, value, onChange }: {
  label: string
  tipo: "date" | "time"
  value: string
  onChange: (valor: string) => void
}) {
  const color = usePalette()
  const [focado, setFocado] = useState(false)
  const estilo: CSSProperties = {
    flex: 1,
    minHeight: 48,
    boxSizing: "border-box",
    border: "1px solid " + color.muted,
    borderRadius: 10,
    padding: "0 12px",
    fontSize: 16,
    fontFamily: "inherit",
    background: color.paper,
    color: color.ink,
    colorScheme: parseInt(color.paper.slice(1, 3), 16) < 128 ? "dark" : "light",
    outline: focado ? "2px solid " + color.ink : "none",
  }
  return (
    <input
      type={tipo}
      aria-label={label}
      value={value}
      onChange={evento => onChange(evento.target.value)}
      onFocus={() => setFocado(true)}
      onBlur={() => setFocado(false)}
      style={estilo}
    />
  )
}

/** Campo de data que guarda o valor como AAAA-MM-DD, usando o seletor do navegador. */
export function DateField({ label, value, onChange }: {
  label: string
  value: string
  onChange: (day: string) => void
}) {
  return (
    <View style={{ gap: 4 }}>
      <Copy label={label} />
      <View style={{ flexDirection: "row" }}>
        <Entrada label={label} tipo="date" value={validDay(value) ? value : localDay()}
          onChange={valor => { if (validDay(valor)) onChange(valor) }} />
      </View>
    </View>
  )
}

/** Campo de horário que guarda o valor como HH:MM, ou "" quando é opcional e está vazio. */
export function TimeField({ label, value, onChange, optional }: {
  label: string
  value: string
  onChange: (time: string) => void
  optional?: boolean
}) {
  return (
    <View style={{ gap: 4 }}>
      <Copy label={label} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Entrada label={label} tipo="time" value={value} onChange={onChange} />
        {optional && !!value && (
          <Button label={"Remover " + label.toLowerCase()} icon="close" iconOnly selected={false} onPress={() => onChange("")} />
        )}
      </View>
    </View>
  )
}
