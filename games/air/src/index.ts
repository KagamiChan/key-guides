import type { GamePolicy } from '@key-guides/compiler'
import achievements from './achievements.json' with { type: 'json' }

export const air = {
  game: 'AIR',
  evidenceHash: '773501ebb3e2cbbb297438c97ae1b70d1c1d1739feeb7b3171843c79ce8c05bd',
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
    { id: 'misuzu', label: { zh: '观铃', en: 'Misuzu', ja: '観鈴' }, markers: [2, 3, 4] },
    { id: 'kano', label: { zh: '佳乃', en: 'Kano', ja: '佳乃' }, markers: [5, 6, 7] },
    { id: 'minagi', label: { zh: '美凪', en: 'Minagi', ja: '美凪' }, markers: [8, 9] },
  ],
  clearBits: {},
  calendar: [],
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
