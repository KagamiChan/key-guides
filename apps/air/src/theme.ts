import { airTheme } from '../../../packages/ui/src/theme.tsx'

export const coastTheme = {
  ...airTheme,
  light: {
    ...airTheme.light,
    'bg-page': '#f6fcfd', 'ink-primary': '#103448',
    sky: '#278fc4', haze: '#e1f5fb', sea: '#27999f', deep: '#71cad0',
    ridge: '#6eacb7', wall: '#29657b', edge: '#ffffff', window: '#ffefcf',
    feather: '#ffffff', heat: '#ffdfb3', hills: '#668b7e', dawn: '#ffdfcc', trace: '#007873',
  },
  dark: {
    ...airTheme.dark,
    sky: '#102941', haze: '#365873', sea: '#0b3547', deep: '#061f33',
    ridge: '#1a4155', wall: '#071e2f', edge: '#92c5d6', window: '#f3c68d',
    feather: '#c5dde5', heat: '#664654', hills: '#253847', dawn: '#98677a', trace: '#65e3d3',
  },
}
