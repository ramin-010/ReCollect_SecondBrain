// Over the sign-in form, as on the web app's own sign-in page (recollect/components/auth/AuthPicture): the crow the app is
// named for, on its wire, while one day goes by behind it, with what Kaaga says at each hour. One clock (`day`, 0 to 4)
// sets the sky, the sun on its arc and the moon after it. Still when the phone asks for less motion.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { fonts } from '../theme';
import { Press, T } from './base';
import { KaagaMark } from './KaagaMark';

const HOURS = [
  { time: '7:40 am', says: 'Your passport runs out in March. Renewing it takes six weeks.' },
  { time: '1:15 pm', says: 'Before the call: you offered them 15% off, not 20.' },
  { time: '6:30 pm', says: 'The match starts at 8. You wanted to call Dad first.' },
  { time: '10:05 pm', says: 'The report is sent and the bills are paid. Nothing is left for today.' },
];
const STAY = 4600;
const RUN = 1500;
const HEIGHT = 206;
const WIRE = 92;
const DARK = '#1d1b24';
const LIGHT = '#f2efe8';

/** One blue all day; the hour is how deep it is. The last one is the morning again, so the day runs on without a cut. */
const DAWN: Array<[number, string]> = [[0, '#aabed8'], [0.5, '#dae3ee'], [1, '#f1f4f7']];
const SKIES: Array<Array<[number, string]>> = [
  DAWN,
  [[0, '#85a5cc'], [0.32, '#a8c0dc'], [0.58, '#cad8e6'], [0.78, '#dfe7ee'], [1, '#e8ecef']],
  [[0, '#34476c'], [0.25, '#536c94'], [0.5, '#869cbc'], [0.75, '#b7c5d6'], [1, '#d3dbe4']],
  [[0, '#0c0f1b'], [0.36, '#151a2b'], [0.62, '#1f2539'], [1, '#2b3148']],
  DAWN,
];

const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (f: number) => f * f * (3 - 2 * f);
const along = (h: number, points: Array<[number, number]>) => {
  let i = 0;
  while (i < points.length - 2 && h >= points[i + 1]![0]) i++;
  const [x0, y0] = points[i]!;
  const [x1, y1] = points[i + 1]!;
  return mix(y0, y1, clamp((h - x0) / (x1 - x0)));
};
/** The arc both bodies stand on, sampled along the day (the web page's own numbers), for the native driver. */
const STEPS = Array.from({ length: 41 }, (_, i) => i / 10);
const sunAt = (h: number) => (h < 3.35 ? along(h, [[0, 0.1], [1, 0.45], [2, 0.9], [2.7, 1.16]]) : along(h, [[3.35, -0.16], [4, 0.1]]));
const moonAt = (h: number) => (h < 1.5 ? 0.78 : along(h, [[2.1, -0.1], [3, 0.3], [4, 0.72]]));
const arcX = (s: number, width: number) => ((50 - 37.5 * Math.cos(Math.PI * s)) / 100) * width;
const arcY = (s: number) => ((-38 * Math.sin(Math.PI * s)) / 100) * HEIGHT + WIRE;
const sunShows = (h: number) => (h >= 2 && h < 3.3 ? 1 - smooth(clamp((h - 2.35) / 0.6)) : 1);
const moonShows = (h: number) => (h >= 2 && h < 3 ? smooth(clamp((h - 2.25) / 0.6)) : h >= 3 ? 1 - smooth(clamp((h - 3.15) / 0.55)) : 0);

function Sky({ stops, id }: { stops: Array<[number, string]>; id: string }) {
  return (
    <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 10 10">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {stops.map(([at, color]) => (
            <Stop key={at} offset={at} stopColor={color} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="10" height="10" fill={`url(#${id})`} />
    </Svg>
  );
}

function Body({ night }: { night?: boolean }) {
  const id = night ? 'moon' : 'sun';
  const glow = night ? '#c4cce2' : '#fffaec';
  return (
    <Svg width={260} height={260} viewBox="-130 -130 260 260">
      <Defs>
        <RadialGradient id={`${id}-glow`} cx="0" cy="0" r="130" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={glow} stopOpacity={night ? 0.34 : 0.62} />
          <Stop offset="0.38" stopColor={glow} stopOpacity={night ? 0.11 : 0.17} />
          <Stop offset="1" stopColor={glow} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`${id}-disc`} cx="0" cy="0" r={night ? 16 : 25} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={night ? '#f4f3f1' : '#fffdf6'} />
          <Stop offset={night ? 0.92 : 0.66} stopColor={night ? '#cfd1d9' : '#fffcf0'} />
          <Stop offset="1" stopColor={night ? '#cfd1d9' : '#fffaec'} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle r="130" fill={`url(#${id}-glow)`} />
      <Circle r={night ? 16 : 25} fill={`url(#${id}-disc)`} />
    </Svg>
  );
}

