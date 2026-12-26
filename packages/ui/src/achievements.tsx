import { useState } from 'react'
import { Flag, LocateFixed, LockKeyhole } from 'lucide-react'
import { EditorialShell } from './editorial'
import { translate } from './guidebook'
import { messages } from './messages'
import type { AchievementsViewProps } from './types'

export function AchievementsView({
  locale,
  achievements,
  completed,
  onCompletionChange,
  onLocateInChart,
  locateLabel,
  onGoalChange,
}: AchievementsViewProps) {
  const text = translate(locale)
  const t = messages[locale]
  const [reveal, setReveal] = useState(false)
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  function toggle(id: string) {
    const next = new Set(revealed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setRevealed(next)
  }
  const caveat = text([
    '已核对剧情标记，实际解锁请以 Steam 为准。',
    'The story marker is verified. Check Steam for the actual unlock.',
    '物語の印は確認済み。実績の解除はSteamで確認する。',
  ])
  const stories = achievements.filter((item) => item.exitId)
  const sharedNote = stories.length > 1 && stories.every((item) => text(item.unlockHint).endsWith(caveat))
  const count = achievements.filter((item) => completed.has(item.id)).length
  const progress = text(['已解锁', 'Unlocked', '解除済み'])
  return (
    <EditorialShell locale={locale} title={text(['Steam 成就', 'Steam achievements', 'Steam 実績'])}>
      <p>
        {text([
          '手动勾选已解锁的成就。进度不会与 Steam 同步。',
          'Check off achievements as you unlock them. This list does not sync with Steam.',
          '解除した実績を手動でチェック。Steam との同期は行わない。',
        ])}
      </p>
      {sharedNote && (
        <p>
          {text(['剧情成就', 'Story achievements', 'ストーリー実績'])} · {caveat}
        </p>
      )}
      <div className="kg-row kg-progress">
        <span role="status">
          {progress} · {count} / {achievements.length}
        </span>
        {achievements.length > 0 && <progress aria-label={progress} value={count} max={achievements.length} />}
        <label className="kg-row">
          <input
            type="checkbox"
            checked={reveal}
            onChange={(event) => {
              setReveal(event.currentTarget.checked)
              setRevealed(new Set())
            }}
          />
          {t.showSpoilers}
        </label>
      </div>
      <ul className="kg-achievements">
        {achievements.map(({ id, hidden, title, description, unlockHint, exitId }, index) => {
          const concealed = hidden && !reveal && !revealed.has(id)
          const hint = text(unlockHint)
          const advice = exitId && sharedNote ? hint.slice(0, -caveat.length).trimEnd() : hint
          const anonymous = text(['隐藏成就', 'Hidden achievement', '隠し実績']) + ' ' + (index + 1)
          return (
            <li key={id}>
              <h2>
                {concealed ? (
                  <span className="kg-row">
                    <LockKeyhole aria-hidden size={16} />
                    {anonymous}
                    {completed.has(id) && ` · ${progress}`}
                  </span>
                ) : (
                  <label>
                    <input
                      type="checkbox"
                      checked={completed.has(id)}
                      onChange={(event) => onCompletionChange(id, event.currentTarget.checked)}
                    />
                    {text(title)}
                  </label>
                )}
              </h2>
              {hidden && !reveal && (
                <button type="button" className="kg-chip" aria-expanded={!concealed} onClick={() => toggle(id)}>
                  {concealed
                    ? text(['显示成就', 'Reveal achievement', '実績を表示'])
                    : text(['隐藏成就详情', 'Hide achievement', '実績を隠す'])}
                  <span className="kg-sr"> · {index + 1}</span>
                </button>
              )}
              {!concealed && (
                <>
                  <p>{text(description)}</p>
                  {advice && <p className="kg-unlock">{advice}</p>}
                  {exitId && (
                    <div className="kg-row">
                      <button type="button" className="kg-chip" onClick={() => onLocateInChart(exitId)}>
                        <LocateFixed aria-hidden size={16} />
                        {(typeof locateLabel === 'function' ? locateLabel(exitId) : locateLabel) ?? t.locate}
                        <span className="kg-sr"> · {text(title)}</span>
                      </button>
                      <button type="button" className="kg-chip" onClick={() => onGoalChange(exitId)}>
                        <Flag aria-hidden size={16} />
                        {text(['设为目标', 'Set as goal', '目標に設定'])}
                        <span className="kg-sr"> · {text(title)}</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
    </EditorialShell>
  )
}
