// You.
// Its one job: see what Kaaga is following for you now and steer each one (ask me less, don't
// ask, off my screens, pause, stop).
// What Kaaga keeps about you is not laid out as a wall: one line says how much, and a search
// finds a thing, which can then be read whole or forgotten.
// Where it hears you is under Settings. Settings and Look are reached from the foot of this screen.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { BellMinus, BellOff, BellRing, EyeOff, MessageSquareReply, MonitorSmartphone, Palette, Pause, Play, Search, Settings as SettingsIcon, Trash2, X } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { api, type FollowThread, type Memory, type ThreadPatch } from '@/api';
import { keys, onOpen } from '@/data/query';
import { useUser } from '@/data/session';
import { readDevice } from '@/device';
import { readyPictures } from '@/device/Picture';
import { SOURCE_WORDS, buddyName, dayWords } from '@/logic/words';
import { Button, Field, IconButton, Press, Skeleton, T } from '@/parts/base';
import { Group, GroupRow } from '@/parts/Group';
import { Failed, Screen, Stale, TabBarTitle } from '@/parts/Screen';
import { Sheet, SheetAction } from '@/parts/Sheet';
import { toast } from '@/parts/Toast';
import { radius, space, useTheme } from '@/theme';

const LIVE = new Set(['noticed', 'active', 'committed', 'paused']);

/** A thing's standing in a few plain words, or "" when there is nothing to say. */
function standing(t: FollowThread): string {
  const parts: string[] = [];
  if (t.stage === 'paused') parts.push('Paused');
  if (t.noAsk) parts.push('Never asks about it');
  else if (t.quietUntil && new Date(t.quietUntil).getTime() > Date.now()) parts.push(`Quiet until ${dayWords(t.quietUntil)}`);
  if (!t.onScreens) parts.push('Off your screens');
  if (t.sensitive) parts.push('Private');
  return parts.join(' · ');
}

/** The newest thing said about it. The app's own notes of a control used ("On /you: paused") are not his words: the row's standing already says them. */
const said = (t: FollowThread): string | null => t.last.find((l) => l.text && !/^On \/\w+:/.test(l.text))?.text ?? null;

const sourceOf = (m: Memory): string => (m.byUser ? 'You wrote this' : `From ${SOURCE_WORDS[m.source] ?? 'your chats'}`);

