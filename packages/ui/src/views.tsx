import { LocateFixed } from 'lucide-react'
import { messages } from './messages'
import { NodeBadges, nodeTitle } from './nodes'
import { ReadingPinButton } from './reading'
import type {
  ChapterReadingViewProps,
  CompanionPanelProps,
  Destination,
  GuideNode,
  Localized,
  Option,
  SlotMetadata,
} from './types'

export function ChapterReadingView({
  title,
  overview,
  rail,
  nodes,
  onSelect,
  locale,
  onLocateInChart,
  navigation,
  spoilerNotice,
  pin,
}: ChapterReadingViewProps) {
  const t = messages[locale]
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const grouped = new Set(
    nodes.flatMap((node) => {
      if (node.kind === 'choice-menu') return node.options.map((option) => option.id)
      if (node.kind === 'condition') return node.branches.map((branch) => branch.id)
      return []
    }),
  )
  // Hosts can supply the notice explicitly. Older catalogs put the same
  // placeholder on every menu and answer when outcomes are concealed.
  const choices = nodes.filter((node) => node.kind === 'choice-menu' || node.kind === 'choice-option')
  const repeated = choices.length > 1 && choices.every((node) => node.note?.outcome === choices[0]!.note?.outcome)
  const notice = spoilerNotice ?? (repeated ? choices[0]!.note?.outcome : undefined)

  function prose(node: GuideNode, buttonLabel = node.title) {
    const note = node.note
    return (
      <>
        {!!node.badges?.length && (
          <div className="kg-row">
            <NodeBadges values={node.badges} locale={locale} />
          </div>
        )}
        {note?.title && <p>{note.title}</p>}
        {note?.outcome && note.outcome !== notice && <p>{note.outcome}</p>}
        {note?.hint && <p>{note.hint}</p>}
        {note?.caution && <p className="kg-check">{note.caution}</p>}
        {node.kind === 'ending' && node.summary !== notice && <p>{node.summary}</p>}
        {node.kind === 'event' && node.description !== notice && <p>{node.description}</p>}
        {node.kind === 'condition' && (
          <details>
            <summary>
              {t.basis} · {node.result}
            </summary>
            {node.checks.map((check, index) => (
              <p key={index}>{check}</p>
            ))}
          </details>
        )}
        {node.kind === 'condition-branch' && node.result !== buttonLabel && <p>{node.result}</p>}
      </>
    )
  }

  return (
    <section className="kg-reading" aria-label={title} lang={locale}>
      {rail}
      <div>
        <h2>{title}</h2>
        {overview}
        {notice && <p className="kg-reading-notice">{notice}</p>}
        {nodes
          .filter((node) => !grouped.has(node.id))
          .map((node) => {
            const items: readonly (Option | Destination)[] =
              node.kind === 'choice-menu' ? node.options : node.kind === 'condition' ? node.branches : []
            return (
              <article key={node.id} data-kind={node.kind}>
                <div className="kg-eyebrow">{t[node.kind]}</div>
                <div className="kg-reading-title">
                  <h3>
                    <button
                      type="button"
                      className="kg-link"
                      data-reading-id={node.id}
                      onClick={() => onSelect(node.id)}
                    >
                      {nodeTitle(node)}
                    </button>
                  </h3>
                  {pin && <ReadingPinButton pin={pin} locale={locale} id={node.id} label={nodeTitle(node)} />}
                </div>
                {prose(node)}
                {!!items.length && (
                  <ol className="kg-options">
                    {items.map((item) => {
                      const child = byId.get(item.id)
                      return (
                        <li key={item.id}>
                          <div className="kg-reading-title">
                            <button
                              type="button"
                              className="kg-link"
                              data-reading-id={item.id}
                              onClick={() => onSelect(item.id)}
                            >
                              {'index' in item && `${item.index + 1}. `}
                              {item.label}
                            </button>
                            {pin && <ReadingPinButton pin={pin} locale={locale} id={item.id} label={item.label} />}
                          </div>
                          {child && prose(child, item.label)}
                        </li>
                      )
                    })}
                  </ol>
                )}
                {onLocateInChart && (
                  <button type="button" className="kg-row kg-locate" onClick={() => onLocateInChart(node.id)}>
                    <LocateFixed size={16} aria-hidden />
                    {t.locate}
                  </button>
                )}
              </article>
            )
          })}
        {navigation && <footer className="kg-row">{navigation}</footer>}
      </div>
    </section>
  )
}

export function SlotMetadataReviewCard({ slot, locale }: Localized & { slot: SlotMetadata }) {
  const t = messages[locale]
  return (
    <section className="kg-slot" lang={locale}>
      <h3>
        {t.review} · {slot.slot}
      </h3>
      <p>{t.readOnly}</p>
      <dl>
        <dt>{t.date}</dt>
        <dd>{slot.date}</dd>
        <dt>{t.candidates}</dt>
        {slot.candidates.length ? slot.candidates.map((name, i) => <dd key={i}>{name}</dd>) : <dd>{t.unknown}</dd>}
      </dl>
    </section>
  )
}

export function CompanionPanel(props: CompanionPanelProps) {
  const { locale, goals, goal, constraints, witness, rollback, spoilers, slot } = props
  const t = messages[locale]
  function jump(target: Destination) {
    return (
      <button type="button" className="kg-link" onClick={() => props.onSelect(target.id)}>
        {target.label}
      </button>
    )
  }
  function steps(items: readonly Destination[]) {
    return (
      <ol>
        {items.map((step, i) => (
          <li key={i}>{jump(step)}</li>
        ))}
      </ol>
    )
  }
  return (
    <aside className="kg-guide" lang={locale} aria-label={t.guide}>
      <h2>{t.guide}</h2>
      <label>
        {t.goal}
        <select value={goal} onChange={(e) => props.onGoalChange(e.target.value)}>
          {goals.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="kg-chip" onClick={() => props.onSpoilersChange(!spoilers)}>
        {spoilers ? t.hideSpoilers : t.showSpoilers}
      </button>
      {!!constraints.length && (
        <fieldset>
          <legend>{t.history}</legend>
          {constraints.map((control) => (
            <label key={control.id}>
              {control.label}
              <select
                value={control.value}
                onChange={(e) => {
                  const value = e.target.value
                  control.onChange(value === 'unknown' ? value : value === '1' ? 1 : 0)
                }}
              >
                <option value="unknown">{t.unknown}</option>
                <option value="0">{t.no}</option>
                <option value="1">{t.yes}</option>
              </select>
            </label>
          ))}
        </fieldset>
      )}
      {!!witness.length && (
        <section>
          <h3>{t.witness}</h3>
          {steps(witness)}
        </section>
      )}
      {rollback && (
        <section>
          <h3>{t.rollback}</h3>
          {jump(rollback.checkpoint)}
          {steps(rollback.steps)}
        </section>
      )}
      {slot && <SlotMetadataReviewCard slot={slot} locale={locale} />}
    </aside>
  )
}
