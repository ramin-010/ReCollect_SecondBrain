// Earlier chats with Kaaga: a tap opens one, holding one offers to delete it.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { MessageSquare, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api, type ChatThread } from '@/api';
import { chat, useChat } from '@/chat/store';
import { usePrefs } from '@/data/prefs';
import { keys, onOpen } from '@/data/query';
import { agoWords } from '@/logic/words';
import { Press, Skeleton, T } from '@/parts/base';
import { BackBar, Failed, Screen, Stale } from '@/parts/Screen';
import { Sheet, SheetAction } from '@/parts/Sheet';
import { toast } from '@/parts/Toast';
import { radius, space } from '@/theme';

export default function Chats() {
  const router = useRouter();
  const qc = useQueryClient();
  const { homeForm } = usePrefs();
  const talk = useChat();
  const list = useQuery({ queryKey: keys.threads, queryFn: api.threads, ...onOpen });
  const [held, setHeld] = useState<ChatThread | null>(null);
  const [shown, setShown] = useState<ChatThread | null>(null);
  const threads = (list.data ?? []).filter((t) => !t.docId);

  const open = (t: ChatThread) => {
    void chat.open(t);
    // Back to where the conversation lives.
    if (homeForm === 'stream') router.replace('/');
    else router.replace('/kaaga');
  };
  const remove = async (t: ChatThread) => {
    const before = qc.getQueryData<ChatThread[]>(keys.threads);
    qc.setQueryData<ChatThread[]>(keys.threads, (l) => (l ?? []).filter((x) => x._id !== t._id));
    try {
      await api.deleteThread(t._id);
      if (talk.threadId === t._id) chat.fresh();
      toast.say('Chat deleted');
    } catch {
      qc.setQueryData(keys.threads, before);
      toast.fail('It wasn’t deleted. Check the connection and try again.');
    }
  };

  return (
    <Screen bottomInset>
      <BackBar title="Earlier chats" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.l }}>
        {list.isError && list.data ? <Stale at={list.dataUpdatedAt} onRetry={() => void list.refetch()} busy={list.isFetching} /> : null}
        {list.isPending ? (
          <View style={{ gap: 14, marginTop: space.m }}>
            <Skeleton height={40} />
            <Skeleton height={40} />
          </View>
        ) : list.isError && !list.data ? (
          <Failed what="Your chats" onRetry={() => void list.refetch()} busy={list.isFetching} />
        ) : threads.length === 0 ? (
          <T v="body" c="ink2" style={{ marginTop: space.m }} testID="chats-empty">
            No chats yet. What you say to Kaaga is kept here.
          </T>
        ) : (
          <View testID="chats" style={{ marginTop: space.xs }}>
            {threads.map((t) => (
              <Press
                key={t._id}
                label={`${t.title}, ${agoWords(t.updatedAt)}`}
                onPress={() => open(t)}
                onLongPress={() => {
                  setShown(t);
                  setHeld(t);
                }}
                testID="chat-row"
                style={{ minHeight: 58, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: radius.row }}
              >
                <T v="row" numberOfLines={1}>
                  {t.title || 'A chat'}
                </T>
                <T v="meta" c="ink3" style={{ marginTop: space.hair }}>
                  {agoWords(t.updatedAt).replace(/^./, (ch) => ch.toUpperCase())}
                  {talk.threadId === t._id ? ' · open now' : ''}
                </T>
              </Press>
            ))}
            <T v="meta" c="ink3" style={{ marginTop: space.m }}>
              Hold a chat to delete it.
            </T>
          </View>
        )}
      </ScrollView>
      <Sheet open={!!held} onClose={() => setHeld(null)} title={(held ?? shown)?.title || 'A chat'}>
        <SheetAction
          icon={MessageSquare}
          title="Open"
          onPress={() => {
            const t = held;
            setHeld(null);
            if (t) open(t);
          }}
          testID="chat-open"
        />
        <SheetAction
          icon={Trash2}
          title="Delete this chat"
          hint="Its words are removed from Kaaga for good"
          danger
          onPress={() => {
            const t = held;
            setHeld(null);
            if (t) void remove(t);
          }}
          testID="chat-delete"
        />
      </Sheet>
    </Screen>
  );
}
