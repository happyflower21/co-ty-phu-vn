interface RenderStats {
  /** Of the last picture that was drawn. */
  calls: number
  triangles: number
  /** On the graphics card right now. */
  geometries: number
  textures: number
  /** How many pictures have been drawn since the board was set up. */
  frames: number
}

/** How busy the board keeps the graphics card. The dashboard asks here, so that it does not bring three.js along. Null without a board. */
export const renderStats: { read: (() => RenderStats) | null } = { read: null }
