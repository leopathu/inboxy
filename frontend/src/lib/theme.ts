export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'color-scheme'

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function getStoredThemePreference(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Ignore storage access errors
  }
  return 'system'
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === 'system' ? getSystemTheme() : preference
}

export function applyThemePreference(preference: ThemePreference): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
  if (meta) {
    meta.content = preference === 'system' ? 'light dark' : preference
  }
  const resolved = resolveTheme(preference)
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, preference)
    }
  } catch {
    // Still apply visually even if storage is unavailable
  }
  applyThemePreference(preference)
}

export function toggleRenderedTheme(currentPreference: ThemePreference): ThemePreference {
  const rendered = resolveTheme(currentPreference)
  const target: ResolvedTheme = rendered === 'dark' ? 'light' : 'dark'
  const system = getSystemTheme()
  const next: ThemePreference = target === system ? 'system' : target
  setThemePreference(next)
  return next
}
