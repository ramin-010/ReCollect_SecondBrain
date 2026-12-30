// Whether the person has asked their phone for less motion (Android: "Remove animations"). Things
// then appear and change where they are: nothing slides, breathes or plays by itself.
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

let still = false;
const listeners = new Set<() => void>();
const set = (on: boolean) => {
  if (on === still) return;
  still = on;
  listeners.forEach((l) => l());
};
AccessibilityInfo.isReduceMotionEnabled().then(set, () => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', set);

export function useStill(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => still,
    () => still,
  );
}
