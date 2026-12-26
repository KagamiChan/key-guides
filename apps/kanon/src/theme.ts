import { kanonTheme as base } from '../../../packages/ui/src/theme.tsx'

export const kanonTheme = {
  ...base,
  light: {
    ...base.light,
    snow: '#f6f8fc',
    ridge: '#d8e5f4',
    drift: '#bdcfe7',
    wall: '#859ebf',
    slate: '#546c90',
    'bg-page': '#f6f8fc',
    'bg-surface': '#f6f8fc',
    'bg-sidebar': '#d8e5f4',
    'ink-primary': '#222c48',
    'focus-ring': '#975514',
  },
  dark: {
    ...base.dark,
    snow: '#96accb',
    ridge: '#354a6c',
    drift: '#526a8d',
    wall: '#293958',
    slate: '#182339',
    'bg-page': '#11172a',
    'bg-surface': '#212d47',
    'bg-canvas': '#151d33',
  },
}
