import { useLayoutEffect, useRef, useState } from 'react'
import { opportunities, type Solution } from '@key-guides/planner'
import type { Pick } from '@key-guides/model'
import type { GuideNode, HistoryBit, ReadingPin } from '@key-guides/ui'
import { Check, Undo2 } from 'lucide-react'
import {
  answerId,
  answerLabel,
  type Planning,
  achievements,
  chapterName,
  chapters,
  chapterOf,
  goals,
  historyLabel,
  menuNumber,
  warningText,
  type Chapter,
  type Edit,
  type Progress,
  type RoutePlan,
} from './catalog'
import type { Copy } from './i18n'

export interface Reader {
  pin: ReadingPin
  ch: Chapter
  t: Copy
  progress: Progress
  data: import('@key-guides/web-kit/publication').Section
  planning?: Planning
  route?: RoutePlan
  expand: () => void
  search: () => Promise<ReturnType<typeof import('./search').createSearch>>
  navigate: (href: string) => void
  achievement?: string
  update: (change: Edit) => boolean
  nodes: Map<string, GuideNode>
  open: (id: string) => void
}

export function History({ t, progress, update }: Reader) {
  return (
    <details className="history">
      <summary>
        {t.priorStory} · <strong>{progress.heard === 'unknown' ? t.unknown : progress.heard ? t.yes : t.no}</strong>
      </summary>
      <label>
        <span>DREAM → AIR · {t.listen}</span>
        <select
          value={progress.heard}
          aria-label={t.listen}
          onChange={(e) =>
            update({ heard: e.target.value === 'unknown' ? 'unknown' : (Number(e.target.value) as HistoryBit) })
          }
        >
          <option value="unknown">{t.unknown}</option>
          <option value="0">{t.no}</option>
          <option value="1">{t.yes}</option>
        </select>
      </label>
    </details>
  )
}

function Steps({ reader, solution }: { reader: Reader; solution: Solution }) {
  const { t, open, nodes } = reader
  const { witness, required, handoff, prior } = solution
  const must = new Set(required.map(answerId))
  const steps = witness.slice(0, solution.eventDoneAt)
  const neededCount = steps.filter((pick) => must.has(answerId(pick))).length
  const exit = (
    <button className="kg-link" onClick={() => open(solution.exit)}>
      {t.exit} · {nodes.get(solution.exit)!.title}
    </button>
  )
  function link(pick: Pick) {
    return (
      <button className="kg-link" onClick={() => open(answerId(pick))}>
        {answerLabel(pick, t, reader.data.cards)}
      </button>
    )
  }
  return (
    <>
      {prior && (
        <div className="notice kg-check">
          <strong>{t.prior}</strong>
          {prior.requires.map((pick) => (
            <div key={answerId(pick)}>
              {t.required} · {link(pick)}
            </div>
          ))}
          {prior.exclude && (
            <div>
              {t.not} · {link(prior.exclude)}
            </div>
          )}
        </div>
      )}
      {steps.length > 0 && (
        <>
          <h3>
            {t.required} {neededCount} · {t.replace} {steps.length - neededCount}
          </h3>
          <p className="muted">{t.explain}</p>
        </>
      )}
      <ol className="steps">
        {steps.map((pick, i) => {
          const id = answerId(pick)
          const needed = must.has(id)
          return (
            <li key={id}>
              {handoff?.after === i && <p className="notice kg-info">DREAM → AIR · {t.transfer}</p>}
              {link(pick)} <span className={needed ? 'kg-plan' : 'kg-neutral'}>{needed ? t.required : t.replace}</span>
            </li>
          )
        })}
      </ol>
      {solution.eventDoneAt === undefined ? (
        exit
      ) : (
        <details className="continuation">
          <summary>{t.optionalExit}</summary>
          <ol>
            {witness.slice(solution.eventDoneAt).map((pick) => (
              <li key={answerId(pick)}>{link(pick)}</li>
            ))}
          </ol>
          {exit}
        </details>
      )}
    </>
  )
}

