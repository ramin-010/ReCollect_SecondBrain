// The small parts every screen is made of. Built once here; no UI kit.
// Rules they carry: whatever looks tappable is tappable (44 px to touch), one shape per row,
// Literata only for Kaaga's own words, colour only where it means something.
import { Check as CheckIcon } from 'lucide-react-native';
import { useEffect, useRef, type ComponentRef, type ComponentType, type ReactNode, type Ref } from 'react';
import { Animated, Easing, Pressable, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { fonts, motion, radius, space, type, useStill, useTheme, type Palette, type TypeName } from '../theme';

export type Ink = keyof Palette;
export type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Text. `v` is the variant, `c` the ink. Android's larger fonts are honoured up to 1.4×, where rows still hold. */
export function T({ v = 'body', c = 'ink1', style, ...rest }: TextProps & { v?: TypeName; c?: Ink }) {
  const { c: pal } = useTheme();
  return <Text maxFontSizeMultiplier={1.4} {...rest} style={[type[v], { color: pal[c] }, style]} />;
}

interface PressProps {
  onPress?: () => void;
  /** The moment the finger lands (tabs: nothing to take back, so nothing to wait for). */
  onPressIn?: () => void;
  onLongPress?: () => void;
  /** What a screen reader says. */
  label: string;
  role?: 'button' | 'link' | 'checkbox' | 'switch' | 'tab' | 'radio';
  /** For a checkbox, a switch, a tab. */
  on?: boolean;
  disabled?: boolean;
  /** How a press shows: a tint behind it, or the content fading. */
  feedback?: 'tint' | 'fade' | 'none';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  hitSlop?: number | { top: number; bottom: number };
  testID?: string;
}

/** Anything that acts when touched. */
export function Press({ onPress, onPressIn, onLongPress, label, role = 'button', on, disabled, feedback = 'tint', style, children, hitSlop, testID }: PressProps) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={disabled}
      hitSlop={hitSlop}
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, ...(on === undefined ? {} : role === 'tab' || role === 'radio' ? { selected: on } : { checked: on }) }}
      // The same state in the newer form (the browser view reads only this one).
      aria-selected={on !== undefined && (role === 'tab' || role === 'radio') ? on : undefined}
      aria-checked={on !== undefined && role !== 'tab' && role !== 'radio' ? on : undefined}
      style={({ pressed }) => [style, pressed && feedback === 'tint' ? { backgroundColor: c.tint } : null, pressed && feedback === 'fade' ? { opacity: 0.55 } : null, disabled ? { opacity: 0.45 } : null]}
    >
      {children}
    </Pressable>
  );
}

