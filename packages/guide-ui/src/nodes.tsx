import type { GuideNode, Segment, ReferenceToken as Token } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { cardSlots } from './card-slots.ts'
import { nodeTitle, semanticBlocks, type Example, type Guide, type Link, type Line } from './model.ts'
export type Navigation = { guide: Guide; open?: (id: string) => void }
export function ReferenceToken({ guide: g, token, open }: Navigation & { token: Token | Link }) {
  const link = 'ref' in token ? g.token(token) : token
  return (
    <a
      className="kg-chip"
      href={g.href(link)}
      data-status={link.status}
      onClick={(event) => {
        if (
          open &&
          link.id &&
          g.nodes.has(link.id) &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.button === 0
        ) {
          event.preventDefault()
          open(link.id)
        }
      }}
    >
      {link.label}
      {link.status && <small> {m[`ui_${link.status}`]({}, { locale: g.locale })}</small>}
    </a>
  )
}
export function Prompt({ parts }: { parts: string[] }) {
  const [first, ...body] = parts
  return body.length ? (
    <>
      <strong className="font-medium text-(--accent)">{first}</strong>
      {body}
    </>
  ) : (
    <>{first}</>
  )
}
export function Inline({ line, ...nav }: Navigation & { line: Line }) {
  return (
    <>{line.map((part, i) => (typeof part === 'string' ? part : <ReferenceToken key={i} token={part} {...nav} />))}</>
  )
}
export function CommentSegments({ segments, ...nav }: Navigation & { segments: Segment[] }) {
  return <Inline line={nav.guide.segments(segments)} {...nav} />
}
export function FlowchartNodeCard({
  guide,
  node,
  open,
  selected,
}: Navigation & { node: GuideNode; selected?: boolean }) {
  const { size, title, kind, status, badge } = cardSlots(guide, node)
  if (node.kind === 'condition')
    return (
      <div
        className="kg-card relative text-sm leading-6 wrap-anywhere"
        data-kind={node.kind}
        style={size}
        aria-current={selected ? 'step' : undefined}
      >
        <button
          type="button"
          aria-label={title}
          className="block text-xs font-medium leading-4 after:absolute after:inset-0"
          onClick={() => open?.(node.id)}
        >
          {nodeTitle(guide, node)}
        </button>
        <span className="[&_a]:relative [&_a]:inline">
          <Inline guide={guide} open={open} line={guide.question(node)} />
        </span>
      </div>
    )
  return (
    <button
      type="button"
      className="kg-card"
      style={size}
      data-kind={node.kind}
      data-status={status}
      aria-current={selected ? 'step' : undefined}
      onClick={() => open?.(node.id)}
    >
      <span className="flex flex-wrap justify-between text-xs font-medium leading-4">
        <span>{kind}</span>
        {badge && <span>{badge}</span>}
      </span>
      <span className="block text-sm font-semibold leading-6 wrap-anywhere text-balance">{title}</span>
    </button>
  )
}
function Examples({ paths, ...nav }: Navigation & { paths: Example[] }) {
  const opts = { locale: nav.guide.locale }
  const first = paths[0].steps
  let shared = 0
  if (paths.length > 1) {
    while (shared < first.length && paths.every((p) => p.steps[shared]?.id === first[shared].id)) shared++
  }
  const picks = (steps: Link[]) => (
    <p>
      <Inline {...nav} line={steps.flatMap((step, i) => (i ? [' → ', step] : [step]))} />
    </p>
  )
  return (
    <>
      {paths.map(({ title, starts, steps }, i) =>
        steps.length ? (
          <details className="rounded-lg border p-2" key={i}>
            <summary className="font-medium">{title}</summary>
            <p>{starts}</p>
            {shared > 0 && steps.length > shared && <small>{m.ui_branch_path({}, opts)}</small>}
            {picks(steps.slice(shared))}
          </details>
        ) : (
          <p key={i}>{[title, starts].filter(Boolean).join(nav.guide.sep)}</p>
        ),
      )}
      {shared > 0 && (
        <details className="rounded-lg border p-2">
          <summary>{m.ui_shared_path({}, opts)}</summary>
          {picks(first.slice(0, shared))}
        </details>
      )}
    </>
  )
}
export function NodeDetailPanel({ node, ...nav }: Navigation & { node: GuideNode }) {
  return (
    <article className="space-y-4 break-words">
      <h2 tabIndex={-1} className="text-xl font-semibold">
        {nodeTitle(nav.guide, node)}
      </h2>
      {semanticBlocks(nav.guide, node).map(
        ({ detail: d, lines, examples }, i) =>
          lines.length > 0 && (
            <div
              key={i}
              data-purpose={d?.purpose}
              data-source={d?.source}
              data-scope={d?.scope.kind}
              data-ownership={d?.ownership}
              data-priority={d?.priority}
              className="space-y-2 leading-7"
            >
              {lines.map((line, j) => (
                <p key={j}>
                  {d?.source === 'derived' &&
                  d.fact.kind === 'prompt' &&
                  line.every((part) => typeof part === 'string') ? (
                    <Prompt parts={line} />
                  ) : (
                    <Inline {...nav} line={line} />
                  )}
                </p>
              ))}
              {!!examples?.length && <Examples {...nav} paths={examples} />}
            </div>
          ),
      )}
    </article>
  )
}
