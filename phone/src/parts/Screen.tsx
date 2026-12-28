// A screen's frame: the ground colour, the safe area, and for a page inside a page a bar with a
// visible back arrow (his rule: a breadcrumb alone is not seen).
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { agoWords } from '../logic/words';
import { space, useTheme } from '../theme';
import { IconButton, LinkText, T } from './base';
import { useKeyboard } from './Composer';

/**
 * The room under the last thing on a screen. Some phones (his realme) draw their gesture bar over the app and say
 * that it takes no room: there the app keeps some of its own, so no label sits on that bar.
 */
export function useBottomRoom(): number {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'android' ? Math.max(bottom, 16) : bottom;
}

export function Screen({ children, bottomInset = false }: { children: ReactNode; bottomInset?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const bottom = useBottomRoom();
  // Android: most phones shrink the window for the keyboard themselves. Where the window does not
  // shrink (a build drawn edge to edge), the screen makes the room itself. Which one this phone
  // does is seen, not assumed: the frame's own height either changed or it did not.
  const full = useRef(0);
  const [height, setHeight] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setHeight(h);
    if (!keyboard.shown) full.current = h;
  };
  const shrunk = keyboard.shown && full.current - height > 80;
  const room = Platform.OS === 'android' && keyboard.shown && !shrunk ? keyboard.height : 0;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} onLayout={onLayout} style={{ flex: 1, backgroundColor: c.ground }}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: room || (bottomInset && !keyboard.shown ? bottom : 0) }}>{children}</View>
    </KeyboardAvoidingView>
  );
}

/** The bar of a tab's own screen: its name at the left, at most two actions at the right. */
export function TabBarTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: space.gutter, paddingRight: 8 }}>
      <View style={{ flex: 1 }}>
        <T v="title" accessibilityRole="header" numberOfLines={1}>
          {title}
        </T>
        {sub ? (
          <T v="meta" c="ink3" numberOfLines={1} testID="bar-sub">
            {sub}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** The bar of a page inside a page: back, its name, at most two actions. */
export function BackBar({ title, label, right, onBack }: { title: string; /** Said by a screen reader when the bar shows no name (the page itself does). */ label?: string; right?: ReactNode; onBack?: () => void }) {
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 8 }}>
      <IconButton icon={ArrowLeft} label="Back" ink="ink1" size={22} testID="back" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <T v="head" accessibilityRole="header" accessibilityLabel={label ?? title} numberOfLines={1} style={{ flex: 1, marginLeft: 4 }}>
        {title}
      </T>
      {right}
    </View>
  );
}

/**
 * The quiet line over kept data that could not be refreshed: how old it is, and Try again.
 * Shown only when there is data and the last read failed.
 */
export function Stale({ at, onRetry, busy }: { at: number; onRetry: () => void; busy?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID="stale" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s, marginTop: space.s, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.tint }}>
      <T v="meta" c="ink2" style={{ flex: 1 }}>
        No connection. Showing {at ? `what was here ${agoWords(at)}` : 'what was kept'}.
      </T>
      <LinkText title={busy ? 'Trying…' : 'Try again'} onPress={onRetry} testID="stale-retry" />
    </View>
  );
}

/** A screen that could not load and has nothing kept: words and one way on. */
export function Failed({ what, onRetry, busy }: { what: string; onRetry: () => void; busy?: boolean }) {
  return (
    <View testID="failed" style={{ paddingVertical: space.l, gap: space.xs, alignItems: 'flex-start' }}>
      <T v="body" c="ink2">
        {what} could not load. Check the connection.
      </T>
      <LinkText title={busy ? 'Trying…' : 'Try again'} onPress={onRetry} testID="failed-retry" />
    </View>
  );
}
