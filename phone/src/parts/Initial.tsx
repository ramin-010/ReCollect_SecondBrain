// Who is signed in, as their first letter on a tinted disc.
import { View } from 'react-native';
import { fonts, useTheme } from '../theme';
import { T } from './base';

export function Initial({ name, size = 40 }: { name: string; size?: number }) {
  const { c } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.tint2, alignItems: 'center', justifyContent: 'center' }}>
      <T v="head" c="ink1" maxFontSizeMultiplier={1} style={{ fontFamily: fonts.sansSemi, fontSize: Math.round(size * 0.42), lineHeight: Math.round(size * 0.54) }}>
        {(name.trim()[0] ?? 'K').toUpperCase()}
      </T>
    </View>
  );
}
