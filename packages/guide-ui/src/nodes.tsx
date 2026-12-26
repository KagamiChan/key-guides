import type { GuideNode, Segment, ReferenceToken as Token } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { cardSlots } from './card-slots.ts'
import { nodeTitle, semanticBlocks, type Guide, type Link, type Line } from './model.ts'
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
function Inline({ line, ...nav }: Navigation & { line: Line }) {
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
      <span className="flex justify-between text-xs font-medium leading-4">
        <span>{kind}</span>
        {badge && <span>{badge}</span>}
      </span>
      <span className="block text-sm font-semibold leading-6 break-all">{title}</span>
    </button>
  )
}
export function NodeDetailPanel({ node, ...nav }: Navigation & { node: GuideNode }) {
  return (
    <article className="space-y-4 break-words">
      <h2 className="text-xl font-semibold">{nodeTitle(nav.guide, node)}</h2>
      {semanticBlocks(nav.guide, node).map(
        ({ detail: d, lines }, i) =>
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
                  <Inline {...nav} line={line} />
                </p>
              ))}
            </div>
          ),
      )}
    </article>
  )
}
