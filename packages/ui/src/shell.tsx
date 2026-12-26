import { useEffect, useId, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Languages, SunMoon } from 'lucide-react'
import { messages } from './messages'
import { InspectedNode, SetInspectedNode } from './inspection'
import { rootTheme, saveAppearance, subscribeAppearance } from './theme'
import type {
  Appearance,
  AppearanceSwitcherProps,
  Locale,
  LocaleSwitcherProps,
  SiteShellProps,
} from './types'

export function AppearanceSwitcher({ theme, locale }: AppearanceSwitcherProps) {
  const t = messages[locale]
  const name = useId()
  const [appearance, setAppearance] = useState<Appearance>(() => rootTheme() ?? 'system')
  useEffect(() => subscribeAppearance(theme, setAppearance), [theme])
  return (
    <Popover.Root>
      <Popover.Trigger className="kg-control" aria-label={t.appearance} title={t.appearance}>
        <SunMoon />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label={t.appearance} lang={locale} className="kg-pop" sideOffset={8} collisionPadding={8}>
          <fieldset>
            <legend>{t.appearance}</legend>
            {(['system', 'light', 'dark'] as const).map((value) => (
              <label key={value} className="kg-row">
                <input
                  type="radio"
                  name={name}
                  value={value}
                  checked={value === appearance}
                  onChange={() => {
                    saveAppearance(theme, value)
                    setAppearance(value)
                  }}
                />
                {t[value]}
              </label>
            ))}
          </fieldset>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function LocaleSwitcher({ locale, onLocaleChange }: LocaleSwitcherProps) {
  return (
    <label className="kg-locale kg-row">
      <Languages aria-hidden size={18} />
      <select
        aria-label={messages[locale].language}
        value={locale}
        onChange={(e) => onLocaleChange(e.target.value as Locale)}
      >
        <option value="zh" lang="zh">
          中文
        </option>
        <option value="en" lang="en">
          English
        </option>
        <option value="ja" lang="ja">
          日本語
        </option>
      </select>
    </label>
  )
}

export function SiteShell({ brand, locale, navigation, theme, onLocaleChange, children }: SiteShellProps) {
  const target = useId()
  const [inspected, setInspected] = useState<string>()
  return (
    <div className="kg-site" lang={locale}>
      <a href={`#${target}`} className="kg-skip">
        {messages[locale].skip}
      </a>
      <header className="kg-mast">
        <div className="kg-brand kg-row">{brand}</div>
        <nav className="kg-row">{navigation}</nav>
        <div className="kg-controls kg-row">
          <AppearanceSwitcher {...{ locale, theme }} />
          <LocaleSwitcher {...{ locale, onLocaleChange }} />
        </div>
      </header>
      <main tabIndex={-1} id={target}>
        <SetInspectedNode value={setInspected}>
          <InspectedNode value={inspected}>{children}</InspectedNode>
        </SetInspectedNode>
      </main>
    </div>
  )
}
