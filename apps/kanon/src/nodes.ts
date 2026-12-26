import type { Predicate, SemanticNode } from '@key-guides/model'
import { badEndingMarkers } from '@key-guides/kanon/policy'
import type { Badge, GuideNode, Locale } from '@key-guides/ui'
import { messages } from '@key-guides/ui'
import { opportunities } from '@key-guides/planner'
import { type Guide, type Menu } from './catalog'
import { retryHints, type Analysis, type Progress } from './progress'
import { translate, name, positions, dateLabel, type Translate } from './words'

export function basis(test: Predicate, g: Guide, t: Translate): string {
  switch (test[0]) {
    case 'clear':
      return test[1] === 12001 ? t('名雪通关', 'Nayuki cleared', '名雪クリア') : t('舞通关', 'Mai cleared', '舞クリア')
    case 'score':
      return t('亚由分数', 'Ayu points', 'あゆの得点') + ' ≥ ' + test[1]
    case 'picked':
    case 'carried':
      return '#' + (g.cards[test[1]] as Menu).number + '.' + (test[2] + 1)
    case 'visited':
      return t('已出现', 'Offered', '表示済み') + ' #' + (g.cards[test[1]] as Menu).number
    case 'not':
      return '¬(' + basis(test[1], g, t) + ')'
    case 'and':
    case 'or': {
      const [op, ...parts] = test
      return (
        '(' +
        parts
          .map((part) => basis(part, g, t))
          .join(op === 'and' ? t(' 且 ', ' and ', ' かつ ') : t(' 或 ', ' or ', ' または ')) +
        ')'
      )
    }
  }
}

export function clearRequirement(menu: Menu, p: Progress) {
  if (menu.number === 85) return p.nayuki
  if (menu.number === 118) return p.mai
}

export function scoreBadge(card: SemanticNode, locale: Locale) {
  if (card.semanticKind === 'choice-option' && card.gain) return name('ayu', locale) + ' +' + card.gain
}

