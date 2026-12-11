import { useEffect } from "react"
import { Platform, View } from "react-native"
import { Tabs } from "expo-router"
import { OnboardingInicialModal } from "../../src/onboarding-perfil"
import { SincronizarPerfilIA } from "../../src/sincronizar-perfil"
import { Preferences } from "../../src/preferences"
import { NotebookProvider } from "../../src/notebook-data"
import { useAccount } from "../../src/session"
import { tones, usePalette } from "../../src/ui"
import { Icon, type IconName } from "../../src/icons"
import { useWeeklyNotification } from "../../src/use-weekly-notification"

const tabs = [
  { name: "today", title: "Hoje", icon: "home" },
  { name: "agents", title: "Agentes", icon: "spark" },
  { name: "agenda", title: "Agenda", icon: "calendar" },
  { name: "records", title: "Registros", icon: "record" },
  { name: "profile", title: "Perfil", icon: "user" },
] as const satisfies ReadonlyArray<{ name: string; title: string; icon: IconName }>

function Navigation() {
  const colors = usePalette()
  const account = useAccount()
  useWeeklyNotification(account.id)
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return
    document.documentElement.style.backgroundColor = colors.hero
    document.body.style.backgroundColor = colors.hero
    return () => {
      document.documentElement.style.backgroundColor = "#f1eee5"
      document.body.style.backgroundColor = "#f1eee5"
    }
  }, [colors.hero])
  return (
    <View style={{ flex: 1, backgroundColor: colors.hero }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          animation: "none",
          sceneStyle: { backgroundColor: colors.paper },
          tabBarActiveTintColor: colors.lime,
          tabBarInactiveTintColor: tones.quietOnCanvas,
          tabBarStyle: { backgroundColor: colors.hero, borderTopWidth: 0 },
          tabBarLabelStyle: { fontWeight: "600", fontSize: 12 },
        }}
      >
        {tabs.map(tab => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{
            title: tab.title,
            tabBarHideOnKeyboard: tab.name === "agents",
            tabBarIcon: ({ focused, size }) => (
              <Icon name={tab.icon} color={focused ? colors.lime : tones.quietOnCanvas} size={size} />
            ),
          }} />
        ))}
        <Tabs.Screen name="weekly-report" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none" }, title: "Resumo semanal" }} />
      </Tabs>
    </View>
  )
}

export default function TabsLayout() {
  const account = useAccount()
  return (
    <Preferences>
      <NotebookProvider key={account.id}>
        <Navigation />
        <OnboardingInicialModal />
        <SincronizarPerfilIA />
      </NotebookProvider>
    </Preferences>
  )
}
