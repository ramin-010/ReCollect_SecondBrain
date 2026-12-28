// One of the phone's own screens: Kaaga's picture for the lock screen or the home screen.
// Its one job: see the picture as it will be, choose, and set it. The picture is the server's real
// one of today, large; the styles are small real pictures too, never names alone; the button that
// sets it is always in view.
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, ScrollView, View, useWindowDimensions } from 'react-native';
import { api } from '@/api';
import { KaagaDevice, useDevice, type PhoneScreen, type PictureLayout } from '@/device';
import { PICTURE_RATIO, Picture, appliedDesign, pictureUrl, type Design } from '@/device/Picture';
import { Button, LinkText, Press, Segments, Skeleton, T } from '@/parts/base';
import { BackBar, Screen } from '@/parts/Screen';
import { fonts, radius, space, useTheme } from '@/theme';

const THUMB = 56;

export default function Wallpaper() {
  const { c } = useTheme();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const d = useDevice();
  const params = useLocalSearchParams<{ screen?: string }>();
  const screen: PhoneScreen = params.screen === 'home' ? 'home' : 'lock';
  const place = screen === 'lock' ? 'lock screen' : 'home screen';
  const styles = useQuery({ queryKey: ['picture-styles'], queryFn: api.pictureStyles, staleTime: 60 * 60_000 });
  const [draft, setDraft] = useState<Design | null>(null);
  const [sent, setSent] = useState(false);

  if (!d?.connected) {
    return (
      <Screen bottomInset>
        <BackBar title={screen === 'lock' ? 'Lock screen' : 'Home screen'} />
        <View style={{ padding: space.gutter, gap: space.m, alignItems: 'flex-start' }}>
          <T v="body" c="ink2">
            Connect this phone first, in Settings.
          </T>
          <Button title="Open Settings" onPress={() => router.replace('/settings')} />
        </View>
      </Screen>
    );
  }

  const now = appliedDesign(d, screen);
  const x = draft ?? now;
  const style = styles.data?.find((s) => s.id === x.style) ?? styles.data?.[0];
  const colorOf = (id: string | null) => style?.colors.find((k) => k.id === id)?.id ?? style?.colors[0]?.id ?? null;
  const want: Design = { layout: x.layout, style: style?.id ?? x.style, color: colorOf(x.color) };
  const ours = d[screen];
  const same = ours && want.layout === now.layout && want.style === now.style && want.color === colorOf(now.color);
  const applying = sent && d.busy;
  const choose = (next: Partial<Design>) => {
    setSent(false);
    setDraft({ ...want, ...next });
  };
  // The picture takes what the controls leave, so nothing here ever needs a scroll on a usual phone.
  const big = Math.max(220, Math.min(560, height - 484));

  return (
    <Screen bottomInset>
      <BackBar title={screen === 'lock' ? 'Lock screen' : 'Home screen'} right={same && !applying ? <View style={{ marginRight: 6 }}><LinkText title="Take it off" onPress={() => KaagaDevice.setSwitch(screen, false)} testID="screens-off" /></View> : undefined} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: space.s }}>
        <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.s }}>
          <Picture url={pictureUrl(d, screen, want, 540)} height={big} label={`Your ${place} with this picture`} testID="screens-preview" />
        </View>

        {styles.isPending ? (
          <View style={{ paddingHorizontal: space.m }}>
            <Skeleton height={Math.round(THUMB / PICTURE_RATIO)} style={{ marginTop: space.m }} />
          </View>
        ) : !style ? (
          <View style={{ paddingHorizontal: space.gutter, marginTop: space.m, alignItems: 'flex-start' }}>
            <T v="meta" c="ink2">
              The styles could not load.
            </T>
            <LinkText title="Try again" onPress={() => void styles.refetch()} />
          </View>
        ) : (
          <>
            <View style={{ minHeight: 44, flexDirection: 'row', justifyContent: 'center' }} accessibilityRole="radiogroup" accessibilityLabel="Its colour">
              {style.colors.length > 1
                ? style.colors.map((k) => (
                    <Press key={k.id} label={k.name} role="radio" on={want.color === k.id} feedback="fade" onPress={() => choose({ color: k.id })} testID={`color-${k.id}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: want.color === k.id ? c.ink1 : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: k.swatch }} />
                      </View>
                    </Press>
                  ))
                : null}
            </View>
            {/* The home picture carries almost no words, so a small one shows the style and not a blur of text. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.m, gap: 10, paddingVertical: 4 }} accessibilityRole="radiogroup" accessibilityLabel="Its style">
              {styles.data!.map((s) => {
                const on = s.id === style.id;
                return (
                  <Press key={s.id} label={s.name} role="radio" on={on} feedback="fade" onPress={() => choose({ style: s.id, color: s.colors[0]?.id ?? null })} testID={`style-${s.id}`} style={{ alignItems: 'center', gap: 5 }}>
                    <View style={{ padding: 2, borderRadius: 15, borderWidth: 2, borderColor: on ? c.ink1 : 'transparent' }}>
                      <Image source={{ uri: pictureUrl(d, 'home', { layout: 'classic', style: s.id, color: s.colors[0]?.id ?? null }, 320) }} style={{ width: THUMB, height: Math.round(THUMB / PICTURE_RATIO), borderRadius: 11, backgroundColor: c.tint2 }} resizeMode="cover" />
                    </View>
                    <T v="small" c={on ? 'ink1' : 'ink3'} style={on ? { fontFamily: fonts.sansSemi } : null}>
                      {s.name}
                    </T>
                  </Press>
                );
              })}
            </ScrollView>
            <View style={{ paddingHorizontal: space.m, marginTop: space.s }}>
              <Segments<PictureLayout>
                label="Its layout"
                prefix="layout"
                value={want.layout}
                onChange={(layout) => choose({ layout })}
                options={[
                  { value: 'classic', title: 'Classic' },
                  { value: 'glass', title: 'Glass' },
                  { value: 'stack', title: 'Stack' },
                ]}
              />
            </View>
          </>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: space.m, paddingTop: space.xs, minHeight: 86, justifyContent: 'flex-end' }}>
        <T v="meta" c={d.failure && sent && !applying ? 'attention' : 'ink3'} style={{ textAlign: 'center', marginBottom: 8, minHeight: 18 }} testID="screens-says">
          {applying ? 'Drawing it…' : d.failure && sent ? d.failure : same ? `On your ${place} now` : ours ? ' ' : 'Your own picture can’t be brought back from here'}
        </T>
        <Button
          kind="main"
          big
          wide
          title={applying ? 'One moment…' : same ? 'Done' : `Set as ${place}`}
          disabled={applying || !style}
          onPress={() => {
            if (same) return router.back();
            setSent(true);
            KaagaDevice.setScreenDesign(screen, want.layout, want.style, want.color);
          }}
          testID={same ? 'screens-done' : 'screens-apply'}
        />
      </View>
    </Screen>
  );
}
