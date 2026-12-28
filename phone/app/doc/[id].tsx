// A note, opened inside the app. The editor is the web app's own (it is not rebuilt in 1.0), shown
// in a web view that shares the app's sign-in. When the note has a review due today, the bar at
// the bottom finishes it: read, then Done.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RotateCw } from 'lucide-react-native';
import { createElement, useRef, useState, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { WEB_BASE } from '@/api';
import { useDay, useDayActions } from '@/data/day';
import { Button, IconButton, Skeleton, T } from '@/parts/base';
import { BackBar, Screen, useBottomRoom } from '@/parts/Screen';
import { space, useTheme } from '@/theme';

// Only the note is shown: the web app's own bars, its menu and its page controls are taken off here (a phone reads and
// writes a note; its subject, sharing and history are the web app's). The page takes the app's ground, so there is no seam.
const hsl = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return `0 0% ${(l * 100).toFixed(1)}%`;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return `${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
};
const onlyTheNote = (ground: string, mode: string): string => {
  const css = `:root,.dark,body{--background:${hsl(ground)}!important;background:${ground}!important}
.phone-tabs,nextjs-portal,button[aria-label="Open the menu"],.kaaga-app-hidden,.doc-page-actions,.doc-props{display:none!important}
.phone-tabs-pad{padding-bottom:0!important}.doc-head{padding-top:4px!important}`;
  return `(function(){try{localStorage.setItem('theme','${mode}')}catch(e){}
var put=function(){if(!document.head||document.getElementById('kaaga-app'))return;var s=document.createElement('style');s.id='kaaga-app';s.textContent=${JSON.stringify(css)};document.head.appendChild(s)};
var bar=function(){var n=document.querySelector('nav[aria-label="Breadcrumb"]');n=n&&n.closest('nav.sticky');if(n)n.classList.add('kaaga-app-hidden')};
var run=function(){put();bar()};run();
if(!window.__kaagaApp&&document.documentElement){window.__kaagaApp=1;new MutationObserver(run).observe(document.documentElement,{childList:true,subtree:true})}})();true;`;
};

export default function Doc() {
  const { c, mode } = useTheme();
  const router = useRouter();
  const bottom = useBottomRoom();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const day = useDay();
  const { tick } = useDayActions();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [round, setRound] = useState(0);
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const url = `${WEB_BASE}/docs/${encodeURIComponent(id)}`;
  const review = day.rows.find((r) => r.kind === 'review' && r.docId === id && !r.done);

  const retry = () => {
    setState('loading');
    setRound((n) => n + 1);
  };

  return (
    <Screen>
      <BackBar title="" label={title || 'Note'} right={<IconButton icon={RotateCw} label="Load the note again" onPress={retry} testID="doc-reload" />} />
      <View style={{ flex: 1 }}>
        {state === 'failed' ? (
          <View style={{ padding: space.gutter, gap: space.s, alignItems: 'flex-start' }} testID="doc-failed">
            <T v="body" c="ink2">
              The note could not open. Notes need a connection for now.
            </T>
            <Button title="Try again" onPress={retry} testID="doc-retry" />
          </View>
        ) : Platform.OS === 'web' ? (
          // The laptop's view of the app: the same page in a frame.
          createElement('iframe', { key: round, src: url, title: title || 'Note', onLoad: () => setState('ready'), style: { flex: 1, width: '100%', height: '100%', border: 0, backgroundColor: c.ground } })
        ) : (
          <WebView
            key={round}
            ref={web}
            source={{ uri: url }}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            domStorageEnabled
            // Before the page draws, so nothing of the web app flashes past (and it opens in the app's own light or dark).
            injectedJavaScriptBeforeContentLoaded={onlyTheNote(c.ground, mode)}
            injectedJavaScript={onlyTheNote(c.ground, mode)}
            onLoadEnd={() => setState((s) => (s === 'failed' ? s : 'ready'))}
            onError={() => setState('failed')}
            onHttpError={(e) => {
              if (e.nativeEvent.statusCode >= 500) setState('failed');
            }}
            // Links to other sites open in the phone's browser, never inside the note.
            onShouldStartLoadWithRequest={(req) => req.url.startsWith(WEB_BASE) || req.url.startsWith('about:')}
            style={{ flex: 1, backgroundColor: c.ground }}
            testID="doc-web"
          />
        )}
        {state === 'loading' ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.ground, padding: space.gutter, gap: 14 }}>
            <Skeleton height={26} width="60%" />
            <Skeleton height={16} />
            <Skeleton height={16} width="85%" />
          </View>
        ) : null}
      </View>
      {review ? (
        <View testID="doc-review" style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, paddingLeft: space.gutter, paddingRight: 12, paddingTop: 10, paddingBottom: bottom, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.ground }}>
          <T v="meta" c="ink2" style={{ flex: 1 }}>
            {review.meta}
            {review.minutes ? ` · ${review.minutes} min` : ''}
          </T>
          <Button
            kind="main"
            title="Done"
            testID="doc-done"
            onPress={() => {
              void tick(review);
              if (router.canGoBack()) router.back();
            }}
          />
        </View>
      ) : (
        <View style={{ height: bottom, backgroundColor: c.ground }} />
      )}
    </Screen>
  );
}
