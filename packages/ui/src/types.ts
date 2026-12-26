import type { ReactNode } from 'react'
import type { Achievement, EditorialBundle, SavePoint, SkipCause } from '../../model/src/index.ts'

export type Locale = 'zh' | 'en' | 'ja'
export type Appearance = 'light' | 'dark' | 'system'
export type Theme = {
  site: string
  light: Palette
  dark: Palette
}
export interface Palette {
  'bg-page': string
  'bg-surface': string
  'bg-sidebar': string
  'bg-canvas': string
  'kg-menu-bg'?: string
  'ink-primary': string
  'ink-muted': string
  primary: string
  'primary-foreground': string
  'focus-ring': string
  'chart-edge': string
}
export interface Localized {
  locale: Locale
}
export interface AppearanceSwitcherProps extends Localized {
  theme: Theme
}
export interface LocaleSwitcherProps extends Localized {
  onLocaleChange: (locale: Locale) => void
}
export interface SiteShellProps extends AppearanceSwitcherProps, LocaleSwitcherProps {
  brand: ReactNode
  navigation: ReactNode
  children: ReactNode
}
export interface SavePointsDialogProps extends Localized {
  savePoints: readonly SavePoint[]
  chapterLabels?: Readonly<Record<string, string>>
  spoilers?: boolean
  menuNumber?: (menu: string) => number | undefined
  onLocateInChart: (menu: string) => void
}
export interface AchievementsViewProps extends Localized {
  achievements: readonly Achievement[]
  completed: ReadonlySet<string>
  onCompletionChange: (id: string, checked: boolean) => void
  onLocateInChart: (exitId: string) => void
  locateLabel?: string | ((exitId: string) => string | undefined)
  onGoalChange: (exitId: string) => void
}
export interface EditorialPageProps extends Localized {
  editorial: EditorialBundle
}
export interface SkipCauseSectionProps extends NodeNavigation {
  skipCause: SkipCause
  nodes?: ReadonlyMap<string, GuideNode>
}
export type Badge =
  | 'required'
  | 'free'
  | 'selectedPath'
  | 'trap'
  | 'risk'
  | 'return'
  | 'visited'
  | 'met'
  | 'skipped'
  | 'unknown'
export interface Destination {
  id: string
  label: string
}
export interface Option extends Destination {
  /** Zero-based position in the source menu, independent of the localized label. */
  index: number
}
export interface Note {
  title?: string
  outcome: string
  hint?: string
  background?: string
  caution?: string
}
export interface UiNodeDetail {
  skipCause?: SkipCause
}
interface BaseNode extends UiNodeDetail {
  id: string
  hasSavePoint?: boolean
  chapter: string
  title: string
  badges?: readonly Badge[]
  note?: Note
}
export type GuideNode = BaseNode &
  (
    | { kind: 'choice-menu'; options: readonly Option[] }
    | { kind: 'choice-option'; index: number; menu: Destination; impacts?: readonly Destination[] }
    | { kind: 'condition'; checks: readonly string[]; result: string; branches: readonly Destination[] }
    | { kind: 'condition-branch'; condition: Destination; result: string }
    | { kind: 'ending'; tone?: 'positive' | 'negative'; summary: string }
    | { kind: 'event'; date?: boolean; description: string; next?: Destination }
  )
export type NodeKind = GuideNode['kind']
export interface NodeNavigation extends Localized {
  onSelect: (id: string) => void
}
export interface FlowchartNodeCardProps extends NodeNavigation {
  node: GuideNode
  hasSavePoint?: boolean
  current?: boolean
  inspected?: boolean
  width?: number
  className?: string
}
export interface Point {
  x: number
  y: number
}
export interface Size {
  width: number
  height: number
}
export interface PositionedNode extends Point {
  node: GuideNode
  width?: number
  height: number
}
export interface ChartEdge {
  id: string
  from?: string
  to?: string
  port?: number
  path: string
  state?: 'plan' | 'trap' | 'active'
}
export interface MinimapProps {
  size: Size
  nodes: readonly PositionedNode[]
  viewport: Point & Size
  currentId?: string
  onNavigate?: (point: Point) => void
}
export interface FlowchartCanvasProps extends NodeNavigation, Omit<MinimapProps, 'viewport' | 'onNavigate'> {
  edges: readonly ChartEdge[]
  /** Increment seq for each explicit jump, including repeats to the same card. */
  locateRequest?: { id: string; seq: number }
  readingHref: string
  hideReadingLink?: boolean
  onReset?: () => void
  inspectedId?: string
}
export interface SheetHistory {
  entries: readonly string[]
  index: number
}
export interface NodeDetailProps extends NodeNavigation, UiNodeDetail {
  node: GuideNode
  nodes?: ReadonlyMap<string, GuideNode>
}
export interface ReadingPin {
  id: string | null
  set: (id: string | null) => void
  failed: boolean
}
export interface NodeDetailSheetProps extends Localized {
  pin?: ReadingPin
  history: SheetHistory
  nodes: ReadonlyMap<string, GuideNode>
  onHistoryChange: (history: SheetHistory) => void
  onClose: () => void
  footer?: ReactNode
}
export interface DateRailProps extends Localized {
  day: number
  onDayChange: (day: number) => void
}
export interface ChapterReadingViewProps extends NodeNavigation {
  pin?: ReadingPin
  title: string
  overview: ReactNode
  nodes: readonly GuideNode[]
  rail?: ReactNode
  onLocateInChart?: (id: string) => void
  navigation?: ReactNode
  spoilerNotice?: string
}
export type HistoryBit = 0 | 1 | 'unknown'
export interface HistoryControl {
  id: string
  label: string
  value: HistoryBit
  onChange: (value: HistoryBit) => void
}
export interface SlotMetadata {
  slot: string
  date: string
  candidates: readonly string[]
}
export interface CompanionPanelProps extends NodeNavigation {
  goals: readonly Destination[]
  goal: string
  onGoalChange: (id: string) => void
  constraints: readonly HistoryControl[]
  witness: readonly Destination[]
  rollback?: { checkpoint: Destination; steps: readonly Destination[] }
  spoilers: boolean
  onSpoilersChange: (visible: boolean) => void
  slot?: SlotMetadata
}