/** A round 44 px button holding one icon. */
export function IconButton({ icon: Icon, label, onPress, ink = 'ink2', size = 20, on, disabled, testID }: { icon: IconType; label: string; onPress?: () => void; ink?: Ink; size?: number; on?: boolean; disabled?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} label={label} disabled={disabled} testID={testID} on={on} role={on === undefined ? 'button' : 'checkbox'} style={{ width: space.tap, height: space.tap, borderRadius: space.tap / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={size} color={on ? c.accent : c[ink]} strokeWidth={1.75} />
    </Press>
  );
}

/** A button with words. `main`: the one main action of its block. `out`: a quieter choice. `quiet`: words only. */
export function Button({ title, onPress, kind = 'out', wide, big, disabled, busy, danger, testID }: { title: string; /** The one button a whole screen is for. */ big?: boolean; onPress?: () => void; kind?: 'main' | 'out' | 'quiet'; wide?: boolean; disabled?: boolean; busy?: boolean; danger?: boolean; testID?: string }) {
  const { c } = useTheme();
  const ink: Ink = kind === 'main' ? 'mainInk' : danger ? 'danger' : kind === 'quiet' ? 'accent' : 'ink1';
  return (
    <Press
      onPress={onPress}
      label={title}
      disabled={disabled || busy}
      testID={testID}
      feedback={kind === 'main' ? 'fade' : 'tint'}
      style={[
        { height: big ? 52 : space.tap, paddingHorizontal: kind === 'quiet' ? 12 : wide ? 8 : 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
        kind === 'main' ? { backgroundColor: c.main } : null,
        kind === 'out' ? { borderWidth: 1.5, borderColor: c.lineStrong } : null,
        wide ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' },
      ]}
    >
      <T v={big ? 'row' : 'ui'} c={ink} numberOfLines={1} style={big ? { fontFamily: fonts.sansSemi } : null}>
        {busy ? 'One moment…' : title}
      </T>
    </Press>
  );
}

/** The round check: 44 px to touch, 22 to see. The row's one shape. */
export function Check({ done, onPress, label, testID }: { done: boolean; onPress: () => void; label: string; testID?: string }) {
  const { c } = useTheme();
  const still = useStill();
  const scale = useRef(new Animated.Value(done ? 1 : 0)).current;
  useEffect(() => {
    if (still) return scale.setValue(done ? 1 : 0);
    Animated.timing(scale, { toValue: done ? 1 : 0, duration: motion.moment, easing: Easing.bezier(0.2, 0.9, 0.25, 1), useNativeDriver: true }).start();
  }, [done, scale, still]);
  return (
    <Press onPress={onPress} label={label} role="checkbox" on={done} feedback="fade" testID={testID} style={{ width: space.tap, height: space.tap, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: done ? 0 : 1.75, borderColor: c.icon, backgroundColor: done ? c.accentFill : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={{ opacity: scale, transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
          <CheckIcon size={14} color="#FFFFFF" strokeWidth={2.5} />
        </Animated.View>
      </View>
    </Press>
  );
}

/** The one small label line a block gets, with an optional quiet line or action at the right. */
export function Label({ children, right, style }: { children: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28, marginTop: space.l, marginBottom: space.hair }, style]}>
      <T v="section" c="ink3" accessibilityRole="header">
        {children}
      </T>
      {right}
    </View>
  );
}

/** A quiet words-only action ("Try again", "See all"). */
export function LinkText({ title, onPress, testID }: { title: string; onPress?: () => void; testID?: string }) {
  return (
    <Press onPress={onPress} label={title} role="link" feedback="fade" testID={testID} hitSlop={10} style={{ paddingVertical: 4 }}>
      <T v="ui" c="accent">
        {title}
      </T>
    </Press>
  );
}

/** A grey bar that breathes while its content loads. */
export function Skeleton({ height = 18, width = '100%', style }: { height?: number; width?: number | `${number}%`; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const still = useStill();
  const a = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (still) return a.setValue(0.8);
    const loop = Animated.loop(Animated.sequence([Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(a, { toValue: 0.55, duration: 700, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [a, still]);
  return <Animated.View accessibilityLabel="Loading" style={[{ height, width, borderRadius: 10, backgroundColor: c.tint, opacity: a }, style]} />;
}

/** On or off. */
export function Switch({ on, onChange, label, disabled, testID }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; testID?: string }) {
  const { c } = useTheme();
  const still = useStill();
  const x = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (still) return x.setValue(on ? 1 : 0);
    Animated.timing(x, { toValue: on ? 1 : 0, duration: motion.quick, useNativeDriver: true }).start();
  }, [on, x, still]);
  return (
    <Press onPress={() => onChange(!on)} label={label} role="switch" on={on} disabled={disabled} feedback="fade" testID={testID} style={{ height: space.tap, justifyContent: 'center' }}>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: on ? c.accentFill : c.icon, padding: 3 }}>
        <Animated.View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.knob, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }] }} />
      </View>
    </Press>
  );
}

/** A choice of a few, one always on. */
export function Segments<V extends string>({ options, value, onChange, label, prefix = 'seg' }: { options: Array<{ value: V; title: string }>; value: V; onChange: (next: V) => void; label: string; prefix?: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 3, padding: 3, borderRadius: radius.field, backgroundColor: c.track }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press key={o.value} onPress={() => onChange(o.value)} label={o.title} role="radio" on={on} feedback={on ? 'none' : 'fade'} testID={`${prefix}-${o.value}`} hitSlop={{ top: 4, bottom: 4 }} style={{ flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.raised : 'transparent' }}>
            <T v="ui" c={on ? 'ink1' : 'ink2'} style={on ? null : { fontFamily: fonts.sansMedium }}>
              {o.title}
            </T>
          </Press>
        );
      })}
    </View>
  );
}

/** A one-line field on a tinted ground (search, a name, an email). */
export function Field({ icon: Icon, style, inputStyle, right, ref, ...rest }: TextInputProps & { icon?: IconType; inputStyle?: StyleProp<TextStyle>; right?: ReactNode; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const { c } = useTheme();
  return (
    <View style={[{ height: 46, borderRadius: radius.field, backgroundColor: c.tint, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: right ? 2 : 14, gap: 10 }, style]}>
      {Icon ? <Icon size={18} color={c.icon} strokeWidth={1.75} /> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={c.ink3}
        selectionColor={c.accentFill}
        maxFontSizeMultiplier={1.4}
        {...rest}
        style={[type.body, { flex: 1, color: c.ink1, padding: 0, height: 46, lineHeight: undefined }, webNoOutline, inputStyle]}
      />
      {right}
    </View>
  );
}

/** The browser draws its own focus ring inside a field that already shows focus by its caret. */
export const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;

/** A hairline between two parts of a page that are not rows of one list. */
export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ height: 1, backgroundColor: c.line }, style]} />;
}
