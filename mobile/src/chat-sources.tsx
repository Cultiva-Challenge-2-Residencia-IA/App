import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { ChatMarkdown } from "./chat-markdown"
import { usePalette } from "./ui"

export function ChatSources({ sources }: { sources: string[] }) {
  const colors = usePalette()
  const [open, setOpen] = useState(false)
  if (!sources.length) return null
  const label = (open ? "Ocultar fontes" : "Mostrar fontes") + " (" + sources.length + ")"
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.line, marginTop: 6, paddingTop: 6 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={label}
        onPress={() => setOpen(value => !value)} hitSlop={8} style={{ paddingVertical: 4 }}>
        <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "700" }}>{(open ? "▾ " : "▸ ") + label}</Text>
      </Pressable>
      {open && <ChatMarkdown text={sources.join("\n\n")} />}
    </View>
  )
}
