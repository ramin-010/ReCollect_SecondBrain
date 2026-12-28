// A small Markdown view for Kaaga's replies: paragraphs, headings, lists, quotes, code, bold,
// italic, inline code and links. Its own code on purpose (no package): replies use a small part
// of Markdown, and what is not known is shown as the plain text it is.
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';
import { WEB_BASE } from '../api/client';
import { parseBlocks, parseInline } from '../logic/markdown';
import { fonts, space, type, useTheme, type TypeName } from '../theme';
import { T } from './base';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

/**
 * A link in a reply. Kaaga links to the app's own pages by their path ("/docs/<id>", "/docs"): a note opens inside
 * the app, the list of notes is the Library tab; any other path is the web app's page. A full address opens in the browser.
 */
function openLink(href: string): void {
  const doc = /^\/docs\/([A-Za-z0-9_-]+)/.exec(href);
  if (doc) router.push({ pathname: '/doc/[id]', params: { id: doc[1]! } });
  else if (/^\/docs\/?$/.test(href)) router.push('/library');
  else void Linking.openURL(href.startsWith('/') ? `${WEB_BASE}${href}` : href).catch(() => undefined);
}

function Inline({ text, serif }: { text: string; serif: boolean }): ReactNode {
  const { c } = useTheme();
  return parseInline(text).map((s, i) => {
    if (s.href) {
      const href = s.href;
      return (
        <Text key={i} accessibilityRole="link" onPress={() => openLink(href)} style={{ color: c.accent, textDecorationLine: 'underline' }}>
          {s.text}
        </Text>
      );
    }
    if (s.code) {
      return (
        <Text key={i} style={{ fontFamily: MONO, fontSize: 14, backgroundColor: c.tint }}>
          {s.text}
        </Text>
      );
    }
    if (s.bold) {
      return (
        <Text key={i} style={{ fontFamily: serif ? fonts.serifSemi : fonts.sansSemi }}>
          {s.text}
        </Text>
      );
    }
    if (s.italic) {
      return (
        <Text key={i} style={serif ? { fontFamily: fonts.serifItalic } : { fontStyle: 'italic' }}>
          {s.text}
        </Text>
      );
    }
    return <Fragment key={i}>{s.text}</Fragment>;
  });
}

/** `v` is the text variant: Kaaga's words come in the serif (`voice`), anything else in the sans. */
export function Markdown({ text, v = 'voice' }: { text: string; v?: TypeName }) {
  const { c } = useTheme();
  const serif = v.startsWith('voice');
  const blocks = parseBlocks(text);
  return (
    <View style={{ gap: space.s }}>
      {blocks.map((b, i) => {
        if (b.kind === 'rule') return <View key={i} style={{ height: 1, backgroundColor: c.line, marginVertical: space.xs }} />;
        if (b.kind === 'code') {
          return (
            <View key={i} style={{ backgroundColor: c.tint, borderRadius: 10, padding: 12 }}>
              <Text selectable style={{ fontFamily: MONO, fontSize: 13.5, lineHeight: 20, color: c.ink1 }}>
                {b.text}
              </Text>
            </View>
          );
        }
        if (b.kind === 'h') {
          return (
            <T key={i} v={v} selectable accessibilityRole="header" style={{ fontFamily: serif ? fonts.serifSemi : fonts.sansSemi, marginTop: i ? space.xs : 0 }}>
              <Inline text={b.text} serif={serif} />
            </T>
          );
        }
        if (b.kind === 'li') {
          return (
            <View key={i} style={{ flexDirection: 'row', paddingLeft: b.depth * 18, marginTop: i && blocks[i - 1]?.kind === 'li' ? -4 : 0 }}>
              <T v={v} c="ink3" style={{ width: b.mark.length > 2 ? 30 : 22, fontFamily: type.body.fontFamily }}>
                {b.mark}
              </T>
              <T v={v} selectable style={{ flex: 1 }}>
                <Inline text={b.text} serif={serif} />
              </T>
            </View>
          );
        }
        if (b.kind === 'quote') {
          return (
            <View key={i} style={{ borderLeftWidth: 2, borderLeftColor: c.lineStrong, paddingLeft: 12 }}>
              <T v={v} c="ink2" selectable>
                <Inline text={b.text} serif={serif} />
              </T>
            </View>
          );
        }
        return (
          <T key={i} v={v} selectable>
            <Inline text={b.text} serif={serif} />
          </T>
        );
      })}
    </View>
  );
}