export default function You() {
  const { c } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const user = useUser();
  const follow = useQuery({ queryKey: keys.follow, queryFn: api.followThreads, ...onOpen });
  const you = useQuery({ queryKey: keys.you, queryFn: api.you, ...onOpen });
  const name = buddyName(you.data?.settings.name);

  const [openId, setOpenId] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [memory, setMemory] = useState<Memory | null>(null);
  const [lastMemory, setLastMemory] = useState<Memory | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pulling, setPulling] = useState(false);

  // Its two pages are made ready while he reads this one.
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => {
        router.prefetch('/settings');
        router.prefetch('/look');
        readyPictures(readDevice());
      }, 250);
      return () => clearTimeout(t);
    }, [router]),
  );

  const threads = (follow.data ?? []).filter((t) => LIVE.has(t.stage));
  const shownId = openId ?? lastId;
  const detail = useQuery({ queryKey: keys.followOne(shownId ?? ''), queryFn: () => api.followThread(shownId!), enabled: !!openId });
  const thread = threads.find((t) => t._id === shownId) ?? (follow.data ?? []).find((t) => t._id === shownId);

  const memories = useMemo(() => (you.data?.memories ?? []).filter((m) => m.status === 'active'), [you.data]);
  const q = typed.trim().toLowerCase();
  const found = useMemo(() => {
    if (q.length < 2) return [];
    const words = q.split(/\s+/).filter(Boolean);
    return memories.filter((m) => words.every((w) => m.text.toLowerCase().includes(w))).slice(0, 20);
  }, [memories, q]);

  const change = async (patch: ThreadPatch, said: string) => {
    if (!shownId) return;
    const id = shownId;
    const before = qc.getQueryData<FollowThread[]>(keys.follow);
    if (patch.stage === 'dropped') {
      setOpenId(null);
      qc.setQueryData<FollowThread[]>(keys.follow, (l) => (l ?? []).filter((t) => t._id !== id));
    }
    try {
      const next = await api.updateFollowThread(id, patch);
      qc.setQueryData<FollowThread[]>(keys.follow, (l) => (l ?? []).map((t) => (t._id === id ? { ...t, ...next } : t)));
      qc.setQueryData(keys.followOne(id), next);
      toast.say(said, patch.stage === 'dropped' ? { title: 'Undo', run: () => void api.updateFollowThread(id, { stage: 'active' }).then(() => qc.invalidateQueries({ queryKey: keys.follow })) } : undefined);
    } catch {
      qc.setQueryData(keys.follow, before);
      toast.fail('That didn’t save. Check the connection and try again.');
    }
  };

  const forget = async (m: Memory) => {
    setConfirm(false);
    setMemory(null);
    const before = qc.getQueryData(keys.you);
    qc.setQueryData(keys.you, (d: typeof you.data) => (d ? { ...d, memories: d.memories.filter((x) => x._id !== m._id) } : d));
    try {
      await api.forgetMemory(m._id);
      toast.say(`${name} forgot it`);
    } catch {
      qc.setQueryData(keys.you, before);
      toast.fail('It wasn’t forgotten. Check the connection and try again.');
    }
  };

  const refresh = async () => {
    setPulling(true);
    await Promise.all([follow.refetch(), you.refetch()]);
    setPulling(false);
  };

  const t = thread;
  const m = memory ?? lastMemory;
  return (
    <Screen>
      <TabBarTitle title={user?.name || 'You'} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.m, paddingBottom: space.xl }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void refresh()} tintColor={c.icon} colors={[c.accentFill]} progressBackgroundColor={c.surface} />}
      >
        {follow.isError && follow.data ? <Stale at={follow.dataUpdatedAt} onRetry={() => void refresh()} busy={follow.isFetching} /> : null}

        <T v="section" c="ink3" accessibilityRole="header" style={{ marginLeft: space.m, marginTop: space.s, marginBottom: 8 }}>{`${name} follows`}</T>
        {follow.isPending ? (
          <View style={{ gap: 14, marginTop: space.s }}>
            <Skeleton height={40} />
            <Skeleton height={40} />
          </View>
        ) : follow.isError && !follow.data ? (
          <Failed what="This" onRetry={() => void refresh()} busy={follow.isFetching} />
        ) : threads.length === 0 ? (
          <T v="body" c="ink2" style={{ marginTop: space.xs }} testID="you-empty">
            Nothing yet. When you tell {name} about a plan or a habit, it follows it, and it shows here with its controls.
          </T>
        ) : (
          <Group testID="you-threads" style={{ marginTop: 0 }}>
            {threads.map((th) => {
              const state = standing(th);
              const words = said(th);
              return (
                <GroupRow
                  key={th._id}
                  title={th.title}
                  ink={th.stage === 'paused' ? 'ink2' : 'ink1'}
                  hint={[words, state].filter(Boolean).join(' · ') || undefined}
                  opens
                  label={`${th.title}${state ? `. ${state}` : ''}`}
                  onPress={() => {
                    setLastId(th._id);
                    setOpenId(th._id);
                  }}
                  testID="you-thread"
                />
              );
            })}
          </Group>
        )}

        <T v="section" c="ink3" accessibilityRole="header" style={{ marginLeft: space.m, marginTop: space.l, marginBottom: 8 }}>{`What ${name} keeps`}</T>
        {you.isPending ? (
          <Skeleton height={18} width="70%" style={{ marginTop: space.s }} />
        ) : you.isError && !you.data ? (
          <Failed what="This" onRetry={() => void refresh()} busy={you.isFetching} />
        ) : (
          <>
            {memories.length ? (
              <Field
                icon={Search}
                value={typed}
                onChangeText={setTyped}
                placeholder="What do you know about…"
                accessibilityLabel={`Search what ${name} keeps about you`}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                testID="you-search"
                right={typed ? <IconButton icon={X} label="Clear the search" onPress={() => setTyped('')} testID="you-clear" /> : undefined}
              />
            ) : null}
            <T v="meta" c="ink3" style={{ marginHorizontal: space.m, marginTop: memories.length ? 8 : 0 }} testID="you-count">
              {memories.length === 0
                ? `${name} keeps nothing about you yet. What you tell it in passing, it keeps, and you can find it here.`
                : `${name} keeps ${memories.length} ${memories.length === 1 ? 'thing' : 'things'} about you. Find one to read it, or to have it forgotten.`}
            </T>
            {q.length >= 2 ? (
              found.length ? (
                <View testID="you-found" style={{ marginTop: space.xs }}>
                  {found.map((mem) => (
                    <Press
                      key={mem._id}
                      label={mem.text}
                      onPress={() => {
                        setLastMemory(mem);
                        setMemory(mem);
                      }}
                      testID="you-memory"
                      style={{ minHeight: 58, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: radius.row }}
                    >
                      <T v="row" numberOfLines={2}>
                        {mem.text}
                      </T>
                      <T v="meta" c="ink3" numberOfLines={1} style={{ marginTop: space.hair }}>
                        {sourceOf(mem)} · {dayWords(mem.firstSeenDay)}
                        {mem.sensitivity === 'private' ? ' · private' : ''}
                      </T>
                    </Press>
                  ))}
                </View>
              ) : (
                <T v="meta" c="ink3" style={{ marginTop: space.s }} testID="you-none">
                  Nothing it keeps has those words.
                </T>
              )
            ) : null}
          </>
        )}

        <Group>
          <GroupRow title="Settings" icon={SettingsIcon} opens onPress={() => router.push('/settings')} testID="you-settings" />
          <GroupRow title="Look and wallpapers" icon={Palette} opens onPress={() => router.push('/look')} testID="you-look" />
        </Group>
      </ScrollView>

      <Sheet open={!!openId} onClose={() => setOpenId(null)} title={t?.title ?? ''}>
        {t ? (
          <>
            {standing(t) ? (
              <T v="meta" c="ink3" style={{ marginBottom: space.s }}>
                {standing(t)}
              </T>
            ) : null}
            {(detail.data?.history ?? [])
              .filter((h) => !/^On \/\w+:/.test(h.text))
              .slice(0, 5)
              .map((h, i) => (
              <View key={i} style={{ marginBottom: space.s }}>
                <T v="meta" c="ink3">
                  {dayWords(h.day).replace(/^./, (ch) => ch.toUpperCase())}
                </T>
                <T v="body">{h.text}</T>
              </View>
            ))}
            {detail.isPending ? <Skeleton height={16} width="60%" style={{ marginBottom: space.s }} /> : null}
            <SheetAction icon={MessageSquareReply} title={`Tell ${name} about this`} onPress={() => (setOpenId(null), router.push({ pathname: '/kaaga', params: { about: t.title } }))} testID="th-tell" />
            {t.noAsk ? (
              <SheetAction icon={BellRing} title="It may ask again" onPress={() => void change({ noAsk: false }, `${name} may ask about it again`)} testID="th-ask" />
            ) : (
              <>
                <SheetAction icon={BellMinus} title="Ask me less" hint="No questions about it for two weeks" onPress={() => void change({ askLess: true }, 'No questions about it for two weeks')} testID="th-less" />
                <SheetAction icon={BellOff} title="Don’t ask about this" onPress={() => void change({ noAsk: true }, `${name} won’t ask about it`)} testID="th-noask" />
              </>
            )}
            {t.onScreens ? (
              <SheetAction icon={EyeOff} title="Keep it off my screens" hint="Not on the lock screen, the home screen or the widget" onPress={() => void change({ onScreens: false }, 'It stays off your screens')} testID="th-off" />
            ) : (
              <SheetAction icon={MonitorSmartphone} title="It may show on my screens" onPress={() => void change({ onScreens: true }, 'It may show on your screens')} testID="th-on" />
            )}
            {t.stage === 'paused' ? (
              <SheetAction icon={Play} title="Take it up again" onPress={() => void change({ stage: 'active' }, 'Taken up again')} testID="th-resume" />
            ) : (
              <SheetAction icon={Pause} title="Pause it" hint={`${name} keeps it and stays quiet about it`} onPress={() => void change({ stage: 'paused' }, 'Paused')} testID="th-pause" />
            )}
            <SheetAction icon={Trash2} title="Stop following this" danger onPress={() => void change({ stage: 'dropped' }, `${name} stopped following it`)} testID="th-stop" />
          </>
        ) : null}
      </Sheet>

      <Sheet
        open={!!memory}
        onClose={() => {
          setMemory(null);
          setConfirm(false);
        }}
        title={`${name} keeps this`}
      >
        {m ? (
          <>
            <T v="body" selectable testID="memory-text">
              {m.text}
            </T>
            <T v="meta" c="ink3" style={{ marginTop: space.xs, marginBottom: space.m }}>
              {sourceOf(m)} · {dayWords(m.firstSeenDay)}
              {m.lasting ? ' · lasting' : ''}
              {m.sensitivity === 'private' ? ' · private' : ''}
            </T>
            {confirm ? (
              <View style={{ gap: space.s }}>
                <T v="meta" c="ink2">
                  Forgotten for good: {name} will not use it again, and it cannot be brought back.
                </T>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="out" danger title="Forget it" onPress={() => void forget(m)} testID="memory-forget-yes" />
                  <Button kind="quiet" title="Keep it" onPress={() => setConfirm(false)} testID="memory-keep" />
                </View>
              </View>
            ) : (
              <SheetAction icon={Trash2} title="Forget this" danger onPress={() => setConfirm(true)} testID="memory-forget" />
            )}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
