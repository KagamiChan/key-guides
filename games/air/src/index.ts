import type { GamePolicy } from '@key-guides/compiler'
import achievements from './achievements.json' with { type: 'json' }

export const air = {
  game: 'AIR',
  evidenceHash: '6294bfdf2861fafbc25da43571d99535ce333167d2e6ba4ac75397e8852a5d0a',
  catalogHash: '11e75c172f45f7db5b7b8087e3906472563f8b268b9781a2d858ab7d4995b403',
  sections: [
    {
      id: 'dream',
      chapter: 'DREAM',
      scenes: ['seen170', 'seen190', 'seen200', 'seen210', 'seen220', 'seen230', 'seen240', 'seen260', 'seen444'],
    },
    { id: 'misuzu', chapter: 'DREAM', scenes: ['seen241'] },
    { id: 'kano', chapter: 'DREAM', scenes: ['seen285', 'seen501'] },
    { id: 'minagi', chapter: 'DREAM', scenes: ['seen287', 'seen607', 'seen610'] },
    { id: 'summer', chapter: 'SUMMER', scenes: ['seen703'] },
    { id: 'air', chapter: 'AIR', scenes: ['seen163', 'seen203', 'seen233', 'seen420'] },
    { id: 'extra', chapter: 'First Sky', label: { zh: '初空', en: 'First Sky', ja: '初空' }, scenes: ['seen800'] },
  ],
  routes: [
    { id: 'misuzu', label: { zh: '观铃', en: 'Misuzu', ja: '観鈴' } },
    { id: 'kano', label: { zh: '佳乃', en: 'Kano', ja: '佳乃' } },
    { id: 'minagi', label: { zh: '美凪', en: 'Minagi', ja: '美凪' } },
  ],
  clearBits: {},
  calendar: false,
  achievements,
  saves: [
    'seen190+183028',
    'seen220+239686',
    'seen230+93886',
    'seen230+317108',
    'seen240+252110',
    'seen241+131190',
    'seen241+205452',
    'seen285+39938',
    'seen501+280262',
    'seen501+318248',
    'seen607+1908',
    'seen163+9072',
    'seen203+72298',
    'seen203+130550',
    'seen203+236596',
  ],
} satisfies GamePolicy
