import { useSettings } from '@/stores/settings';

/** A table without a lamp looks flat, so the light comes on with it, and goes off again. */
export function toggleDesk() {
  const { desk, light, change } = useSettings.getState();
  if (desk.on) {
    if (desk.lit) change('light', { on: false });
    change('desk', { on: false, lit: false });
  } else {
    change('desk', { on: true, lit: !light.on });
    if (!light.on) change('light', { on: true });
  }
}