/** A real crow's outline, in one dark tone with one small eye; half shut at night. */
function Crow({ sleepy }: { sleepy: boolean }) {
  return (
    <Svg width={52} height={41} viewBox="18 16 216 170">
      <Path d="M120,150 L123,183 M137,148 L139,183 M115,184 H130 M132,184 H147" fill="none" stroke="#0f0e17" strokeWidth={4} strokeLinecap="round" />
      <Path d="M231,53 C219,43 205,37 191,36 C183,25 170,19 156,21 C141,23 132,33 124,50 C109,79 83,113 53,148 L21,189 L36,199 L80,166 C90,161 99,158 107,157 C119,163 132,162 144,155 C170,140 186,111 188,80 C189,74 191,69 195,66 C209,65 221,61 231,53 Z" fill="#0f0e17" stroke="#0f0e17" strokeWidth={2.4} strokeLinejoin="round" />
      {sleepy ? <Path d="M20,188 L52,147 C82,112 108,78 123,49 C131,32 140,22 156,20 C170,18 183,24 191,35" fill="none" stroke="#ced4e4" strokeOpacity={0.6} strokeWidth={1.6} strokeLinecap="round" /> : null}
      <G transform="rotate(-8 175 42)">
        <Rect x={172.2} y={sleepy ? 41 : 37} width={5.6} height={sleepy ? 4 : 10} rx={sleepy ? 2 : 2.8} fill="#f1ede4" />
      </G>
    </Svg>
  );
}

export function DayPicture() {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  const [width, setWidth] = useState(0);
  const day = useRef(new Animated.Value(0)).current;
  const words = useRef(new Animated.Value(1)).current;
  const from = useRef(0);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => alive && setStill(on));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (held || still) return;
    const next = setTimeout(() => setAt((n) => (n + 1) % HOURS.length), STAY);
    return () => clearTimeout(next);
  }, [at, held, still]);
  // The day runs forward to the hour, never back; its words come when the sky is nearly there.
  useEffect(() => {
    if (still) {
      day.setValue(at);
      from.current = at;
      return;
    }
    if (from.current === at) return;
    const native = Platform.OS !== 'web';
    const run = (to: number, then?: () => void) => Animated.timing(day, { toValue: to, duration: RUN * (1 + (to - from.current - 1) * 0.35), easing: Easing.inOut(Easing.sin), useNativeDriver: native }).start(({ finished }) => finished && then?.());
    if (at > from.current) run(at);
    else
      run(4, () => {
        day.setValue(0);
        from.current = 0;
        if (at) run(at);
        from.current = at;
      });
    if (at > from.current) from.current = at;
    words.setValue(0);
    Animated.timing(words, { toValue: 1, delay: 600, duration: 350, useNativeDriver: native }).start();
  }, [at, day, still, words]);

  const night = at === 3;
  const ink = night ? LIGHT : DARK;
  const over = (fn: (h: number) => number) => day.interpolate({ inputRange: STEPS, outputRange: STEPS.map(fn) });
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT, borderRadius: 20, overflow: 'hidden', backgroundColor: '#dae3ee' }} testID="day-picture">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        {SKIES.map((stops, i) => (
          <Animated.View key={i} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: i ? day.interpolate({ inputRange: [i - 1, i], outputRange: [0, 1], extrapolate: 'clamp' }) : 1 }}>
            <Sky stops={stops} id={`sky${i}`} />
          </Animated.View>
        ))}
        {width
          ? [false, true].map((moon) => (
              <View key={String(moon)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                <Animated.View style={{ position: 'absolute', left: -130, top: -130, opacity: over(moon ? moonShows : sunShows), transform: [{ translateX: over((h) => arcX((moon ? moonAt : sunAt)(h), width)) }, { translateY: over((h) => arcY((moon ? moonAt : sunAt)(h))) }] }}>
                  <Body night={moon} />
                </Animated.View>
              </View>
            ))
          : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: WIRE, height: 1.5, backgroundColor: night ? 'rgba(226,229,238,0.42)' : 'rgba(20,16,34,0.55)' }} />
        <View style={{ position: 'absolute', right: '27%', top: WIRE - 40 }}>
          <Crow sleepy={night} />
        </View>
      </View>

      <Animated.View style={{ position: 'absolute', left: 18, right: 18, top: WIRE + 14, opacity: words }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <KaagaMark size={15} color={ink} />
          <T v="ui" style={{ color: ink }}>
            Kaaga
          </T>
          <T v="meta" style={{ color: ink }}>
            {HOURS[at]!.time}
          </T>
        </View>
        <T v="head" style={{ color: ink, fontFamily: fonts.sansBold, marginTop: 5, letterSpacing: -0.2, maxWidth: 290 }}>
          {HOURS[at]!.says}
        </T>
      </Animated.View>
      <View style={{ position: 'absolute', right: 14, top: WIRE + 6, flexDirection: 'row' }}>
        {HOURS.map((h, i) => (
          <Press
            key={h.time}
            label={`${h.time}. ${h.says}`}
            on={i === at}
            role="radio"
            feedback="fade"
            hitSlop={6}
            onPress={() => {
              setAt(i);
              setHeld(true);
            }}
            style={{ width: 22, height: 34, justifyContent: 'center', paddingHorizontal: 2 }}
          >
            <View style={{ height: 3, borderRadius: 2, backgroundColor: ink, opacity: i === at ? 1 : 0.24 }} />
          </Press>
        ))}
      </View>
    </View>
  );
}
