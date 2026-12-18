import { useEffect, useRef, useState } from "react"
// @ts-ignore - CSS imports are handled by the extension bundler
import "./popup.css"
import {
  DEFAULT_FILTER_SETTINGS,
  FILTER_SETTINGS_KEY,
  FILTER_SITES,
  normalizeFilterSettings,
  type FilterMode,
  type FilterSettings
} from "./settings"

const extensionApi = (globalThis as typeof globalThis & {
  chrome: {
    storage: {
      local: {
        get(key: string, callback: (items: Record<string, unknown>) => void): void
        set(items: Record<string, unknown>, callback: () => void): void
      }
    }
    runtime: {
      lastError?: { message: string }
    }
  }
}).chrome

const FILTER_MODES: Array<{
  id: FilterMode
  label: string
  description: string
}> = [
  {
    id: "block",
    label: "We Hate fucking AI",
    description: "Hide posts after analysis identifies AI-generated or manipulated content."
  },
  {
    id: "blur",
    label: "Blur AI & fake posts",
    description: "Keep posts visible, but blur them after analysis flags them."
  },
  {
    id: "off",
    label: "Off",
    description: "Show all posts without filtering."
  }
]

function IndexPopup() {
  const [settings, setSettings] = useState(DEFAULT_FILTER_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState("")
  const [error, setError] = useState("")
  const saveSequence = useRef(0)

  useEffect(() => {
    let active = true

    extensionApi.storage.local.get(FILTER_SETTINGS_KEY, (stored) => {
      const storageError = extensionApi.runtime.lastError
      if (!active) return

      if (storageError) {
        setError(`Could not load preferences: ${storageError.message}`)
      } else {
        setSettings(normalizeFilterSettings(stored[FILTER_SETTINGS_KEY]))
      }

      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  const saveSettings = (nextSettings: FilterSettings) => {
    const previousSettings = settings
    const requestSequence = ++saveSequence.current
    setSettings(nextSettings)
    setError("")
    setSaveState("Saving…")

    extensionApi.storage.local.set(
      { [FILTER_SETTINGS_KEY]: nextSettings },
      () => {
        if (requestSequence !== saveSequence.current) return

        const storageError = extensionApi.runtime.lastError

        if (storageError) {
          setSettings(previousSettings)
          setError(`Could not save preferences: ${storageError.message}`)
          setSaveState("")
          return
        }

        setError("")
        setSaveState("Saved")
      }
    )
  }

  return (
    <div className="popup">
      <header className="popup-header">
        <div className="brand-icon" aria-hidden="true">L</div>
        <div>
          <div className="brand-name">LarpCheck</div>
          <div className="brand-caption">Content filter</div>
        </div>
      </header>

      <section className="settings-section">
        <h1>AI & fake content</h1>
        <p className="section-description">
          Choose how detected posts should appear.
        </p>

        <div className="mode-options" role="radiogroup" aria-label="Content filter mode">
          {FILTER_MODES.map((mode) => (
            <label
              className={`mode-option${settings.mode === mode.id ? " selected" : ""}`}
              key={mode.id}
            >
              <input
                type="radio"
                name="filter-mode"
                value={mode.id}
                checked={settings.mode === mode.id}
                disabled={loading}
                onChange={() =>
                  saveSettings({ ...settings, mode: mode.id })
                }
              />
              <span className="mode-copy">
                <span className="mode-label">{mode.label}</span>
                <span className="mode-description">{mode.description}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="settings-section websites-section">
        <h2>Selected websites</h2>
        <p className="section-description">
          Apply the filter on these sites.
        </p>

        <div className="site-options">
          {FILTER_SITES.map((site) => (
            <label className="site-option" key={site.id}>
              <input
                type="checkbox"
                checked={settings.sites[site.id]}
                disabled={loading}
                onChange={(event) =>
                  saveSettings({
                    ...settings,
                    sites: {
                      ...settings.sites,
                      [site.id]: event.target.checked
                    }
                  })
                }
              />
              <span>{site.label}</span>
            </label>
          ))}
        </div>
      </section>

      <p className="service-note">
        Start the configured LarpWare API before analyzing content.
      </p>

      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="save-state" aria-live="polite">
        {loading ? "Loading preferences…" : saveState}
      </div>
    </div>
  )
}

export default IndexPopup
