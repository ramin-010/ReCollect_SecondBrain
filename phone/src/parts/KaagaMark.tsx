// The Kaaga mark: one circle in four slices, the third pulled out to the right (a memory being
// drawn out). Drawn in the ink it is given. While Kaaga works, the pulled slice breathes.
import { useEffect, useId, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Rect } from 'react-native-svg';
import { useStill, useTheme } from '../theme';
import type { Ink } from './base';

const R = 176;
const CX = 256;
const CY = 256;
const PULL = 40;
/** Small marks need wider gaps to keep the slices apart. */
const gapFor = (size: number) => (size <= 18 ? 26 : size <= 28 ? 22 : 14);

export function KaagaMark({ size = 20, ink = 'ink1', color, working = false }: { size?: number; ink?: Ink; /** A colour of its own (over a picture). */ color?: string; working?: boolean }) {
  const { c } = useTheme();
  // Each mark names its own clip shapes: two marks on one page must not share them.
  const uid = `kg${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const gap = gapFor(size);
  const h = (2 * R - gap * 3) / 4;
  const still = useStill();
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!working || still) {
      a.setValue(working ? 0.6 : 1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([Animated.timing(a, { toValue: 0.45, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(a, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true })]),
    );
    loop.start();
    return () => loop.stop();
  }, [working, a, still]);
  return (
    <Animated.View style={{ width: size, height: size, opacity: a }} accessibilityElementsHidden importantForAccessibility="no">
      <Svg width={size} height={size} viewBox="58.9 38.9 434.2 434.2">
        <Defs>
          {[0, 1, 2, 3].map((i) => (
            <ClipPath key={i} id={`${uid}-${i}`}>
              <Rect x={-200} y={CY - R + i * (h + gap)} width={900} height={h} />
            </ClipPath>
          ))}
        </Defs>
        {[0, 1, 2, 3].map((i) => (
          <G key={i} clipPath={`url(#${uid}-${i})`}>
            <Circle cx={i === 2 ? CX + PULL : CX} cy={CY} r={R} fill={color ?? c[ink]} />
          </G>
        ))}
      </Svg>
    </Animated.View>
  );
}
