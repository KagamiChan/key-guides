import { useMemo, useState } from 'react'
import { m } from '@key-guides/web-kit/i18n'
import { rootTitle } from './model.ts'
import { ReferenceToken, type Navigation } from './nodes.tsx'
import { Modal } from './sheet.tsx'
import { inferPath, type planRun, type ProgressStore } from './progress.ts'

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
  const choices = current ? p.graph.rows[current.row].children : []
  const inferred = useMemo(
    () => (join && history.kind === 'unknown' ? inferPath(p, root, join) : undefined),
    [join, root, p, history.kind],
  )
  const exits = [...g.nodes.values()].filter((n) => n.kind === 'ending')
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
              <button className="kg-button" onClick={() => update({ kind: 'inferred', root, picks: inferred })}>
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
            {current && history.kind === 'inferred' && (
              <button className="kg-button" onClick={() => update({ ...history, kind: 'confirmed' })}>
                {m.ui_confirm({}, opts)}
              </button>
            )}
            {current ? (
              <>
                <p>
                  {current.terminal ? m.ui_ending({}, opts) : m.ui_next({}, opts)} {reference(current.site)}
                </p>
                {goal && g.nodes.has(goal) && !plan && (
                  <p role="alert">
                    {m.ui_unreachable({}, opts)} {reference(goal)}
                  </p>
                )}
                {choices.map((_, i) => {
                  const id = current.site + ':' + i
                  const status = g.status.get(id)
                  return (
                    <button
                      className="kg-button w-full text-left"
                      key={id}
                      data-status={status}
                      onClick={() => update({ ...history, picks: [...history.picks, [current.site, i]] })}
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
                    onClick={() => update({ kind: history.kind, root: current.nextRoot!, picks: [] })}
                  >
                    {m.ui_continue_run({}, opts)}
                  </button>
                )}
              </>
            ) : (
              <p role="alert">{m.ui_failure({}, opts)}</p>
            )}
            {history.picks.length > 0 && (
              <button className="kg-button" onClick={() => update({ ...history, picks: history.picks.slice(0, -1) })}>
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
          value={goal}
          aria-label={m.ui_choose_goal({}, opts)}
          onChange={(e) => store.setGoal(e.target.value)}
        >
          <option value="">{m.ui_choose_goal({}, opts)}</option>
          {exits.map((n) => {
            const route = manifest.routes.find((r) => n.marker !== null && r.markers.includes(n.marker))
            return (
              <option key={n.id} value={n.id}>
                {route ? route.label[g.key] + g.sep : ''}
                {g.label(n.id)}
              </option>
            )
          })}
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
                  {a.status === 'marked' ? (
                    reference(a.apiKey)
                  ) : (
                    <span>
                      {g.hidden.has(a.apiKey) ? m.ui_hidden({}, opts) : a.title[g.key]}
                      {g.sep}
                      {m[`ui_${a.status}`]({}, opts)}
                    </span>
                  )}
                </div>
              ))}
        </Modal>
      )}
    </aside>
  )
}
