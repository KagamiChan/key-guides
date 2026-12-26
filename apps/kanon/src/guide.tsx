import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { messages, type GuideNode, type HistoryBit, type Locale } from '@key-guides/ui'
import { Check, Undo2 } from 'lucide-react'
import type { Guide, Menu } from './catalog'
import { dateLabel, name, positions, translate } from './words'
import type { Progress, Analysis, Change } from './progress'
import type { Pick } from '@key-guides/model'
import { scoreBadge } from './nodes'

const Slots = lazy(() => import('./slots'))

export function gateStatus(bit: HistoryBit, locale: Locale) {
  const t = translate(locale)
  return bit === 'unknown'
    ? messages[locale].unknown
    : bit
      ? t('可出现', 'Available', '出現可能')
      : t('不可用', 'Locked', '未解放')
}

function byDate(guide: Guide, picks: Pick[]) {
  const days = new Map<number, Pick[]>()
  for (const pick of picks) {
    const day = Number((guide.cards[pick[0]] as Menu).date.slice(3))
    if (!days.has(day)) days.set(day, [])
    days.get(day)!.push(pick)
  }
  return [...days]
}

interface Props {
  guide: Guide
  locale: Locale
  nodes: Map<string, GuideNode>
  progress: Progress
  analysis: Analysis
  update: (change: Change, onCommit?: (saved: boolean) => void) => void
  setGoal: (goal: string) => void
  open: (id: string) => void
  browse: (date: number) => void
  progressTab: boolean
}
export function Companion({
  guide,
  locale,
  nodes,
  progress: p,
  analysis: a,
  update,
  setGoal,
  open,
  browse,
  progressTab,
}: Props) {
  const t = translate(locale)
  const m = messages[locale]
  const { visits } = p
  const decision = useRef<HTMLElement>(null)
  const [receipt, setReceipt] = useState<{ answers: Pick[]; saved: boolean }>()
  function record(answers: Pick[]) {
    update({ visits: answers }, (saved) => setReceipt({ answers, saved }))
  }
  useLayoutEffect(() => {
    if (!receipt) return
    const heading = decision.current?.querySelector<HTMLElement>('h3, .kg-trap[tabindex]')
    heading?.focus({ preventScroll: true })
    decision.current?.scrollIntoView({ block: 'nearest' })
  }, [receipt])
  const last = receipt?.saved && receipt.answers === visits ? visits.at(-1) : undefined
  const [unfinished, setUnfinished] = useState(false)
  const lists = [
    { list: 'exits', ids: guide.exits, group: m.ending, label: t('全部11个结局', 'All 11 exits', '全11エンド') },
    {
      list: 'events',
      ids: guide.eventGoals,
      group: m.event,
      label: t('手动记录事件', 'Manual event checklist', 'イベントの手動記録'),
    },
  ] as const
  const completed = new Set([...p.exits, ...p.events])
  const visible = (id: string) => !unfinished || !completed.has(id)
  const filter = (
    <label>
      <input type="checkbox" checked={unfinished} onChange={(e) => setUnfinished(e.target.checked)} />
      {t('仅看未完成目标', 'Unfinished goals only', '未達成の目標のみ')}
    </label>
  )
  const title = (id: string) => nodes.get(id)!.title
  const number = (site: string) => '#' + (guide.cards[site] as Menu).number
  function renderPicks(picks: Pick[], obligations: Pick[]) {
    return byDate(guide, picks).map(([day, picks], index) => (
      <details key={day} open={index === 0}>
        <summary>
          {dateLabel(day, locale)} · {picks.length}
        </summary>
        {picks.map(([site, i]) => {
          const required = obligations.some(([s, j]) => site === s && i === j)
          const answer = nodes.get(site + '/' + i)!
          return (
            <button key={site} onClick={() => open(answer.id)}>
              <strong>
                {number(site)}.{i + 1}
              </strong>{' '}
              <span>
                {answer.title}
                {answer.note?.hint && (
                  <>
                    <br />
                    <small>{answer.note.hint}</small>
                  </>
                )}
              </span>
              <small className={required ? 'kg-plan' : 'kg-neutral'}>{required ? m.required : m.free}</small>
            </button>
          )
        })}
      </details>
    ))
  }
  function rollback(count: number) {
    if (
      count === visits.length - 1 ||
      window.confirm(
        t('删除此处及之后的作答记录？', 'Remove answers from this point onward?', 'ここから先の回答を削除しますか？'),
      )
    ) {
      record(visits.slice(0, count))
    }
  }
  const viable = a.groups.filter((group) => group.path.result)
  const suggestion = viable.length === 1 ? viable[0]!.path : undefined
  const reached = t('事件已触发', 'Event reached', 'イベント達成')
  const achievement = guide.achievements.find((item) => item.id === p.achievementGoal)
  const preview = a.prerequisite === 'mai' && p.mai === 'unknown' && viable.length > 0
  const previewLabel = t(
    '需先通关舞线（预览）',
    'Preview if Mai’s good ending is cleared',
    '舞グッドエンドクリア後のプレビュー',
  )
  const { next } = a
  const keep = suggestion?.keep
  const missing = a.prerequisite && name(a.prerequisite, locale)
  const removed = (index: number) => {
    const n = visits.length - index
    return t('移除 ' + n + ' 条', 'Remove ' + n + (n === 1 ? ' pick' : ' picks'), n + ' 件削除')
  }
  function context(root: string) {
    const mask = Number(root.split('/')[1])
    return ['nayuki', 'mai'].map((route, i) => name(route, locale) + ' ' + (mask & (1 << i) ? m.yes : m.no)).join(' · ')
  }
  return (
    <div className="companion">
      <h2>{progressTab ? t('我的进度', 'My progress', '進行状況') : m.guide}</h2>
      {!progressTab && (
        <>
          <div className="goal">
            <label>
              {m.goal}
              <select value={p.goal} onChange={(e) => update({ goal: e.target.value })}>
                <option value="">{t('选择目标', 'Choose a goal', '目標を選択')}</option>
                {!visible(p.goal) && <option value={p.goal}>✓ {title(p.goal)}</option>}
                {lists.map(({ list, group, ids }) => (
                  <optgroup key={list} label={group}>
                    {ids.filter(visible).map((id) => (
                      <option key={id} value={id}>
                        {title(id)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {filter}
            {achievement && (p.spoilers || !achievement.hidden) && (
              <strong>{achievement.title[positions[locale]]}</strong>
            )}
            {suggestion?.result?.eventDoneAt === 0 && <strong role="status">{reached}</strong>}
            {preview && (
              <p className="kg-check">
                {previewLabel}
                {suggestion?.result && ' · ' + (suggestion.result.eventDoneAt ?? suggestion.result.witness.length)}
              </p>
            )}
            {missing && !preview && (
              <p className="kg-check">
                {!viable.length && t('目标未解锁。', 'Goal unavailable. ', '目標は未解放です。')}
                {t(
                  '请先通关' + missing + '线。',
                  'Clear ' + missing + ' first.',
                  '先に' + missing + 'をクリアしてください。',
                )}
              </p>
            )}
            {a.prerequisite === 'mai' && (
              <button className="kg-link" onClick={() => setGoal('seen288+385918')}>
                {t('先以舞的好结局为目标', 'Set Mai’s good ending as goal', '舞グッドエンドを目標にする')}
              </button>
            )}
            {keep != null && keep < visits.length ? (
              <div className="kg-check">
                {t('从此题改选', 'Change the answer at', 'ここから選び直す')} {number(visits[keep]![0])}
                <button className="kg-link" onClick={() => rollback(keep)}>
                  {m.rollback} · {removed(keep)}
                </button>
              </div>
            ) : (
              next && (
                <button className="kg-link" onClick={() => open(next[0] + '/' + next[1])}>
                  {m.next} · {number(next[0])}.{next[1] + 1} {title(next[0] + '/' + next[1])}
                </button>
              )
            )}
          </div>
        </>
      )}
      <fieldset>
        <legend>{t('开始前已通关', 'Cleared before this run', '開始前にクリア済み')}</legend>
        <div className="bits">
          {(['nayuki', 'mai'] as const).map((route) => (
            <label key={route}>
              {name(route, locale)}
              <select
                value={p[route]}
                onChange={(e) => {
                  const value = e.target.value
                  update({ [route]: value === 'unknown' ? value : Number(value) })
                }}
              >
                <option value="unknown">{m.unknown}</option>
                <option value="0">{m.no}</option>
                <option value="1">{m.yes}</option>
              </select>
            </label>
          ))}
        </div>
        <div className="gates" aria-live="polite">
          {([85, 118] as const).map((n) => (
            <button key={n} onClick={() => open(guide.aliases.get('#' + n)!)}>
              #{n}
              {n === 118 && ' / ' + name('sayuri', locale)} · {gateStatus(n === 85 ? p.nayuki : p.mai, locale)}
            </button>
          ))}
        </div>
      </fieldset>
      <section ref={decision} className="decision">
        <div className="stats">
          <strong>
            {t('已确认', 'Confirmed', '確認済み')} {visits.length}
          </strong>
          <span>
            {name('ayu', locale)} · {a.score ?? '—'}
          </span>
        </div>
        <div className="receipt">
          <span role="status">
            {last && a.run.conflict === undefined && (
              <>
                {t('已记录', 'Recorded', '記録済み')} {number(last[0])}.{last[1] + 1}
                {a.sites.length === 1 && (
                  <>
                    {' '}
                    · {m.next} {nodes.get(a.sites[0]!)!.kind === 'choice-menu' ? number(a.sites[0]!) : m.ending}
                  </>
                )}
              </>
            )}
          </span>
          {!!visits.length && (
            <button className="kg-link" onClick={() => rollback(visits.length - 1)}>
              <Undo2 size={16} aria-hidden />
              {t('撤销', 'Undo', '元に戻す')}
            </button>
          )}
        </div>
        {a.run.conflict !== undefined ? (
          <div className="kg-trap" tabIndex={-1}>
            {t('记录与通关历史冲突', 'History conflicts at', '履歴と不一致')} · {number(visits[a.run.conflict]![0])}
            <button className="kg-link" onClick={() => rollback(a.run.conflict!)}>
              {m.rollback} · {removed(a.run.conflict)}
            </button>
          </div>
        ) : (
          <>
            <p>
              {t(
                '只确认游戏里实际选过的答案。',
                'Confirm only answers you chose in game.',
                '実際に選んだ回答だけを記録してください。',
              )}
            </p>
            {a.sites.length > 1 && (
              <p className="kg-check">
                {t(
                  '通关记录不明，请核对实际出现的题目。',
                  'History is uncertain. Match the menu you see.',
                  '履歴が不明です。表示された選択肢を確認してください。',
                )}
              </p>
            )}
            {a.sites.map((id) => {
              const node = nodes.get(id)!
              return (
                <div key={id}>
                  <h3 tabIndex={-1}>{node.title}</h3>
                  {node.kind === 'choice-menu' &&
                    node.options.map((o) => {
                      const option = nodes.get(o.id)!
                      const gain = scoreBadge(guide.cards[o.id]!, locale)
                      return (
                        <button
                          key={o.id}
                          className="confirm"
                          data-answer={o.index}
                          onClick={() => record([...visits, [id, o.index]])}
                        >
                          <span>
                            {o.index + 1}. {o.label}
                            {gain && <small className="kg-badge score">{gain}</small>}
                            {a.advice.has(o.id) && <small className="kg-plan">{m[a.advice.get(o.id)!]}</small>}
                            {!a.advice.has(o.id) && next?.[0] === id && next[1] === o.index && (
                              <small className="kg-plan">{m.next}</small>
                            )}
                            {option.badges?.includes('trap') && <small className="kg-trap">{m.trap}</small>}
                            {option.note?.caution && <small className="kg-neutral">{option.note.caution}</small>}
                          </span>
                        </button>
                      )
                    })}
                  <button className="kg-link menu-details" onClick={() => open(id)}>
                    {t('查看详情', 'View details', '詳細を見る')}
                    <span className="kg-sr"> · {node.title}</span>
                  </button>
                </div>
              )
            })}
          </>
        )}
        {!!visits.length && (
          <div className="kg-row">
            <button
              className="kg-link"
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      '清空本轮答案并保留通关历史？',
                      'Clear this run and keep prior clears?',
                      'クリア履歴を残して回答を消去しますか？',
                    ),
                  )
                )
                  record([])
              }}
            >
              {t('新一轮', 'New run', '新しい周回')}
            </button>
          </div>
        )}
      </section>
      {!progressTab && a.groups.some((group) => group.roots.length > 1) && (
        <details className="combinations">
          <summary>{t('通关组合', 'Clear combinations', 'クリアの組み合わせ')}</summary>
          {a.groups.flatMap(({ roots, path }) =>
            roots.map((root) => (
              <p key={root}>
                {context(root)} ·{' '}
                {path.result
                  ? (path.result.eventDoneAt ?? path.result.witness.length) + t(' 步', ' picks', ' 手')
                  : gateStatus(0, locale)}
              </p>
            )),
          )}
        </details>
      )}
      {progressTab ? (
        <>
          {!!visits.length && (
            <details className="history">
              <summary>
                {m.history} · {visits.length}
              </summary>
              {visits.map(([site, i], index) => (
                <div className="log" key={site}>
                  <button onClick={() => open(site + '/' + i)}>
                    <Check size={16} aria-hidden /> {number(site)}.{i + 1} {title(site + '/' + i)}
                  </button>
                  <button
                    aria-label={m.rollback + ' ' + number(site) + ' · ' + removed(index)}
                    onClick={() => rollback(index)}
                  >
                    {removed(index)}
                  </button>
                </div>
              ))}
            </details>
          )}
          <p>
            {t(
              '手动勾选各轮看过的结局和事件。新一轮保留勾选，不影响 Steam 成就或开局通关记录。',
              'Check off endings and events across runs. These lists are independent of Steam achievements and prior clears.',
              '周回をまたいで見たエンドとイベントにチェックを付けてください。Steam実績や開始前のクリア状況には影響しません。',
            )}
          </p>
          {filter}
          {lists.map(({ list, ids, label }) => (
            <details className={list} key={list}>
              <summary>
                {label} · {p[list].length} / {ids.length}
              </summary>
              {unfinished && p[list].length === ids.length && <p>{t('全部完成', 'All complete', 'すべて達成済み')}</p>}
              {ids.filter(visible).map((id) => (
                <div className="log" key={id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={p[list].includes(id)}
                      onChange={(e) => update({ check: { list, id, checked: e.target.checked } })}
                    />
                    {title(id)}
                  </label>
                  <button onClick={() => setGoal(id)}>
                    {list === 'events' ? t('重看', 'Replay', '再プレイ') : t('设为目标', 'Set goal', '目標に設定')}
                    <span className="kg-sr"> · {title(id)}</span>
                  </button>
                </div>
              ))}
            </details>
          ))}
          <Suspense>
            <Slots guide={guide} locale={locale} browse={browse} />
          </Suspense>
        </>
      ) : (
        <details className="itinerary" open hidden={!viable.length}>
          <summary>{t('完整路线', 'Full itinerary', 'ルート全体')}</summary>
          {viable.map(({ roots, path }) => {
            const result = path.result!
            const masks = roots.map((root) => Number(root.split('/')[1]))
            const factors = (['nayuki', 'mai'] as const).flatMap((route, i) => {
              const bit = 1 << i
              if (p[route] !== 'unknown' || masks.some((mask) => (mask & bit) !== (masks[0]! & bit))) return []
              return [name(route, locale) + ' · ' + (masks[0]! & bit ? m.yes : m.no)]
            })
            return (
              <section className="plan" key={roots.join()}>
                {viable.length > 1 && <h3>{factors.join(' / ')}</h3>}
                {viable.length > 1 && path.keep != null && path.keep < visits.length && (
                  <button className="kg-link" onClick={() => rollback(path.keep!)}>
                    {m.rollback} · {number(visits[path.keep]![0])} · {removed(path.keep)}
                  </button>
                )}
                <h3>
                  {preview && <>{previewLabel} · </>}
                  {result.eventDoneAt === 0
                    ? reached
                    : result.eventDoneAt !== undefined
                      ? t('距离事件', 'Picks to event', 'イベントまでの選択数') + ' · ' + result.eventDoneAt
                      : m.witness + ' · ' + result.witness.length}
                </h3>
                {result.eventDoneAt !== 0 && (
                  <p>
                    {t(
                      '替换选项可能需要调整后续答案。',
                      'Replacing a pick may change later answers.',
                      '変更すると後の回答も変わる場合があります。',
                    )}
                  </p>
                )}
                {renderPicks(result.witness.slice(0, result.eventDoneAt), result.required)}
                {result.eventDoneAt === undefined ? (
                  <button onClick={() => open(result.exit)}>{title(result.exit)}</button>
                ) : (
                  <details className="continuation" key={p.goal}>
                    <summary>
                      {t('可选 · 继续到结局', 'Optional continuation to an ending', '任意でエンドまで進む')} ·{' '}
                      {result.witness.length - result.eventDoneAt}
                    </summary>
                    {renderPicks(result.witness.slice(result.eventDoneAt), result.required)}
                    <button onClick={() => open(result.exit)}>{title(result.exit)}</button>
                  </details>
                )}
              </section>
            )
          })}
        </details>
      )}
    </div>
  )
}
