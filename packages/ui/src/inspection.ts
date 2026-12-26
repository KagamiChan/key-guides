import { createContext } from 'react'

export const InspectedNode = createContext<string | undefined>(undefined)
export const SetInspectedNode = createContext<((id?: string) => void) | undefined>(undefined)
