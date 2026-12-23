import type { RpmScene } from './RpmScene'

/** The two live GVT scenes, used by the offline figure lab for range exports. */
export const sceneRegistry: { single: RpmScene | null; dual: RpmScene | null } = {
  single: null,
  dual: null,
}
