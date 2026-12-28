import { useMemo, useRef, useState } from 'react'
import { m } from '@key-guides/web-kit/i18n'
import {
  achievementNote,
  entryNote,
  hasScoreCheck,
  forkLabel,
  scorePicks,
  nodeTitle,
  promptLine,
  rootTitle,
  type Guide,
} from './model.ts'
import { Inline, Prompt, ReferenceToken, type Navigation } from './nodes.tsx'
import { Modal } from './sheet.tsx'
import { entryRequirements, forward, type PickStep } from '@key-guides/core'
import { chapterGoals, planRun, type History, type ProgressStore } from './progress.ts'

function historySummary(g: Guide, history: History) {
  const opts = { locale: g.locale }
  if (history.kind === 'unknown') return m.ui_unknown({}, opts)
  const prior = history.kind === 'inferred' ? history.prior : []
  const last = history.picks.at(-1)?.[0] ?? (history.kind === 'inferred' ? history.join : undefined)
  return [
    m[`ui_${history.kind}`]({}, opts),
    rootTitle(g, history.root),
    ...(last && g.nodes.has(last) ? [g.titles.get(g.manifest.owners[last]), g.label(last)] : []),
    m.ui_answers({ count: history.picks.length + prior.length }, opts),
  ].join(g.sep)
}

function SavePoints({ guide: g, goal, open, start }: Navigation & { goal: string; start: number }) {
  const p = g.planner!
  const opts = { locale: g.locale }
  const saves = p.saves.flatMap((save) => {
    const { menu } = save
    if (!g.scope && save.kind === 'events' && p.graph.roots[start].scene === p.handoff?.scene) return []
    const live = g.eligible(save, goal).filter((i) => g.scope || g.tree(start).has(i))
    if (!live.length) return []
    const changes = live.map((i) => p.guidance.nodes[i].changes)
    const effect =
      save.kind === 'events'
        ? m.ui_event_fork({}, opts)
        : save.kind === 'resume'
          ? m.ui_resume_point({}, opts)
          : forkLabel({ exits: changes.some((c) => c.exits), carry: changes.some((c) => c.carry) }, g)
    const occurrences = g.applicable(
      menu,
      p.graph.rows.flatMap((r, i) => (r.site === menu ? [i] : [])),
    )
    const conditional =
      live.length !== occurrences.length ||
      changes.some((c) => c.exits !== changes[0].exits || c.carry !== changes[0].carry)
    const link = g.link(menu)
    const label = [
      g.titles.get(link.section),
      nodeTitle(g, g.nodes.get(menu)!),
      effect,
      ...(conditional ? [m.ui_conditional({}, opts)] : []),
    ].join(g.sep)
    return { menu, token: { ...link, label } }
  })
  if (!saves.length) return <p>{m.ui_no_saves({}, opts)}</p>
  return saves.map(({ menu, token }) => (
    <p key={menu}>
      <ReferenceToken guide={g} token={token} open={open} />
    </p>
  ))
}

