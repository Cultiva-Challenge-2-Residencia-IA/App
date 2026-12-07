import { useEffect, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import Svg, { Path } from "./svg"
import { deveAvisarInstalacao } from "./aviso-instalacao-core"
import { usePalette } from "./ui"

function lerAmbiente() {
  const instalado = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia("(display-mode: standalone)").matches
  return { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints, instalado }
}

function IconeCompartilhar({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      style={{ marginBottom: -3 }}>
      <Path d="M12 15V4M8 8l4-4 4 4M6 11H5v9h14v-9h-1" />
    </Svg>
  )
}

/** Ensina a instalar o app pela Tela de Início no iPhone e no iPad, a cada vez que a tela de login é aberta. */
export function AvisoInstalacao() {
  const palette = usePalette()
  const [visivel, setVisivel] = useState(false)
  useEffect(() => setVisivel(deveAvisarInstalacao(lerAmbiente())), [])
  if (!visivel) return null

  // "Agora não" some só até a tela de login ser aberta de novo: sem armazenamento, o aviso volta a cada login novo.
  function dispensar() {
    setVisivel(false)
  }

  return (
    <View accessibilityRole="summary" style={[styles.aviso, { backgroundColor: palette.surface, borderColor: palette.line, borderLeftColor: palette.lime }]}>
      <Text style={[styles.titulo, { color: palette.ink }]}>Use o Cultiva como app</Text>
      <Text style={[styles.texto, { color: palette.ink }]}>
        Toque em <IconeCompartilhar color={palette.ink} /> <Text style={styles.forte}>Compartilhar</Text> e depois em{" "}
        <Text style={styles.forte}>Adicionar à Tela de Início</Text>. O Cultiva abre em tela cheia, como um app.
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Dispensar o aviso de instalação" onPress={dispensar}
        style={({ pressed }) => [styles.dispensar, pressed && styles.pressionado]}>
        <Text style={[styles.link, { color: palette.ink }]}>Agora não</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  aviso: { borderWidth: 1, borderLeftWidth: 4, borderRadius: 14, padding: 14, gap: 6 },
  titulo: { fontSize: 15, fontWeight: "800" },
  texto: { fontSize: 14, lineHeight: 21 },
  forte: { fontWeight: "700" },
  dispensar: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  link: { fontSize: 14, fontWeight: "800", textDecorationLine: "underline" },
  pressionado: { opacity: 0.65 },
})
