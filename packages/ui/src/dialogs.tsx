import * as Dialog from '@radix-ui/react-dialog'
import { Bookmark, CircleHelp, CornerDownRight, LocateFixed, Sparkles, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { translate } from './guidebook'
import { messages } from './messages'
import { NodeBadges, NodeSwatch } from './nodes'
import type { Localized, NodeKind, SavePointsDialogProps } from './types'

function GuideDialog({
  locale,
  title,
  icon,
  children,
  onClose,
}: Localized & {
  title: string
  icon: ReactNode
  children: ReactNode
  onClose?: () => void
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="kg-guide-trigger" lang={locale} aria-label={title} title={title}>
        {icon}
        <span>{title}</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="kg-overlay" />
        <Dialog.Content
          className="kg-book-dialog"
          lang={locale}
          aria-describedby={undefined}
          onCloseAutoFocus={onClose}
        >
          <header className="kg-row">
            {icon}
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="kg-close" aria-label={messages[locale].close}>
              <X />
            </Dialog.Close>
          </header>
          <div className="kg-book-body" tabIndex={0} role="region" aria-label={title}>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const saveInstruction = [
  '选择前先在游戏里存档。',
  'Save in the game before choosing.',
  '選択する前にゲーム内でセーブする。',
] as const

function Checkpoint({
  locale,
  point,
  number,
  spoilers,
  onLocate,
}: Localized & {
  point: SavePointsDialogProps['savePoints'][number]
  number?: number
  spoilers: boolean
  onLocate: () => void
}) {
  const t = messages[locale]
  const text = translate(locale)
  const [revealed, setRevealed] = useState(false)
  const [below, setBelow] = useState(false)
  const outcomes = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (!revealed) return
    const list = outcomes.current!
    // Watch the final outcome, excluding the list's trailing margin.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setBelow(entry.boundingClientRect.bottom > entry.rootBounds!.bottom)
      },
      { root: list.closest('.kg-book-body'), threshold: 1, rootMargin: '0px 0px 1px' },
    )
    observer.observe(list.lastElementChild!)
    return () => observer.disconnect()
  }, [revealed])
  const details = useId()
  const visible = spoilers || revealed
  const location = text(point.date) + (number === undefined ? '' : ` · #${number}`)
  return (
    <article className="kg-checkpoint">
      <h4>
        {location}
        {revealed && below && (
          <small role="status">{text(['下方展开结果 ↓', 'Outcomes below ↓', '下に結果を表示 ↓'])}</small>
        )}
      </h4>
      <div className="kg-row">
        <Dialog.Close className="kg-chip" onClick={onLocate}>
          <LocateFixed aria-hidden size={16} />
          {t.locate}
          <span className="kg-sr"> · {location}</span>
        </Dialog.Close>
        {!spoilers && (
          <button
            type="button"
            className="kg-link"
            aria-expanded={revealed}
            aria-controls={details}
            onClick={() => {
              setBelow(false)
              setRevealed(!revealed)
            }}
          >
            {revealed
              ? text(['隐藏分歧去向', 'Hide outcomes', '分岐先を隠す'])
              : text(['显示分歧去向', 'Reveal outcomes', '分岐先を表示'])}
            <span className="kg-sr"> · {location}</span>
          </button>
        )}
      </div>
      <div id={details} hidden={!visible}>
        {visible && (
          <>
            <h5>{text(point.title)}</h5>
            <p>{text(point.purpose)}</p>
            <ol ref={outcomes}>
              {point.branches.map((branch) => (
                <li key={branch.pick} value={branch.pick + 1}>
                  <strong>{text(branch.label)}</strong>
                  <span>
                    <CornerDownRight aria-hidden size={15} />
                    {text(branch.leadsTo)}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </article>
  )
}

export function SavePointsDialog({
  locale,
  savePoints,
  chapterLabels,
  spoilers = true,
  menuNumber,
  onLocateInChart,
}: SavePointsDialogProps) {
  const t = messages[locale]
  const text = translate(locale)
  const groups = new Map<string, (typeof savePoints)[number][]>()
  for (const point of savePoints) {
    const group = groups.get(point.chapter)
    if (group) group.push(point)
    else groups.set(point.chapter, [point])
  }
  const pending = useRef<string | null>(null)
  function locate() {
    const menu = pending.current
    pending.current = null
    if (menu !== null) onLocateInChart(menu)
  }
  return (
    <GuideDialog locale={locale} title={t.savePoints} icon={<Bookmark aria-hidden />} onClose={locate}>
      <p className="kg-save-intro">{text(saveInstruction)}</p>
      {Array.from(groups, ([chapter, points]) => (
        <section key={chapter}>
          <h3 className={chapterLabels?.[chapter] === text(points[0]!.date) ? 'kg-sr' : undefined}>
            {chapterLabels?.[chapter] ?? chapter}
          </h3>
          {points.map((point) => (
            <Checkpoint
              key={`${point.id}/${spoilers}`}
              locale={locale}
              point={point}
              spoilers={spoilers}
              number={menuNumber?.(point.menu)}
              onLocate={() => {
                pending.current = point.menu
              }}
            />
          ))}
        </section>
      ))}
    </GuideDialog>
  )
}

const nodeDescriptions = {
  'choice-menu': ['游戏在这里等你选择。', 'The game pauses for your decision.', 'ここで選択肢が表示される。'],
  'choice-option': [
    '编号与游戏里的选项顺序一致。',
    'Answers follow the order shown in the game.',
    '番号はゲーム内の選択肢の順番。',
  ],
  condition: [
    '游戏会检查之前的选择或通关记录。',
    'The game checks earlier choices or clears.',
    '過去の選択やクリア状況を判定する。',
  ],
  'condition-branch': [
    '游戏根据判定结果自动前进。',
    'The result determines which path opens automatically.',
    '判定結果に応じて自動で進む。',
  ],
  ending: ['这条路线在这里结束。', 'This path ends here.', 'このルートの終着点。'],
  event: ['沿途可以触发的场景。', 'A scene you can encounter along the way.', '途中で見られるシーン。'],
} as const satisfies Record<NodeKind, readonly [string, string, string]>

const advice = {
  required: ['要达成目标，必须这样选。', 'Every path to the goal needs this answer.', '目標に到達するために必ず選ぶ。'],
  free: [
    '可替换。还有其他选法能达成目标。',
    'Replaceable. Another choice can also reach the goal.',
    '変更可能。他の選択でも目標に届く。',
  ],
  trap: ['这样选会错过标出的路线。', 'This answer closes the listed route.', 'この選択で該当ルートに進めなくなる。'],
  risk: [
    '能否进入标出的路线还取决于其他选择。',
    'Other choices may still lock you out of the listed route.',
    '他の選択次第で該当ルートを逃す。',
  ],
  visited: ['已在攻略里记录。', 'Recorded in your guide.', '攻略に記録済み。'],
} as const

export function HelpLegendDialog({ locale }: Localized) {
  const t = messages[locale]
  const text = translate(locale)
  const shortcuts = [
    ['Ctrl+K', t.search],
    ['Esc', t.close],
    ['+ / −', `${t.zoomIn} / ${t.zoomOut}`],
    ['0', t.reset],
    ['← ↑ ↓ →', text(['方向键平移流程图', 'Arrow keys pan the chart', '矢印キーで図を移動'])],
  ] as const
  return (
    <GuideDialog locale={locale} title={t.help} icon={<CircleHelp aria-hidden />}>
      <section>
        <h3>{t.guide}</h3>
        <p>
          {text([
            '选定目标，按实际情况填写游玩记录。沿最短路径逐步记录选择。若目标已无法到达，请回到建议的存档点再试。',
            'Choose a goal and enter your play history. Follow the shortest path and record each answer. If the goal becomes unreachable, try again from the suggested checkpoint.',
            '目標を選び、プレイ履歴を入力する。最短ルートに沿って選択を記録し、目標に届かなくなったら、案内されたセーブ地点からやり直す。',
          ])}
        </p>
      </section>
      <section>
        <h3>{t.chart}</h3>
        <dl className="kg-legend">
          {(Object.keys(nodeDescriptions) as NodeKind[]).map((kind) => (
            <div key={kind}>
              <dt>
                <NodeSwatch kind={kind} locale={locale} />
              </dt>
              <dd>{text(nodeDescriptions[kind])}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>{text(['路线标记', 'Route badges', 'ルートの目印'])}</h3>
        <dl className="kg-legend">
          {(Object.keys(advice) as (keyof typeof advice)[]).map((badge) => (
            <div key={badge}>
              <dt>
                <NodeBadges values={[badge]} locale={locale} />
              </dt>
              <dd>{text(advice[badge])}</dd>
            </div>
          ))}
          <div>
            <dt>
              <span className="kg-badge kg-info">
                <Bookmark aria-hidden size={14} />
                {t.savePoint}
              </span>
            </dt>
            <dd>{text(saveInstruction)}</dd>
          </div>
          <div>
            <dt>
              <span className="kg-badge kg-neutral">
                <Sparkles aria-hidden size={14} />
                {t.event}
              </span>
            </dt>
            <dd>{text(['可以设为攻略目标的场景。', 'A scene you can set as a goal.', '目標に設定できるシーン。'])}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h3>{text(['快捷键', 'Keyboard shortcuts', 'ショートカットキー'])}</h3>
        <p>
          {text([
            '先聚焦流程图，再缩放、重置或平移。',
            'Focus the chart to zoom, reset or pan.',
            '拡大・縮小、リセット、移動は図にフォーカスしてから行います。',
          ])}
        </p>
        <dl className="kg-legend">
          {shortcuts.map(([key, action]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </section>
    </GuideDialog>
  )
}
