// The picture Kaaga draws for a phone screen, shown in the app: the server's own, never a sketch of it.
import { useState } from 'react';
import { Image, View } from 'react-native';
import { API_BASE } from '../api';
import { T } from '../parts/base';
import { useTheme } from '../theme';
import type { DeviceState, PhoneScreen, PictureLayout } from './index';

/** A phone's width to its height (his is 1080 by 2340). */
export const PICTURE_RATIO = 1080 / 2340;

export interface Design {
  layout: PictureLayout;
  style: string;
  color: string | null;
}

export const appliedDesign = (d: DeviceState, screen: PhoneScreen): Design => (screen === 'lock' ? { layout: d.lockLayout, style: d.lockStyle, color: d.lockColor } : { layout: d.homeLayout, style: d.homeStyle, color: d.homeColor });

export function pictureUrl(d: DeviceState, screen: PhoneScreen, x: Design, width: number): string {
  const q = [`screen=${screen}`, `w=${width}`, `h=${Math.round(width / PICTURE_RATIO)}`, `theme=${d.pictureTheme}`, `style=${x.style}`, x.color ? `color=${x.color}` : '', d.hideTitles ? 'titles=0' : '', x.layout !== 'classic' ? `layout=${x.layout}` : '', 'format=webp', `v=${d.okAt}`].filter(Boolean).join('&');
  return `${API_BASE}/api/ambient/wallpaper.png?${q}`;
}

/** The size Look shows a phone screen's picture at. */
export const LOOK_WIDTH = 540;

/** The two pictures Look opens with, fetched while the person is still on the page before it: Look waited a quarter of a second for them. */
export function readyPictures(d: DeviceState | null): void {
  if (!d?.connected) return;
  for (const screen of ['lock', 'home'] as const) void Image.prefetch(pictureUrl(d, screen, appliedDesign(d, screen), LOOK_WIDTH)).catch(() => undefined);
}

export function Picture({ url, height, label, dim, testID }: { url: string; height: number; label: string; dim?: boolean; testID?: string }) {
  const { c } = useTheme();
  // The last picture stays, dimmed, while the next one loads.
  const [shown, setShown] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const width = Math.round(height * PICTURE_RATIO);
  const size = { width, height };
  const loading = shown !== url && failed !== url;
  return (
    <View style={{ ...size, borderRadius: Math.round(width * 0.12), overflow: 'hidden', backgroundColor: c.tint2 }} testID={testID}>
      {shown && shown !== url ? <Image source={{ uri: shown }} style={[size, { position: 'absolute', opacity: 0.5 }]} /> : null}
      <Image key={url} source={{ uri: url }} accessibilityLabel={label} fadeDuration={160} onLoad={() => setShown(url)} onError={() => setFailed(url)} style={[size, { opacity: loading ? 0 : dim ? 0.45 : 1 }]} />
      {failed === url ? (
        <View style={{ position: 'absolute', ...size, padding: 12, justifyContent: 'center' }}>
          <T v="meta" c="ink2" style={{ textAlign: 'center' }}>
            The picture could not load
          </T>
        </View>
      ) : null}
    </View>
  );
}
