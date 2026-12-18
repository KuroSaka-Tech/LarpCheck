export const FILTER_SETTINGS_KEY = "larpcheckFilterSettings"

export const FILTER_SITES = [
  {
    id: "x",
    label: "X / Twitter",
    hostnames: ["x.com", "twitter.com"]
  },
  {
    id: "reddit",
    label: "Reddit",
    hostnames: ["reddit.com"]
  },
  {
    id: "quora",
    label: "Quora",
    hostnames: ["quora.com"]
  }
] as const

export type FilterSiteId = (typeof FILTER_SITES)[number]["id"]
export type FilterMode = "off" | "block" | "blur"

export type FilterSettings = {
  mode: FilterMode
  sites: Record<FilterSiteId, boolean>
}

export const DEFAULT_FILTER_SETTINGS: FilterSettings = {
  mode: "off",
  sites: {
    x: true,
    reddit: true,
    quora: true
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function normalizeFilterSettings(value: unknown): FilterSettings {
  const settings = isRecord(value) ? value : {}
  const sites = isRecord(settings.sites) ? settings.sites : {}
  const mode =
    settings.mode === "block" || settings.mode === "blur"
      ? settings.mode
      : "off"

  return {
    mode,
    sites: {
      x: typeof sites.x === "boolean" ? sites.x : true,
      reddit: typeof sites.reddit === "boolean" ? sites.reddit : true,
      quora: typeof sites.quora === "boolean" ? sites.quora : true
    }
  }
}

export function getFilterSite(hostname: string): FilterSiteId | null {
  const normalizedHostname = hostname.toLowerCase()

  const site = FILTER_SITES.find(({ hostnames }) =>
    hostnames.some(
      (host) =>
        normalizedHostname === host ||
        normalizedHostname.endsWith(`.${host}`)
    )
  )

  return site?.id ?? null
}
