// The conversation with Kaaga.
// Its one job: say something longer than a line, read the answer, and take back or approve what
// Kaaga did. His words at the right, Kaaga's in the serif, receipts with Undo, "Do it" and
// "Dismiss" for what needs his yes, Stop that ends the turn on the server, earlier chats one tap
// away, and text shared from another app waiting in the field.
// (In the home screen's 'stream' form this screen has no tab; the same parts are on Home.)
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { History, SquarePen } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/api';
import { Messages } from '@/chat/parts';
import { chat, useChat, type About } from '@/chat/store';
import { useBuddyToday } from '@/data/day';
import { keys } from '@/data/query';
import { LOG_MINUTES, minutesLabel, sharedForLog } from '@/logic/sessionLog';
import { buddyName } from '@/logic/words';
import { Button, IconButton, Skeleton, T } from '@/parts/base';
import { Composer, type ComposerHandle } from '@/parts/Composer';
import { KaagaMark } from '@/parts/KaagaMark';
import { Failed, Screen } from '@/parts/Screen';
import { toast } from '@/parts/Toast';
import { radius, space, useTheme } from '@/theme';

export default function Conversation() {
  const { c } = useTheme();
  const router = useRouter();
  // q: text shared into the app. about: what the next message is about (from a row elsewhere).
  const params = useLocalSearchParams<{ q?: string; about?: string }>();
  const talk = useChat();
  const buddy = useBuddyToday();
  const ai = useQuery({ queryKey: keys.aiAccess, queryFn: api.aiAccess, staleTime: 5 * 60_000 });
  const name = buddyName(buddy.data?.name);
  const aiOff = ai.data?.source === 'none';

  const [about, setAbout] = useState<About | null>(params.about ? { kind: 'row', label: params.about } : null);
  const shared = useMemo(() => sharedForLog(params.q ?? ''), [params.q]);
  const [logged, setLogged] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const composer = useRef<ComposerHandle>(null);

  useEffect(() => {
    void chat.ensureLoaded();
  }, []);
  useEffect(() => {
    if (params.about) {
      setAbout({ kind: 'row', label: params.about });
      composer.current?.focus();
    }
  }, [params.about]);
  useEffect(() => {
    if (params.q) composer.current?.setText(params.q);
  }, [params.q]);

  const items = talk.items;
  const tail = (items?.length ?? 0) + (items?.[items.length - 1]?.text.length ?? 0);
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 40);
    return () => clearTimeout(t);
  }, [tail, talk.threadId]);

  const logShared = async (minutes: number) => {
    if (!shared) return;
    try {
      await api.logSession({ title: shared.title, minutes, kind: shared.kind, ...(shared.problem ? { problem: shared.problem } : {}) });
      setLogged(true);
      composer.current?.setText('');
      toast.say(`Logged ${minutesLabel(minutes)} of ${shared.kind}`);
    } catch {
      toast.fail('It wasn’t logged. Check the connection and try again.');
    }
  };

  const send = async (text: string) => {
    const taken = await chat.send(text, { about, from: 'chat' });
    if (taken) setAbout(null);
    return taken;
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: space.gutter, paddingRight: 8, gap: 10 }}>
        <KaagaMark size={24} working={talk.busy} />
        <T v="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
          {name}
        </T>
        <IconButton icon={History} label="Earlier chats" onPress={() => router.push('/chats')} testID="chat-earlier" />
        <IconButton icon={SquarePen} label="New chat" onPress={() => chat.fresh()} disabled={talk.busy || !items?.length} testID="chat-new" />
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: space.gutter, paddingTop: space.s, paddingBottom: space.l }}>
        {items === null ? (
          <View style={{ gap: 14 }}>
            <Skeleton height={20} width="70%" />
            <Skeleton height={44} />
          </View>
        ) : talk.failed && !items.length ? (
          <Failed
            what="The chat"
            onRetry={() => {
              chat.reset();
              void chat.ensureLoaded();
            }}
          />
        ) : items.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'flex-end' }} testID="chat-empty">
            <T v="voice" c="ink2">
              {aiOff ? `${name} can’t answer on this account yet.` : 'Say anything: a plan, how a day went, a reminder you want.'}
            </T>
          </View>
        ) : (
          <Messages items={items} />
        )}
      </ScrollView>

      {shared && !logged ? (
        <View testID="share-log" style={{ marginHorizontal: space.gutter, marginBottom: space.s, padding: 14, borderRadius: radius.card, borderWidth: 1.5, borderColor: c.lineStrong }}>
          <T v="row">Log it as {shared.kind} time?</T>
          <T v="meta" c="ink3" numberOfLines={1} style={{ marginTop: space.hair }}>
            {shared.title}
          </T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: space.s }}>
            {LOG_MINUTES.map((m) => (
              <View key={m} style={{ flex: 1 }}>
                <Button wide title={minutesLabel(m)} onPress={() => void logShared(m)} testID={`share-log-${m}`} />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {aiOff ? (
        <View style={{ paddingHorizontal: space.gutter, paddingVertical: space.m, borderTopWidth: 1, borderTopColor: c.line }} testID="ai-off">
          <T v="meta" c="ink2">
            Its AI is off for this account. Turn it on in the web app, under Settings › AI, with your own Claude key.
          </T>
        </View>
      ) : (
        <Composer
          ref={composer}
          placeholder={`Message ${name}`}
          onSend={send}
          busy={talk.busy}
          onStop={() => void chat.stop()}
          about={about?.kind === 'row' ? `About: ${about.label}` : null}
          onClearAbout={() => setAbout(null)}
          initialText={params.q ?? ''}
        />
      )}
    </Screen>
  );
}
