import { useState } from "react"
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { MODELOS, type Modelo } from "./modelo-ia"
import { Button, Status, usePalette } from "./ui"

/** Primeira entrada num chat: a pessoa escolhe a IA padrão. Não fecha sem uma opção. */
export function EscolhaDoModelo({ iaLocal, busy, error, onEscolher }: {
  iaLocal?: boolean
  busy: boolean
  error?: string
  onEscolher: (modelo: Modelo) => void
}) {
  const colors = usePalette()
  const [marcado, setMarcado] = useState<Modelo>()
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.fundo}>
        <View accessibilityViewIsModal style={[styles.cartao, { backgroundColor: colors.paper }]}>
          <ScrollView contentContainerStyle={styles.conteudo}>
            <Text accessibilityRole="header" style={[styles.titulo, { color: colors.ink }]}>Qual IA você quer usar?</Text>
            <Text style={[styles.texto, { color: colors.muted }]}>
              Ela vira o padrão dos seus chats. Dá para trocar quando quiser no menu (+) de cada chat.
            </Text>
            {(Object.keys(MODELOS) as Modelo[]).map(modelo => (
              <Pressable key={modelo} accessibilityRole="radio" accessibilityState={{ checked: marcado === modelo }}
                onPress={() => setMarcado(modelo)}
                style={[styles.opcao, { backgroundColor: colors.surface, borderColor: marcado === modelo ? colors.ink : colors.line }]}>
                <Text style={[styles.opcaoTitulo, { color: colors.ink }]}>
                  {(marcado === modelo ? "● " : "○ ") + MODELOS[modelo].titulo}
                </Text>
                <Text style={[styles.texto, { color: colors.ink }]}>{MODELOS[modelo].descricao}</Text>
                {modelo === "cultiva" && iaLocal === false && (
                  <Text style={[styles.texto, { color: colors.muted }]}>Ela está fora do ar agora.</Text>
                )}
              </Pressable>
            ))}
            {marcado === "externo" && (
              <Text style={[styles.texto, { color: colors.ink }]}>
                Ao confirmar, você concorda com esse envio, inclusive dos dados de saúde que autorizou compartilhar.
              </Text>
            )}
            {!!error && <Status error={error} />}
            <Button label="Confirmar" disabled={!marcado || busy} onPress={() => marcado && onEscolher(marcado)} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 16 },
  cartao: { width: "100%", maxWidth: 480, maxHeight: "92%", borderRadius: 20 },
  conteudo: { padding: 20, gap: 12 },
  titulo: { fontSize: 20, fontWeight: "800" },
  texto: { fontSize: 14, lineHeight: 20 },
  opcao: { borderWidth: 2, borderRadius: 14, padding: 14, gap: 6 },
  opcaoTitulo: { fontSize: 16, fontWeight: "700" },
})
