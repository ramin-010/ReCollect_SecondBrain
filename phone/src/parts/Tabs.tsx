// The tab bar: where he is, lit at once. It steps aside while he types, so the field sits right
// on the keyboard.
import { BookOpen, Sun, User } from 'lucide-react-native';
import { View } from 'react-native';
import { fonts, useTheme } from '../theme';
import { Press, T } from './base';
import { useKeyboard } from './Composer';
import { KaagaMark } from './KaagaMark';
import { useBottomRoom } from './Screen';

interface TabBarProps {
  state: { index: number; routes: Array<{ key: string; name: string }> };
  /** The tab navigator's own way to a tab. */
  navigateToTab: (routeKey: string) => void;
  /** Route names left out of the bar. */
  hidden: string[];
}

const TITLES: Record<string, string> = { index: 'Today', kaaga: 'Kaaga', library: 'Library', you: 'You' };

export function TabBar({ state, navigateToTab, hidden }: TabBarProps) {
  const { c } = useTheme();
  const bottom = useBottomRoom();
  const keyboard = useKeyboard();
  if (keyboard.shown) return null;
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.ground, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: bottom, paddingHorizontal: 6 }}>
      {state.routes.map((route, i) => {
        if (hidden.includes(route.name) || !TITLES[route.name]) return null;
        const on = state.index === i;
        const ink = on ? c.ink1 : c.ink3;
        return (
          <Press
            key={route.key}
            label={TITLES[route.name]!}
            role="tab"
            on={on}
            feedback="none"
            testID={`tab-${route.name}`}
            onPressIn={() => {
              if (!on) navigateToTab(route.key);
            }}
            // A screen reader's or a keyboard's press has no finger.
            onPress={() => {
              if (!on) navigateToTab(route.key);
            }}
            style={{ flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', gap: 3 }}
          >
            <View style={{ width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.tint2 : 'transparent' }}>
              {route.name === 'index' ? <Sun size={22} color={ink} strokeWidth={1.75} /> : null}
              {route.name === 'kaaga' ? <KaagaMark size={22} ink={on ? 'ink1' : 'ink3'} /> : null}
              {route.name === 'library' ? <BookOpen size={22} color={ink} strokeWidth={1.75} /> : null}
              {route.name === 'you' ? <User size={22} color={ink} strokeWidth={1.75} /> : null}
            </View>
            <T v="small" c={on ? 'ink1' : 'ink3'} style={on ? { fontFamily: fonts.sansSemi } : null}>
              {TITLES[route.name]}
            </T>
          </Press>
        );
      })}
    </View>
  );
}