export function Guide({
  reader,
  changeChapter,
  tab,
  compact,
}: {
  reader: Reader
  changeChapter: (ch: Chapter) => void
  tab: 'guide' | 'progress'
  compact: boolean
}) {
  const { ch, t, progress, nodes, update, open } = reader
  const { planner, goalOptions } = reader.planning!
  const { cards } = reader.data
  const options = goalOptions(ch)
  const { goal, visits, run, paths, first, live, either, needsStory, preview, recommendation } = reader.route!
  const warnings = opportunities(planner, run)
  const history = (root: string) => historyLabel(t, progress, root)
  const [chapter, setChapter] = useState('')
  const [kind, setKind] = useState('')
  const unfinished = goals.filter(
    (g) =>
      !progress.completed.includes(g.id) &&
      (!chapter || chapterOf(g).id === chapter) &&
      (!kind || g.semanticKind === kind),
  )
  const confirmed = !!goal && progress.completed.includes(goal)
  const achievement = goal && reader.achievement === goal && achievements.find((a) => a.exitId === goal)
  const label = (id: string) => nodes.get(id)!.title

  function select(id: string, origin?: Chapter) {
    const target =
      origin ??
      (options.some((g) => g.id === id) ? ch : chapters.find((item) => goalOptions(item).some((g) => g.id === id))!)
    update({ chapter: target.id, goal: id })
    if (target !== ch) changeChapter(target)
  }
  const heading = useRef<HTMLHeadingElement>(null)
  const [recording, setRecording] = useState<{ log: Pick[]; pick?: Pick; undo: boolean }>()
  function record(log: Pick[]) {
    const saved = update({ chapter: ch.id, log })
    const undo = log.length === visits.length - 1
    const pick = undo ? visits.at(-1) : log.length > visits.length ? log.at(-1) : undefined
    setRecording({ log, pick: saved ? pick : undefined, undo })
  }
  useLayoutEffect(() => {
    if (!recording) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [recording])
  function removeLabel(keep: number) {
    return t.discard + ' · ' + t.answers(visits.length - keep)
  }
  function rewind(keep: number) {
    if (window.confirm([removeLabel(keep), t.logOnly, t.check].join('\n'))) record(visits.slice(0, keep))
  }
  const current = [...new Set(run.contexts.map((ctx) => planner.rows[ctx.state]!.site))]
  const last = recording?.log === visits && recording.pick
  const next = current.length === 1 && menuNumber(current[0]!)
  const receipt =
    last &&
    [
      `${recording.undo ? t.undone : t.recorded} #${menuNumber(last[0])}.${last[1] + 1}`,
      next ? `${t.next} #${next}` : current.length > 1 ? t.matchMenu : label(current[0]!),
    ].join(' · ')
  const starts = chapters.filter((item) => goalOptions(item).some((g) => g.id === goal))
  const checkpoint = first?.keep ?? run.conflict
  const repair = tab === 'guide' && checkpoint !== undefined && checkpoint < visits.length
  const undoButton = visits.length > 0 && (!repair || checkpoint !== visits.length - 1) && (
    <button className="plain" aria-label={t.undo} onClick={() => record(visits.slice(0, -1))}>
      <Undo2 size={16} />
      {t.shortUndo}
    </button>
  )
  const undo = visits.length > 0 && (
    <>
      <div className="actions">
        {tab === 'progress' && undoButton}
        {visits.length > 1 && (!repair || checkpoint !== 0) && (
          <button className="kg-link" onClick={() => rewind(0)}>
            {t.clear} · {t.answers(visits.length)}
          </button>
        )}
      </div>
      <p className="muted">{t.logOnly}</p>
    </>
  )

  return (
    <div className="guide-layout">
      <section className="panel settings">
        {achievement && (
          <p className="kg-info notice">Steam · {progress.spoilers ? t.text(achievement.title) : label(goal!)}</p>
        )}
        <div className="editor">
          <label>
            {t.goal}
            <select value={goal ?? ''} onChange={(e) => select(e.target.value)}>
              <option value="" disabled>
                {t.chooseGoal}
              </option>
              {(['ending', 'event'] as const).map((kind) => {
                const group = goals.filter((g) => g.semanticKind === kind)
                return (
                  <optgroup key={kind} label={`${kind === 'ending' ? t.exit : t.event} · ${group.length}`}>
                    {group.map((g) => (
                      <option key={g.id} value={g.id}>
                        {progress.completed.includes(g.id) ? '✓ ' : ''}
                        {label(g.id)}
                      </option>
                    ))}
                  </optgroup>
                )
              })}
            </select>
          </label>
          {goal && (
            <details key={String(compact)} open={!compact}>
              <summary>
                {t.goalDetails}
                {confirmed && ' ✓'}
              </summary>
              {starts.length > 1 && (
                <label>
                  {t.from}
                  <select
                    value={ch.id}
                    onChange={(e) =>
                      select(
                        goal,
                        starts.find((item) => item.id === e.target.value),
                      )
                    }
                  >
                    {starts.map((item) => (
                      <option key={item.id} value={item.id}>
                        {chapterName(item, t)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="kg-link" onClick={() => open(goal)}>
                {t.note} · {label(goal)}
              </button>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={() => update({ list: 'completed', id: goal, checked: !confirmed })}
                />
                {t.marked}
              </label>
              <p className="muted">{t.local}</p>
            </details>
          )}
        </div>
      </section>

      {tab === 'guide' ? (
        <>
          <section className="panel checkpoint">
            <h2>
              {t.confirm}{' '}
              <small className="muted">
                {t.recorded} {visits.length}
              </small>
            </h2>
            {needsStory && (
              <div className="notice kg-check">
                <strong>{progress.heard === 'unknown' ? t.preview : t.unavailable}</strong>
                <p>{t.needsStory}</p>
                {progress.heard === 0 && <p>{t.repairStory}</p>}
                <button className="kg-link" onClick={() => open('seen190+183028')}>
                  DREAM · {label('seen190+183028')}
                </button>
              </div>
            )}
            {preview && !needsStory && (
              <p className="notice kg-check">
                {t.preview} · {history(first!.root)}
              </p>
            )}
            {first && recommendation && (
              <p className="notice kg-plan">
                {t.recommended}
                {either && ' · ' + t.either}
                <br />
                <strong>{answerLabel(recommendation, t, reader.data.cards)}</strong>
              </p>
            )}
            {live?.eventDoneAt === 0 && (
              <p role="status" className="notice kg-check">
                <strong>{t.reached}</strong> · {t.afterEvent}
              </p>
            )}
            {run.conflict !== undefined && (
              <button className="notice kg-trap" onClick={() => rewind(run.conflict!)}>
                {answerLabel(visits[run.conflict]!, t, reader.data.cards)} · {t.conflict} {removeLabel(run.conflict)}
              </button>
            )}
            <div className="receipt">
              <span role="status">{receipt || (current.length > 1 ? t.matchMenu : '')}</span>
              {undoButton}
            </div>
            {current.map((site, position) => {
              const menu = cards[site]!
              const ctx = run.contexts.find((c) => planner.rows[c.state]!.site === site)!
              return (
                <div key={site}>
                  {current.length > 1 && <strong>{history(ctx.root)}</strong>}
                  <h3 tabIndex={-1} ref={position === 0 ? heading : undefined}>
                    {label(site)}
                  </h3>
                  {menu.semanticKind === 'choice-menu' && menu.number === 47 && (
                    <p className="notice kg-check">{progress.spoilers ? t.keepClear : t.saveBeforeSky}</p>
                  )}
                  {menu.semanticKind === 'choice-menu' &&
                    menu.children.map((id, index) => {
                      const warning = progress.spoilers && warningText(t, warnings[site]?.[index])
                      return (
                        <button key={id} className="answer" onClick={() => record([...visits, [site, index]])}>
                          {index + 1}. {label(id)}
                          {warning && <small className="kg-trap">{warning}</small>}
                        </button>
                      )
                    })}
                  <button
                    className="kg-link inspect"
                    aria-label={t.note + ' · ' + label(site)}
                    onClick={() => open(site)}
                  >
                    {t.note}
                  </button>
                  {menu.semanticKind === 'ending' && <p>{t.access}</p>}
                </div>
              )
            })}
            {undo}
          </section>
          {goal && (
            <section className="panel plans" key={goal}>
              {paths.map(({ root, result, keep }) =>
                result ? (
                  <details key={root} open={root === first?.root}>
                    <summary>
                      {preview && t.preview + ' · '}
                      {ch.id === 'AIR' && history(root) + ' · '}
                      {keep! < visits.length && t.rollback + ' · '}
                      {result.eventDoneAt === 0 ? (
                        t.reached
                      ) : (
                        <>
                          {result.eventDoneAt === undefined ? t.witness : t.toEvent} ·{' '}
                          {t.answers(result.eventDoneAt ?? result.witness.length)}
                        </>
                      )}
                    </summary>
                    {keep! < visits.length && (
                      <div className="notice kg-return">
                        <button className="kg-link" onClick={() => open(visits[keep!]![0])}>
                          {t.rewind} · {label(visits[keep!]![0])}
                        </button>
                        <button className="plain" onClick={() => rewind(keep!)}>
                          {removeLabel(keep!)}
                        </button>
                      </div>
                    )}
                    <Steps reader={reader} solution={result} />
                  </details>
                ) : (
                  <p className="muted" key={root}>
                    {ch.id === 'AIR' && history(root) + ' · '}
                    {t.unavailable}
                  </p>
                ),
              )}
              {run.conflict !== undefined && <p>{t.conflict}</p>}
            </section>
          )}
        </>
      ) : (
        <>
          <section className="panel">
            <h2>
              {chapterName(ch, t)} · {t.recorded} {visits.length}
            </h2>
            {undo}
            {visits.map((pick, i) => (
              <div key={answerId(pick)} className="log-row">
                <button className="kg-link" onClick={() => open(answerId(pick))}>
                  {answerLabel(pick, t, reader.data.cards)}
                </button>
                {i > 0 && i < visits.length - 1 && (
                  <button className="kg-link" onClick={() => rewind(i)}>
                    {removeLabel(i)}
                  </button>
                )}
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>
              {t.completion} · {progress.completed.length} / {goals.length}
            </h2>
            <h3>
              {t.unfinished} · {unfinished.length}
            </h3>
            <div className="goal-filters">
              <select aria-label={t.home} value={chapter} onChange={(e) => setChapter(e.target.value)}>
                <option value="">{t.allChapters}</option>
                {chapters.map((item) => (
                  <option key={item.id} value={item.id}>
                    {chapterName(item, t)}
                  </option>
                ))}
              </select>
              <select aria-label={t.kind} value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">{t.allKinds}</option>
                <option value="ending">{t.exit}</option>
                <option value="event">{t.event}</option>
              </select>
            </div>
            <ul className="unfinished">
              {unfinished.map((g) => (
                <li key={g.id}>
                  <button
                    className="kg-link"
                    onClick={() => {
                      update({ chapter: chapterOf(g).id, goal: g.id })
                      reader.navigate('/' + t.locale + '/guide/' + g.section + '?view=guide')
                    }}
                  >
                    {chapterName(chapterOf(g), t)} · {label(g.id)}
                  </button>
                </li>
              ))}
            </ul>
            {progress.completed.length > 0 && <h3>{t.completion}</h3>}
            {progress.completed.map((id) => (
              <button className="plain" key={id} onClick={() => select(id)}>
                <Check size={16} />
                {label(id)}
              </button>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
