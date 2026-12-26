import { QUALITIES, type Quality } from '../scene/quality'
import { useRemembered } from './useRemembered'

export interface Graphics {
  quality: Quality
  setQuality: (quality: Quality) => void
}

/** How fine the three-dimensional pictures are on this device. */
export function useQuality(): Graphics {
  const [quality, setQuality] = useRemembered('quality', ['BALANCED', ...QUALITIES])
  return { quality, setQuality }
}
