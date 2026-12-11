import { useEffect, useRef } from "react"
import { Alert, AppState } from "react-native"
import Constants from "expo-constants"
import * as Linking from "expo-linking"
import * as Notifications from "expo-notifications"
import Storage from "./armazenamento"
import "./notification-handler"
import { isSnoozed, isVersionNewer, parseAppUpdate, parseSnooze, serializeSnooze, type AppUpdate } from "./app-update-core"

const releaseUrl = "https://api.github.com/repos/Cultiva-Challenge-2-Residencia-IA/App/releases/latest"
const snoozeKey = "cultiva:app-update:snooze"
const lastNotifiedKey = "cultiva:app-update:last-notified-version"
const permissionPromptKey = "cultiva:app-update:last-permission-prompt-version"
const snoozeDuration = 24 * 60 * 60 * 1000

async function fetchLatestUpdate(): Promise<AppUpdate | undefined> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8_000)
  try {
    const response = await fetch(releaseUrl, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error("Não foi possível consultar os releases do GitHub.")
    return parseAppUpdate(await response.json())
  } finally {
    clearTimeout(timeout)
  }
}

async function notifyUpdate(update: AppUpdate) {
  if (await Storage.getItem(lastNotifiedKey) === update.version) return
  let permission = await Notifications.getPermissionsAsync()
  if (!permission.granted) {
    if (!permission.canAskAgain || await Storage.getItem(permissionPromptKey) === update.version) return
    await Storage.setItem(permissionPromptKey, update.version)
    permission = await Notifications.requestPermissionsAsync()
  }
  if (!permission.granted) return
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `Cultiva ${update.version} disponível`,
      body: "Abra o aplicativo para baixar a nova versão.",
      data: { apkUrl: update.apkUrl },
    },
    trigger: null,
  })
  await Storage.setItem(lastNotifiedKey, update.version)
}

function showUpdate(update: AppUpdate, installedVersion: string, alertVisible: { current: boolean }) {
  const message = [
    `A versão ${update.version} está disponível (versão instalada: ${installedVersion}).`,
    update.notes,
    "Para instalar, talvez seja necessário permitir apps de fontes desconhecidas no Android.",
  ].join("\n\n")
  alertVisible.current = true
  Alert.alert("Atualização do Cultiva", message, [
    {
      text: "Depois",
      style: "cancel",
      onPress: () => {
        alertVisible.current = false
        void Storage.setItem(snoozeKey, serializeSnooze({ version: update.version, until: Date.now() + snoozeDuration }))
          .catch(() => Alert.alert("Não foi possível adiar", "Tente novamente mais tarde."))
      },
    },
    {
      text: "Atualizar",
      onPress: () => {
        alertVisible.current = false
        void Linking.openURL(update.apkUrl).catch(() =>
          Alert.alert("Não foi possível iniciar o download", "Tente novamente mais tarde."),
        )
      },
    },
  ], {
    cancelable: false,
    onDismiss: () => { alertVisible.current = false },
  })
}

export function AppUpdate() {
  const checking = useRef(false)
  const alertVisible = useRef(false)

  useEffect(() => {
    let mounted = true
    let previousState = AppState.currentState

    const check = async () => {
      if (checking.current) return
      checking.current = true
      try {
        const installedVersion = Constants.expoConfig?.version
        if (!installedVersion) return
        const update = await fetchLatestUpdate()
        if (!update || !isVersionNewer(update.version, installedVersion)) return
        const [storedSnooze, lastNotified] = await Promise.all([
          Storage.getItem(snoozeKey),
          Storage.getItem(lastNotifiedKey),
        ])
        if (isSnoozed(parseSnooze(storedSnooze), update.version, Date.now())) return
        try {
          if (lastNotified !== update.version) await notifyUpdate(update)
        } catch {
          // A notification failure must not hide the in-app update prompt.
        }
        if (!mounted || AppState.currentState !== "active" || alertVisible.current) return
        showUpdate(update, installedVersion, alertVisible)
      } catch {
        // The release check is optional and must never block app startup.
      } finally {
        checking.current = false
      }
    }

    void check()
    const subscription = AppState.addEventListener("change", state => {
      const resumed = previousState !== "active" && state === "active"
      previousState = state
      if (resumed) void check()
    })
    return () => {
      mounted = false
      subscription.remove()
    }
  }, [])

  return null
}
