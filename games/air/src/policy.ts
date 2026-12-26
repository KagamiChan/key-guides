import type { GamePolicy } from '@key-guides/compiler'

const dream = ['d18', 'd19', 'd20', 'd21', 'd22', 'd23', 'late', 'misuzu', 'kano', 'minagi', 'end']
export const air = {
  game: 'AIR',
  app: 2983250,
  build: 25389580,
  sha256: '10823e7b10ebb07829f167ac331a19538ef2cd505d14701becdb61705251fc5f',
  achievementSchema: {
    sha256: '3d74a2fca929fde5aa81cf9f8765c5de20380dccef94c53b01288c47f05b3c9c',
    count: 15,
  },
  roots: ['seen170/0', 'seen700/0', 'seen163/0', 'seen163/1', 'seen800/0'],
  clearBits: {},
  excludedSkipSites: ['seen233+31358'],
  routes: ['misuzu', 'kano', 'minagi'],
  sections: [...dream, 'summer', 'air', 'extra'],
  chapters: [
    { id: 'DREAM', sections: dream, aliases: ['dream'] },
    { id: 'SUMMER', sections: ['summer'], aliases: ['summer'] },
    { id: 'AIR', sections: ['air'], aliases: ['bird', '鸟篇', '鳥編'] },
    { id: 'First Sky', sections: ['extra'], aliases: ['Hatsuzora', '初空'] },
  ],
} satisfies GamePolicy

export function airRoots(listened: 0 | 1 | 'unknown') {
  return listened === 'unknown' ? ['seen163/0', 'seen163/1'] : [`seen163/${listened}`]
}
