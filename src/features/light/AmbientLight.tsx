import { memo } from 'react';
import type { PageColors } from '@/services/document/types';
import type { LightScene } from '@/stores/settings';
import { layers } from './lighting';

interface Props {
  scene: LightScene;
  colors: PageColors;
}

/**
 * The light itself: one still layer, or two on dark pages. It ignores the pointer, and
 * needs an `isolate` parent to blend with. Panels sit above it and stay unlit.
 */
export const AmbientLight = memo(function AmbientLight({ scene, colors }: Props) {
  const { multiply, screen } = layers(scene, colors);
  const layer = 'pointer-events-none absolute inset-0 z-20';
  return (
    <>
      <span
        data-light="multiply"
        className={`${layer} mix-blend-multiply`}
        style={{ background: multiply }}
      />
      {screen && (
        <span
          data-light="screen"
          className={`${layer} mix-blend-screen`}
          style={{ background: screen }}
        />
      )}
    </>
  );
});
