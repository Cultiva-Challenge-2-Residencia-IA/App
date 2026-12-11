export type AppUpdate = {
  version: string
  notes: string
  apkUrl: string
}

export type Snooze = {
  version: string
  until: number
}

function versionParts(version: string): number[] | undefined {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version.trim())
  return match?.slice(1).map(Number)
}

export function isVersionNewer(latest: string, installed: string): boolean {
  const latestParts = versionParts(latest)
  const installedParts = versionParts(installed)
  if (!latestParts || !installedParts) return false
  for (let index = 0; index < latestParts.length; index++) {
    if (latestParts[index] !== installedParts[index])
      return latestParts[index] > installedParts[index]
  }
  return false
}

export function parseAppUpdate(value: unknown): AppUpdate | undefined {
  if (!value || typeof value !== "object") return
  const release = value as { tag_name?: unknown; body?: unknown; assets?: unknown }
  if (typeof release.tag_name !== "string" || !versionParts(release.tag_name)) return
  if (!Array.isArray(release.assets)) return
  const apk = release.assets.find((asset: unknown) => {
    if (!asset || typeof asset !== "object") return false
    const url = (asset as { browser_download_url?: unknown }).browser_download_url
    return typeof url === "string" &&
      url.startsWith("https://github.com/Cultiva-Challenge-2-Residencia-IA/App/releases/download/") &&
      /\.apk(?:$|[?#])/i.test(url)
  }) as { browser_download_url: string } | undefined
  if (!apk) return
  return {
    version: release.tag_name.replace(/^v/, ""),
    notes: typeof release.body === "string" && release.body.trim()
      ? release.body.trim().slice(0, 500)
      : "Uma nova versão do Cultiva está disponível.",
    apkUrl: apk.browser_download_url,
  }
}

export function parseSnooze(value: string | null): Snooze | undefined {
  if (!value) return
  const separator = value.lastIndexOf("|")
  if (separator < 1) return
  const version = value.slice(0, separator)
  const until = Number(value.slice(separator + 1))
  if (!versionParts(version) || !Number.isFinite(until)) return
  return { version, until }
}

export function isSnoozed(snooze: Snooze | undefined, version: string, now: number): boolean {
  return snooze?.version === version && snooze.until > now
}

export function serializeSnooze(snooze: Snooze): string {
  return `${snooze.version}|${snooze.until}`
}
