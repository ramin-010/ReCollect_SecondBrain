// Look: how the app looks, and the pictures on the phone's own screens. The page itself is the
// preview: it changes the moment a choice is touched.
import { ScrollView, View } from 'react-native';
import { ScreensRows } from '@/device/ScreensRows';
import { Press, Segments, T } from '@/parts/base';
import { BlockRow, Group } from '@/parts/Group';
import { BackBar, Screen } from '@/parts/Screen';
import { LOOKS, fonts, space, useTheme, type LookName, type ModePref, type Palette } from '@/theme';

const CHOICES: Array<{ look: LookName; title: string }> = [
  { look: 'paper', title: 'Paper' },
  { look: 'slate', title: 'Slate' },
];

/** Home, small, in a look's own colours: the date, Kaaga's note, three rows, the field. */
function Mini({ p }: { p: Palette }) {
  const bar = (width: number, height: number, backgroundColor: string) => <View style={{ width, height, borderRadius: height / 2, backgroundColor }} />;
  return (
    <View style={{ height: 132, borderRadius: 13, backgroundColor: p.ground, padding: 12, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bar(54, 6, p.ink1)}
      <View style={{ marginTop: 9, padding: 8, borderRadius: 8, backgroundColor: p.tint, gap: 5 }}>
        {bar(76, 4, p.ink1)}
        {bar(48, 4, p.ink1)}
      </View>
      {[62, 44, 56].map((w, i) => (
        <View key={w} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: i ? 7 : 11 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: i ? 1.25 : 0, borderColor: p.icon, backgroundColor: i ? 'transparent' : p.accentFill }} />
          {bar(w, 4, i ? p.ink2 : p.icon)}
        </View>
      ))}
    </View>
  );
}

export default function Look() {
  const { c, pref, mode, setPref } = useTheme();
  return (
    <Screen bottomInset>
      <BackBar title="Look and wallpapers" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.m, paddingBottom: space.xl }}>
        <Group title="The app" style={{ marginTop: space.s }}>
          <View style={{ flexDirection: 'row', gap: 12, padding: space.m, paddingBottom: 12 }} accessibilityRole="radiogroup" accessibilityLabel="The app’s look">
            {CHOICES.map(({ look, title }) => {
              const on = pref.look === look;
              return (
                <Press key={look} label={title} role="radio" on={on} feedback="fade" onPress={() => setPref({ look })} testID={`look-${look}`} style={{ flex: 1 }}>
                  <View style={{ padding: 3, borderRadius: 18, borderWidth: 2, borderColor: on ? c.ink1 : c.line }}>
                    <Mini p={LOOKS[look][mode]} />
                  </View>
                  <T v="ui" c={on ? 'ink1' : 'ink3'} style={[{ textAlign: 'center', marginTop: 8 }, on ? null : { fontFamily: fonts.sansMedium }]}>
                    {title}
                  </T>
                </Press>
              );
            })}
          </View>
          <BlockRow>
            <View style={{ marginTop: 2 }}>
              <Segments<ModePref>
                label="Light or dark"
                value={pref.mode}
                onChange={(next) => setPref({ mode: next })}
                options={[
                  { value: 'light', title: 'Light' },
                  { value: 'dark', title: 'Dark' },
                  { value: 'system', title: 'Automatic' },
                ]}
              />
            </View>
          </BlockRow>
        </Group>

        <ScreensRows />
      </ScrollView>
    </Screen>
  );
}
