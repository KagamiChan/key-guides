import { useMemo, useState } from 'react'
import { m } from '@key-guides/web-kit/i18n'
import { rootTitle } from './model.ts'
import { ReferenceToken, type Navigation } from './nodes.tsx'
import { Modal } from './sheet.tsx'
import { forward, type PickStep } from '@key-guides/core'
import { chapterGoals, planRun, type ProgressStore } from './progress.ts'

export function CompanionPanel({
  guide: g,
  store,
  run,
  join,
  open,
}: Navigation & { store: ProgressStore; run: ReturnType<typeof planRun>; join?: string }) {
  const [dialog, show] = useState<'save_points' | 'achievements'>()
  const [root, choose] = useState(0)
  const p = g.planner!
  const { history, goal, checklist, update } = store
  const { locale, manifest } = g
  const opts = { locale }
  const { current, plan } = run
  const choices = current && !current.terminal ? g.nodes.get(current.site) : undefined
  const inferred = useMemo(
    () =>
      join &&
      history.kind === 'unknown' &&
      forward(p.graph, p.graph.roots[root].row).queue.some((i) => p.graph.rows[i].site === join),
    [join, root, p, history.kind],
  )
  const exits = [...g.nodes.values()].filter((n) => n.kind === 'ending')
  const goals = chapterGoals(p, history.kind === 'unknown' ? root : history.root)
  const earlier = run.earlier && g.nodes.get(run.earlier)
  const reference = (id: string) => (
    <ReferenceToken
      guide={g}
      token={g.link(id)}
      open={(next) => {
        show(undefined)
        open?.(next)
      }}
    />
  )
  return (
    <aside className="kg-surface space-y-4 rounded-xl border p-4">
      <h2 className="text-xl font-semibold">{m.ui_my_guide({}, opts)}</h2>
      <p role="status">
        {m[`ui_${history.kind}`]({}, opts)}
        {history.kind !== 'unknown' && g.sep + rootTitle(g, history.root)}
      </p>
      {store.error && <p role="alert">{m.ui_storage_error({}, opts)}</p>}
      {store.conflict && (
        <div role="alert">
          <p>{m.ui_conflict({}, opts)}</p>
          <button className="kg-button" onClick={() => update(history, true)}>
            {m.ui_keep_mine({}, opts)}
          </button>
          <button className="kg-button" onClick={() => update(store.conflict!, true)}>
            {m.ui_use_remote({}, opts)}
          </button>
        </div>
      )}
      <fieldset disabled={!store.ready || !!store.conflict} className="space-y-3">
        {history.kind === 'unknown' ? (
          <>
            {store.imports.length > 0 && (
              <details>
                <summary>{m.ui_saved_runs({}, opts)}</summary>
                {store.imports.map(
                  (saved, i) =>
                    saved.kind !== 'unknown' && (
                      <details key={i}>
                        <summary>
                          {rootTitle(g, saved.root)} ({saved.picks.length})
                        </summary>
                        {saved.picks.map(
                          ([id, j], k) => g.nodes.has(id + ':' + j) && <p key={k}>{reference(id + ':' + j)}</p>,
                        )}
                        <button className="kg-button" onClick={() => update(saved)}>
                          {m.ui_resume_prefix({}, opts)}
                        </button>
                      </details>
                    ),
                )}
              </details>
            )}
            <select
              className="kg-button w-full"
              aria-label={m.ui_start_run({}, opts)}
              value={root}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {p.graph.roots.map((_, i) => (
                <option key={i} value={i}>
                  {rootTitle(g, i)}
                </option>
              ))}
            </select>
            <button className="kg-button" onClick={() => update({ kind: 'confirmed', root, picks: [] })}>
              {m.ui_start_run({}, opts)}
            </button>
            {inferred && (
              <button
                className="kg-button"
                onClick={() => update({ kind: 'inferred', root, join, prior: [], picks: [] })}
              >
                {m.ui_join({}, opts)}
              </button>
            )}
          </>
        ) : (
          <>
            {current && history.picks.length > 0 && (
              <details>
                <summary>
                  {m[`ui_${history.kind}`]({}, opts)} ({history.picks.length})
                </summary>
                {history.picks.map(([id, i], j) => (
                  <p key={j}>{reference(id + ':' + i)}</p>
                ))}
              </details>
            )}
            {history.kind === 'inferred' && run.sample && (
              <>
                {earlier && earlier.kind === 'menu' && earlier.id !== history.join && (
                  <details>
                    <summary>{m.ui_earlier({}, opts)}</summary>
                    {reference(earlier.id)}
                    {earlier.options.map((id, i) => {
                      const next = { ...history, prior: [...history.prior, [earlier.id, i] as PickStep] }
                      return (
                        <button
                          key={id}
                          className="kg-button w-full"
                          disabled={!planRun(p, next, '').scope}
                          onClick={() => update(next)}
                        >
                          {g.label(id)}
                        </button>
                      )
                    })}
                  </details>
                )}
                {history.prior.length > 0 && (
                  <button
                    className="kg-button"
                    onClick={() => update({ ...history, prior: history.prior.slice(0, -1) })}
                  >
                    {m.ui_undo_earlier({}, opts)}
                  </button>
                )}
                {current && (
                  <details>
                    <summary>{m.ui_path({}, opts)}</summary>
                    {run.sample.map(([site, pick], i) => (
                      <p key={i}>{reference(site + ':' + pick)}</p>
                    ))}
                    <button
                      className="kg-button"
                      onClick={() => update({ kind: 'confirmed', root: history.root, picks: run.sample! })}
                    >
                      {m.ui_confirm({}, opts)}
                    </button>
                  </details>
                )}
              </>
            )}
            {current ? (
              <>
                <p>
                  {current.terminal ? m.ui_ending({}, opts) : m.ui_next({}, opts)} {reference(current.site)}
                </p>
                {run.partial && <p role="status">{m.ui_possible_some({}, opts)}</p>}
                {run.unreachable && (
                  <p role="alert">
                    {m.ui_unreachable({}, opts)} {reference(goal)}
                  </p>
                )}
                {choices &&
                  choices.kind === 'menu' &&
                  choices.options.map((_, i) => {
                    const id = current.site + ':' + i
                    const status = g.status.get(id)
                    return (
                      <button
                        className="kg-button w-full text-left"
                        key={id}
                        data-status={status}
                        onClick={() => {
                          const picks: PickStep[] = [...history.picks, [current.site, i]]
                          update(
                            history.kind === 'inferred'
                              ? { ...history, observed: undefined, picks }
                              : { ...history, picks },
                          )
                        }}
                      >
                        {plan?.witness[0]?.[1] === i ? '→ ' : ''}
                        {g.label(id)}
                        {status && g.sep + m[`ui_${status}`]({}, opts)}
                      </button>
                    )
                  })}
                {current.nextRoot !== undefined && (
                  <button
                    className="kg-button"
                    onClick={() => update({ kind: 'confirmed', root: current.nextRoot!, picks: [] })}
                  >
                    {m.ui_continue_run({}, opts)} {rootTitle(g, current.nextRoot)}
                  </button>
                )}
              </>
            ) : run.repair ? (
              <div role="alert">
                <p>{m.ui_repair({}, opts)}</p>
                <button className="kg-button" onClick={() => update(run.repair!)}>
                  {m.ui_resume_prefix({}, opts)}
                </button>
              </div>
            ) : run.sites && history.kind === 'inferred' ? (
              <div>
                {m.ui_observed({}, opts)}
                {run.sites.map((site) => (
                  <button className="kg-button" key={site} onClick={() => update({ ...history, observed: site })}>
                    {g.link(site).label}
                  </button>
                ))}
              </div>
            ) : (
              <p role="alert">{m.ui_invalid_history({}, opts)}</p>
            )}
            {history.picks.length > 0 && (
              <button
                className="kg-button"
                onClick={() => {
                  const picks = history.picks.slice(0, -1)
                  update(
                    history.kind === 'inferred' ? { ...history, observed: undefined, picks } : { ...history, picks },
                  )
                }}
              >
                {m.ui_undo({}, opts)}
              </button>
            )}
            <button className="kg-button" onClick={() => update({ kind: 'unknown' })}>
              {m.ui_restart({}, opts)}
            </button>
          </>
        )}
        <select
          className="kg-button w-full"
          value={goals.has(goal) ? goal : ''}
          aria-label={m.ui_choose_goal({}, opts)}
          onChange={(e) => store.setGoal(e.target.value)}
        >
          <option value="">{m.ui_choose_goal({}, opts)}</option>
          {exits
            .filter((n) => goals.has(n.id))
            .map((n) => (
              <option key={n.id} value={n.id}>
                {g.label(n.id)}
              </option>
            ))}
        </select>
      </fieldset>
      <details>
        <summary>
          {m.ui_checklist({}, opts)} ({checklist.size})
        </summary>
        {exits.map((n) => (
          <label className="block py-1" key={n.id}>
            <input
              type="checkbox"
              checked={checklist.has(n.id)}
              onChange={(e) => store.check(n.id, e.target.checked)}
            />{' '}
            {g.label(n.id)}
          </label>
        ))}
      </details>
      <div className="flex flex-wrap gap-2">
        {(['save_points', 'achievements'] as const).map((key) => (
          <button className="kg-button" key={key} onClick={() => show(key)}>
            {m[`ui_${key}`]({}, opts)}
          </button>
        ))}
      </div>
      {dialog && (
        <Modal title={m[`ui_${dialog}`]({}, opts)} locale={locale} close={() => show(undefined)}>
          {dialog === 'save_points'
            ? p.saves.map((s) => <p key={s.menu}>{reference(s.menu)}</p>)
            : manifest.achievements.map((a) => (
                <div key={a.apiKey} className="flex gap-3">
                  <input
                    type="checkbox"
                    aria-label={g.hidden.has(a.apiKey) ? m.ui_hidden({}, opts) : a.title[g.key]}
                    checked={checklist.has(a.apiKey)}
                    onChange={(e) => store.check(a.apiKey, e.target.checked)}
                  />
                  <span>
                    {g.hidden.has(a.apiKey) ? m.ui_hidden({}, opts) : a.title[g.key]}
                    {g.sep}
                    {m.ui_unverified({}, opts)}
                  </span>
                </div>
              ))}
        </Modal>
      )}
    </aside>
  )
}