export function CompanionPanel({
  guide: g,
  section,
  store,
  run,
  join,
  open,
}: Navigation & { section?: string; store: ProgressStore; run: ReturnType<typeof planRun>; join?: string }) {
  const [dialog, show] = useState<'save_points' | 'achievements'>()
  const pending = useRef<string | undefined>(undefined)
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
  const start = history.kind === 'unknown' ? root : history.root
  const first = p.graph.roots[start] && p.graph.rows[p.graph.roots[start].row].site
  const goals = chapterGoals(p, start, history.kind === 'confirmed' ? history.linked?.root : undefined)
  const missing = goals.has(goal) ? entryRequirements(p, goal, start) : []
  const { loss, save } = run.scope?.recovery ?? {}
  const events = p.events.filter((e) => goals.has(e.id))
  const event = events.find((e) => e.id === goal)
  const groups = Map.groupBy(
    exits.filter((n) => goals.has(n.id)),
    (n) => manifest.owners[n.id],
  )
  const earlier = run.earlier && g.nodes.get(run.earlier)
  const reference = (id: string) => <ReferenceToken guide={g} token={g.link(id)} open={open} />
  const prerequisites = missing.length > 0 && (
    <p role="status">
      {m.ui_needs_clear({}, opts)}{' '}
      {missing.map((a) => (
        <span key={a.id}>{reference(a.exit)}</span>
      ))}
    </p>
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
          <p>
            <strong>{m.ui_this_tab({}, opts)}</strong> {historySummary(g, history)}
          </p>
          <p>
            <strong>{m.ui_latest({}, opts)}</strong> {historySummary(g, store.conflict)}
          </p>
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
            <p className="break-words">{rootTitle(g, root)}</p>
            {first && (
              <p>
                {section &&
                  section !== manifest.owners[first] &&
                  m.ui_viewing({ chapter: g.titles.get(section)! }, opts) + ' '}
                {m.ui_start_at({}, opts)}{' '}
                <a className="kg-chip" href={g.href(g.link(first))}>
                  {g.titles.get(manifest.owners[first])}
                  {g.sep}
                  {g.label(first)}
                </a>
              </p>
            )}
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
                  {current.terminal ? m.ui_ending({}, opts) : m.ui_next({}, opts)}{' '}
                  {g.titles.get(manifest.owners[current.site])}
                  {g.sep}
                  {reference(current.site)}
                </p>
                {history.kind === 'confirmed' && history.linked && (
                  <details>
                    <summary>{m.ui_carry({}, opts)}</summary>
                    {history.linked.picks.map(([menu, j]) => (
                      <p key={menu}>{reference(menu + ':' + j)}</p>
                    ))}
                  </details>
                )}
                {choices?.kind === 'menu' &&
                  run.scope &&
                  p.graph.scores.length > 0 &&
                  choices.options.some((id) => hasScoreCheck(g.nodes.get(id)!)) && (
                    <details>
                      <summary>
                        {m.ui_score({}, opts)}
                        {g.sep}
                        {[...new Set(run.scope.rows.map((i) => p.graph.scores[i]))].sort((a, b) => a - b).join(' / ')}
                      </summary>
                      {run.scope.confirmed &&
                        scorePicks(p, run.scope).map(({ id, delta }) => (
                          <p key={id}>
                            {reference(id)} +{delta}
                          </p>
                        ))}
                      {choices.options.map((id) => (
                        <p key={id}>{reference(id)}</p>
                      ))}
                    </details>
                  )}
                {event && (
                  <div className="space-y-1">
                    <p>
                      {run.eventHit
                        ? m.ui_event_hit({}, opts)
                        : run.hitScope === 'possible'
                          ? m.ui_event_hit_some({}, opts)
                          : m.ui_event({}, opts)}
                      {g.sep}
                      {reference(event.id)}
                    </p>
                    {event.scope.kind === 'linked' && !run.scope?.linked && (
                      <p>
                        {m.ui_event_link({}, opts)} {reference(event.scope.from)}
                      </p>
                    )}
                    {run.eventPath?.length ? (
                      <details>
                        <summary>{m.ui_path({}, opts)}</summary>
                        {run.eventPath.map(([site, j], i, path) => (
                          <p key={site}>
                            {(i === 0 || manifest.owners[path[i - 1][0]] !== manifest.owners[site]) && (
                              <strong className="block">{g.titles.get(manifest.owners[site])}</strong>
                            )}
                            {reference(site + ':' + j)}
                          </p>
                        ))}
                      </details>
                    ) : null}
                  </div>
                )}
                {run.partial && <p role="status">{m.ui_possible_some({}, opts)}</p>}
                {run.unreachable && (
                  <p role="alert">
                    {m.ui_unreachable({}, opts)} {!event && reference(goal)}
                  </p>
                )}
                {run.unreachable && prerequisites}
                {loss && history.kind === 'confirmed' && (
                  <div className="space-y-2">
                    <p>
                      {m.ui_first_loss({}, opts)} {reference(loss.menu + ':' + loss.pick)}
                    </p>
                    <p>
                      {m.ui_last_chance({}, opts)} {reference(loss.menu + ':' + loss.alternative)}
                    </p>
                    {save && (
                      <p>
                        {m.ui_reload({}, opts)} {reference(save.menu)}
                        {save.suffix.length > loss.suffix.length && (
                          <>
                            {' '}
                            {m.ui_repeat_until({}, opts)} {reference(loss.menu)}
                          </>
                        )}
                      </p>
                    )}
                    <p>{m.ui_guide_only({}, opts)}</p>
                    <button
                      className="kg-button"
                      onClick={() => {
                        const prior = loss.beforeLink ? history.linked! : history
                        update({
                          kind: 'confirmed',
                          root: prior.root,
                          picks: prior.picks.slice(0, loss.step),
                          linked: loss.beforeLink ? undefined : history.linked,
                        })
                      }}
                    >
                      {m.ui_rewind({}, opts)}
                    </button>
                  </div>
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
                        {plan?.witness[0]?.[1] === i ||
                        (run.eventPath?.[0]?.[0] === current.site && run.eventPath[0][1] === i)
                          ? '→ '
                          : ''}
                        {g.label(id)}
                        {status && g.sep + m[`ui_${status}`]({}, opts)}
                      </button>
                    )
                  })}
                {current.nextRoot !== undefined && (
                  <button
                    className="kg-button"
                    onClick={() =>
                      update({
                        kind: 'confirmed',
                        root: current.nextRoot!,
                        picks: [],
                        linked: { root: history.root, picks: history.picks },
                      })
                    }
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
                <p className="text-sm">{m.ui_unsure({}, opts)}</p>
                {run.sites.map((site) => {
                  const node = g.nodes.get(site)!
                  return (
                    <section className="mt-3 space-y-2 rounded-lg border p-3" key={site}>
                      <h3 className="font-semibold">
                        {g.titles.get(manifest.owners[site])}
                        {g.sep}
                        {nodeTitle(g, node)}
                      </h3>
                      {node.details.map(
                        (d, i) =>
                          d.source === 'derived' &&
                          d.fact.kind === 'prompt' && (
                            <p key={i}>
                              <Prompt parts={promptLine(d.fact.text[g.key], g.sep)} />
                            </p>
                          ),
                      )}
                      {node.kind === 'menu' && (
                        <ul className="list-inside list-disc">
                          {node.options.map((id) => (
                            <li key={id}>{g.label(id)}</li>
                          ))}
                        </ul>
                      )}
                      <button className="kg-button" onClick={() => open?.(site)}>
                        {m.ui_detail({}, opts)}
                      </button>
                      <button className="kg-button" onClick={() => update({ ...history, observed: site })}>
                        {m.ui_observed_pick({ scene: g.label(site) }, opts)}
                      </button>
                    </section>
                  )
                })}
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
          {[...groups].map(([section, endings]) => (
            <optgroup key={section} label={g.titles.get(section)}>
              {endings.map((n) => (
                <option key={n.id} value={n.id}>
                  {g.titles.get(section)}
                  {g.sep}
                  {g.label(n.id)}
                </option>
              ))}
            </optgroup>
          ))}
          {events.length > 0 && (
            <optgroup label={m.ui_event({}, opts)}>
              {events.map(({ id }) => (
                <option key={id} value={id}>
                  {g.titles.get(manifest.owners[id])}
                  {g.sep}
                  {g.label(id)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {!run.unreachable && prerequisites}
        <p className="text-sm">
          <Inline
            guide={g}
            open={open}
            line={entryNote(g, first && !run.scope?.linked ? manifest.owners[first] : undefined)}
          />
        </p>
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
        <Modal
          title={m[`ui_${dialog}`]({}, opts)}
          locale={locale}
          close={() => show(undefined)}
          afterClose={() => {
            if (pending.current) open?.(pending.current)
            pending.current = undefined
          }}
        >
          {dialog === 'save_points' ? (
            <SavePoints
              guide={g}
              start={start}
              goal={goals.has(goal) ? goal : ''}
              open={(id) => {
                pending.current = id
                show(undefined)
              }}
            />
          ) : (
            <>
              <p className="mb-3 text-sm">{achievementNote(g)}</p>
              {manifest.achievements.map((a, i) => (
                <label key={a.apiKey} className="flex min-h-10 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checklist.has(a.apiKey)}
                    onChange={(e) => store.check(a.apiKey, e.target.checked)}
                  />
                  <span>
                    {g.achievement(i)}
                    {g.sep}
                    {m.ui_unverified({}, opts)}
                  </span>
                </label>
              ))}
            </>
          )}
        </Modal>
      )}
    </aside>
  )
}
