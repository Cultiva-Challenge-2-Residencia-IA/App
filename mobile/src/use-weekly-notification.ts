import { useEffect } from "react"
import { useRouter } from "expo-router"
import { DEFAULT_ACTION_IDENTIFIER, clearLastNotificationResponseAsync, useLastNotificationResponse } from "expo-notifications"
import { weeklyReminderId } from "./reminders"

export function useWeeklyNotification(accountId: string) {
  const router = useRouter()
  const response = useLastNotificationResponse()
  useEffect(() => {
    const request = response?.notification.request
    if (response?.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER || request?.identifier !== weeklyReminderId) return
    const { data } = request.content
    if (data?.screen !== "weekly-report" || data.accountId !== accountId) return
    router.navigate({ pathname: "/weekly-report", params: { opened: String(response.notification.date) } })
    void clearLastNotificationResponseAsync().catch(() => {})
  }, [accountId, response, router])
}