export function buildNodes(
  g: Guide,
  locale: Locale,
  p: Progress,
  a: Analysis,
  general: ReturnType<typeof opportunities>,
) {
  const t = translate(locale)
  const m = messages[locale]
  const l = positions[locale]
  const { notes, events, anchors } = g.details
  const { spoilers } = p
  const goal = g.cards[p.goal]
  const plans = a.groups.flatMap(({ path }) => (path.result ? [path.result] : []))
  function title(c: SemanticNode): string {
    switch (c.semanticKind) {
      case 'choice-menu':
        return '#' + c.number + '  ' + c.title[locale]
      case 'choice-option':
        return c.title[locale]
      case 'ending':
        return spoilers ? c.title[locale] : name(c.section, locale) + ' · ' + m.ending + ' ' + c.marker
      case 'event':
        return spoilers
          ? c.title[locale]
          : m.event + ' · #' + (g.cards[c.owner] as Menu).number + '.' + (c.source.index + 1)
      case 'condition-branch':
      case 'condition':
        return c.title[locale]
    }
  }
  const link = (id: string) => ({ id, label: title(g.cards[id]!) })
  function warning(c: Extract<SemanticNode, { semanticKind: 'choice-option' }>) {
    const options = a.sites.includes(c.owner) ? a.warnings : general
    const w = options[c.owner]?.[c.source.index]
    const list = (ids: string[]) => ids.map((id) => name(id, locale)).join(t('、', ', ', '、'))
    const labels = []
    if (w?.lose.length) {
      const routes = list(w.lose)
      labels.push(
        spoilers
          ? t('关闭' + routes + '线', 'Closes ' + routes, routes + 'ルート消失')
          : t('路线分支', 'Route split', 'ルート分岐'),
      )
    }
    if (w?.risk.length) {
      labels.push(spoilers ? t('可能错过', 'At risk', '逃す可能性') + ' · ' + list(w.risk) : m.risk)
    }
    const next = g.cards[c.next]!
    // A bad ending can itself be the goal and may have more than one entry.
    const wrongEnd =
      next.semanticKind === 'ending' &&
      next.id !== p.goal &&
      (badEndingMarkers.has(next.marker!) || g.edges[c.owner]!.includes(p.goal))
    // A goal may require a specific answer even within a single route.
    const blocksGoal =
      (goal?.semanticKind === 'ending' && w?.lose.includes(goal.section)) ||
      (plans.length > 0 &&
        plans.every((plan) => plan.required.some(([site, index]) => site === c.owner && index !== c.source.index)))
    return { trap: wrongEnd || blocksGoal, text: labels.join(' / ') }
  }
  const nodes = new Map<string, GuideNode>()
  for (const card of g.all) {
    const { id, section } = card
    const owner = 'owner' in card ? g.cards[card.owner]! : card
    const chapter = events.sections[section]!.title[l]
    const context =
      owner.semanticKind === 'choice-menu' && !section.startsWith('jan')
        ? dateLabel(Number(owner.date.slice(3)), locale) + ' · ' + chapter
        : chapter
    const badges: Badge[] = []
    const base = { id, chapter: context, title: title(card), badges, skipCause: g.skipById.get(id) }
    let node: GuideNode
    switch (card.semanticKind) {
      case 'choice-menu': {
        if (a.picks.has(id)) badges.push('visited')
        const info = notes[id]!
        const prompt = anchors[id]!.prompt[l]
        const gate = clearRequirement(card, p)
        const advice =
          card.number === 118
            ? t(
                '在这里分档。追问进入佐祐理线，不问继续舞线。',
                'Save here. Ask for Sayuri’s route or leave it alone to stay with Mai.',
                'ここでセーブを分け、佐祐理なら訊き、舞なら訊かない。',
              )
            : card.number === 85
              ? t('按喜好选择。', 'Choose either reply.', '好きな方を選ぼう。')
              : info.summary[l]
        const requirement =
          gate === undefined
            ? ''
            : (card.number === 85
                ? t('需要名雪通关', 'Requires a Nayuki clear', '名雪クリアが必要')
                : t('需要舞通关', 'Requires a Mai clear', '舞クリアが必要')) +
              ' · ' +
              (gate === 'unknown' ? m.unknown : gate ? m.yes : m.no)
        node = {
          ...base,
          kind: card.semanticKind,
          hasSavePoint: g.saveMenus.has(id),
          options: card.children.map((child, index) => ({ ...link(child), index })),
          note: {
            outcome: [advice, requirement].filter(Boolean).join(' '),
            title: prompt ?? undefined,
            hint: spoilers ? info.outcome?.[l] : undefined,
          },
        }
        break
      }
      case 'choice-option': {
        const { index } = card.source
        const w = warning(card)
        if (a.picks.get(card.owner) === index) badges.push('visited')
        const advice = a.advice.get(id)
        if (advice) badges.push(advice)
        if (w.trap) badges.push('trap')
        const impacts = [link(card.next)]
        for (const [key, event] of Object.entries(events.events)) {
          if (event.menu === card.owner && event.pick === index) impacts.push(link('event/' + key))
        }
        node = {
          ...base,
          kind: card.semanticKind,
          menu: link(card.owner),
          index,
          impacts,
          note: {
            outcome: spoilers ? notes[card.owner]!.options[index]![l] : m.next + ' · ' + impacts[0]!.label,
            hint:
              p.goal === 'event/quiet-prank-week' &&
              owner.semanticKind === 'choice-menu' &&
              owner.number === 60 &&
              index === 0
                ? t('ME 版请选择 #60.2。', 'ME players choose #60.2.', 'ME版では #60.2 を選んでください。')
                : undefined,
            caution: w.text,
          },
        }
        break
      }
      case 'condition': {
        const known = a.checks.get(id)
        const clear = card.basis[0] === 'clear' ? (card.basis[1] === 12001 ? p.nayuki : p.mai) : 'unknown'
        const passed = known ?? (clear === 'unknown' ? undefined : !!clear)
        const branches = card.children.map(link)
        node = {
          ...base,
          kind: card.semanticKind,
          branches,
          checks: [basis(card.basis, g, t)],
          result: passed === undefined ? m.unknown : branches[passed ? 0 : 1]!.label,
          note: {
            outcome: t(
              '游戏自动判定，无需作答。',
              'The game checks this automatically.',
              '自動判定のため選択は不要です。',
            ),
          },
        }
        break
      }
      case 'condition-branch': {
        node = {
          ...base,
          kind: card.semanticKind,
          condition: link(card.owner),
          result: link(card.next).label,
        }
        break
      }
      case 'ending': {
        const terminal = events.terminals[id]!
        const hints = retryHints(g, a.run, id)
        node = {
          ...base,
          kind: card.semanticKind,
          summary:
            terminal.retryBySource && !hints.length
              ? t(
                  '按最后一道题查找回档建议。',
                  'Choose your last menu for recovery advice.',
                  '最後の選択から戻り先を確認しよう。',
                )
              : spoilers
                ? terminal.retry[l]
                : m.spoilers + ' · ' + m.guide,
          note: {
            outcome: spoilers
              ? hints.map((h) => h.hint[l]).join(' ') ||
                (terminal.retryBySource ? '' : events.sections[section]!.summary[l])
              : t('本轮结束。', 'This run ends here.', 'この周回はここで終了です。'),
          },
        }
        break
      }
      case 'event': {
        const event = events.events[id.slice(6)]!
        const next = link(card.owner + '/' + card.source.index)
        node = {
          ...base,
          kind: card.semanticKind,
          next,
          description: spoilers ? event.hint[l] : link(card.owner).label,
          note: spoilers && event.outcome ? { outcome: event.outcome[l] } : undefined,
        }
        break
      }
    }
    nodes.set(id, node)
  }
  return nodes
}
