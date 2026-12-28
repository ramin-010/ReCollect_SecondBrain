// One quiet line above the bottom edge that says what just happened, with at most one action
// (Undo, Try again). It leaves by itself.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, useTheme } from '../theme';
import { Press, T } from './base';

export interface ToastItem {
  id: number;
  text: string;
  action?: { title: string; run: () => void };
  /** A failure stays a little longer. */
  bad?: boolean;
}

let current: ToastItem | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const toast = {
  say(text: string, action?: ToastItem['action']): void {
    current = { id: ++seq, text, action };
    emit();
  },
  fail(text: string, action?: ToastItem['action']): void {
    current = { id: ++seq, text, action, bad: true };
    emit();
  },
  clear(): void {
    current = null;
    emit();
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Mounted once at the root; `lift` is how far above the bottom edge it sits (the tab bar, a composer). */
export function ToastHost({ lift = 76 }: { lift?: number }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const item = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const [shown, setShown] = useState<ToastItem | null>(null);
  const a = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!item) {
      Animated.timing(a, { toValue: 0, duration: 120, useNativeDriver: true }).start(() => setShown(null));
      return;
    }
    setShown(item);
    Animated.timing(a, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const t = setTimeout(() => toast.clear(), item.action ? 6000 : item.bad ? 4500 : 3000);
    return () => clearTimeout(t);
  }, [item, a]);

  if (!shown) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: space.m, right: space.m, bottom: insets.bottom + lift, alignItems: 'center' }}>
      <Animated.View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        testID="toast"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          maxWidth: 420,
          minHeight: 46,
          paddingLeft: 16,
          paddingRight: shown.action ? 6 : 16,
          borderRadius: radius.field,
          backgroundColor: c.main,
          opacity: a,
          transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        }}
      >
        <T v="meta" c="mainInk" style={{ flexShrink: 1, paddingVertical: 12, fontSize: 14 }}>
          {shown.text}
        </T>
        {shown.action ? (
          <Press
            label={shown.action.title}
            feedback="fade"
            testID="toast-action"
            onPress={() => {
              shown.action?.run();
              toast.clear();
            }}
            style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}
          >
            <T v="ui" c="mainInk" style={{ textDecorationLine: 'underline' }}>
              {shown.action.title}
            </T>
          </Press>
        ) : null}
      </Animated.View>
    </View>
  );
}
