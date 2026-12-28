// Home: today.
// Its one job: see what today asks and deal with it, and tell Kaaga something (or answer it) in
// seconds, without leaving the screen.
//   - Kaaga's note or question on top when there is one, answered in place.
//   - Today's rows: the check ticks; a tap opens the thing; holding a row moves it to a later day.
//   - Reminders: a tap changes the time, ring or silent, or removes it.
//   - A real field (and a real mic where the phone can listen) fixed at the bottom. What is sent
//     from here is answered here, with a receipt and Undo for what Kaaga did.
// Removed on purpose: the greeting, the dial, the field that was a link, the two "keeping an eye
// on" links (what Kaaga follows is under You).
// The open point, built both ways (prefs.homeForm): 'tab' shows the last exchange here and keeps
// the whole conversation in its own tab; 'stream' keeps the whole conversation here.
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { api, type Reminder } from '@/api';
import { Messages } from '@/chat/parts';
import { chat, useChat, type About } from '@/chat/store';
import { useBuddyToday, useDay, useDayActions, useReminderActions, useReminders } from '@/data/day';
import { useKept } from '@/data/kept';
import { usePrefs } from '@/data/prefs';
import { keys } from '@/data/query';
import { NoteCard } from '@/home/NoteCard';
import { ReminderSheet, RowSheet } from '@/home/Sheets';
import { daySummary, type DayRow } from '@/logic/rows';
import { buddyName, clockWords, dateWords, repeatWords } from '@/logic/words';
import { Check, Label, LinkText, Press, Skeleton, T } from '@/parts/base';
import { Composer, type ComposerHandle } from '@/parts/Composer';
import { Failed, Screen, Stale } from '@/parts/Screen';
import { toast } from '@/parts/Toast';
import { radius, space, useTheme } from '@/theme';

function aboutWords(about: About | null, name: string): string | null {
  if (!about) return null;
  if (about.kind === 'ask') return `Answering ${name}: ${about.text}`;
  if (about.kind === 'line') return `Replying to ${name}: ${about.text}`;
  return `About: ${about.label}`;
}

export default function Home() {
  const { c } = useTheme();
  const router = useRouter();
  const { homeForm } = usePrefs();
  const day = useDay();
  const buddy = useBuddyToday();
  const reminders = useReminders();
  const ai = useQuery({ queryKey: keys.aiAccess, queryFn: api.aiAccess, staleTime: 5 * 60_000 });
  const { tick, moveTo, removeFocus } = useDayActions();
  const reminderActions = useReminderActions();
  const talk = useChat();

  const [about, setAbout] = useState<About | null>(null);
  const [, setAnswered] = useKept<{ id: string; label: string } | null>('answered', null);
  const [rowSheet, setRowSheet] = useState<DayRow | null>(null);
  const [reminderSheet, setReminderSheet] = useState<Reminder | null>(null);
  const [pulling, setPulling] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const composer = useRef<ComposerHandle>(null);

  const name = buddyName(buddy.data?.name);
  const aiOff = ai.data?.source === 'none';
  const buddyOn = buddy.data ? buddy.data.enabled : true;
  const canTalk = !aiOff && buddyOn;

  // The conversation on this screen is read when the screen needs it (the 'stream' form).
  useEffect(() => {
    if (homeForm === 'stream') void chat.ensureLoaded();
  }, [homeForm]);

  const toEnd = useCallback(() => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60), []);
  // Nothing is listed twice: the note a chat opened with is already the card on top.
  const noteNow = buddy.data?.asks?.[0]?.text ?? buddy.data?.line?.text ?? null;
  const ofChat = homeForm === 'stream' ? (talk.items ?? []) : talk.homeFrom && talk.items ? talk.items.slice(Math.max(0, talk.items.findIndex((m) => m.key === talk.homeFrom))) : [];
  const shownChat = noteNow ? ofChat.filter((m) => !(m.role === 'assistant' && m.text === noteNow)) : ofChat;
  const lastLen = useRef(0);
  useEffect(() => {
    const len = shownChat.length + (shownChat[shownChat.length - 1]?.text.length ?? 0);
    if (len !== lastLen.current && (talk.busy || len > lastLen.current)) toEnd();
    lastLen.current = len;
  }, [shownChat, talk.busy, toEnd]);

  const replyTo = (next: About) => {
    setAbout(next);
    composer.current?.focus();
  };
  const send = async (text: string) => {
    // A question is answered through its own route: that is what closes it, and it needs no AI.
    if (about?.kind === 'ask') {
      try {
        await api.answerAsk(about.id, { text });
        setAnswered({ id: about.id, label: text });
        setAbout(null);
        return true;
      } catch {
        toast.fail('That didn’t save. Check the connection and try again.');
        return false;
      }
    }
    const taken = await chat.send(text, { about, from: 'home' });
    if (taken) setAbout(null);
    return taken;
  };
  const refresh = async () => {
    setPulling(true);
    await Promise.all([day.refetch(), buddy.refetch(), reminders.refetch()]);
    setPulling(false);
  };
  const openRow = (row: DayRow) => {
    if (row.kind === 'review' && row.docId) router.push({ pathname: '/doc/[id]', params: { id: row.docId, title: row.title } });
    else setRowSheet(row);
  };

  const list = reminders.data ?? [];
  // Nothing is listed twice: a task that has a reminder today shows once, as the reminder (which can tick it).
  const reminded = new Set(list.map((r) => r.taskId).filter(Boolean));
  const rows = day.rows.filter((r) => !(r.kind === 'task' && !r.done && reminded.has(r.id)));
  const summary = daySummary(rows);
  const loading = day.isPending && !day.data;
  const nothing = !loading && !day.isError && rows.length === 0 && list.length === 0;

  return (
    <Screen>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.l }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void refresh()} tintColor={c.icon} colors={[c.accentFill]} progressBackgroundColor={c.surface} />}
      >
        <View style={{ paddingTop: space.s }}>
          <T v="title" accessibilityRole="header" testID="home-date">
            {dateWords(new Date())}
          </T>
          {summary ? (
            <T v="meta" c="ink3" style={{ marginTop: space.hair }} testID="home-summary">
              {summary}
            </T>
          ) : null}
        </View>

        {day.isError && day.data ? <Stale at={day.dataUpdatedAt} onRetry={() => void refresh()} busy={day.isFetching} /> : null}

        <NoteCard buddy={buddy.data} canReply={canTalk} onReply={replyTo} />

        {loading ? (
          <View style={{ marginTop: space.l, gap: 12 }}>
            <Skeleton height={16} width="30%" />
            <Skeleton height={44} />
            <Skeleton height={44} />
          </View>
        ) : day.isError && !day.data ? (
          <Failed what="Today" onRetry={() => void refresh()} busy={day.isFetching} />
        ) : rows.length ? (
          <>
            <Label>Today</Label>
            <View testID="rows">
              {rows.map((r) => (
                <View key={r.key} testID={`row-${r.kind}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, marginLeft: -11 }}>
                  <Check done={r.done} label={r.done ? `Mark ${r.title} not done` : `Mark ${r.title} done`} onPress={() => void tick(r)} testID="row-check" />
                  <Press label={`${r.title}. ${r.meta}`} onPress={() => openRow(r)} onLongPress={() => setRowSheet(r)} testID="row-body" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingVertical: 8, paddingLeft: 4, paddingRight: 10, marginRight: -10, borderRadius: radius.row }}>
                    <View style={{ flex: 1 }}>
                      <T v="row" c={r.done ? 'ink3' : 'ink1'} numberOfLines={2} style={r.done ? { textDecorationLine: 'line-through' } : null}>
                        {r.title}
                      </T>
                      <T v="meta" c="ink3" numberOfLines={1} style={{ marginTop: space.hair }}>
                        {r.meta}
                      </T>
                    </View>
                    {r.minutes && !r.done ? (
                      <T v="meta" c="ink3" style={{ marginLeft: space.s }}>
                        {r.minutes} min
                      </T>
                    ) : null}
                  </Press>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {list.length ? (
          <>
            <Label>Reminders</Label>
            <View testID="reminders">
              {list.map((r) => (
                <Press key={r._id} label={`${clockWords(r.at)}. ${r.text}`} onPress={() => setReminderSheet(r)} testID="reminder" style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingVertical: 8, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: radius.row }}>
                  <T v="ui" c={r.past ? 'ink3' : 'ink2'} style={{ width: 78 }}>
                    {clockWords(r.at)}
                  </T>
                  <View style={{ flex: 1 }}>
                    <T v="row" c={r.past ? 'ink3' : 'ink1'} numberOfLines={2}>
                      {r.text}
                    </T>
                    <T v="meta" c="ink3" numberOfLines={1} style={{ marginTop: space.hair }}>
                      {r.ring ? (r.past ? 'Rang' : 'Rings') : 'Silent'}
                      {r.by === 'buddy' ? ` · set by ${name}` : ''}
                      {r.repeat ? ` · ${repeatWords(r.repeat)}` : ''}
                    </T>
                  </View>
                </Press>
              ))}
            </View>
          </>
        ) : null}

        {nothing ? (
          <T v="body" c="ink2" style={{ marginTop: space.l }} testID="home-empty">
            {canTalk ? `Nothing planned for today. Tell ${name} a plan, or ask for a reminder, in the field below.` : 'Nothing planned for today.'}
          </T>
        ) : null}

        {shownChat.length || (homeForm === 'stream' && canTalk) ? (
          <>
            <Label
              right={
                homeForm === 'stream' ? (
                  <View style={{ flexDirection: 'row', gap: space.m }}>
                    {talk.items?.length ? <LinkText title="New chat" onPress={() => chat.fresh()} testID="home-new-chat" /> : null}
                    <LinkText title="Earlier chats" onPress={() => router.push('/chats')} testID="home-earlier" />
                  </View>
                ) : (
                  <LinkText title="Open the chat" onPress={() => router.push('/kaaga')} testID="home-open-chat" />
                )
              }
            >
              {homeForm === 'stream' ? `With ${name}` : 'Just now'}
            </Label>
            <View style={{ marginTop: space.s }} testID="home-chat">
              {shownChat.length ? (
                <Messages items={shownChat} dayMarks={homeForm === 'stream'} />
              ) : talk.items === null ? (
                <Skeleton height={18} width="60%" />
              ) : (
                <T v="meta" c="ink3">
                  Say anything: a plan, how a day went, a reminder you want.
                </T>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {aiOff ? (
        <View style={{ paddingHorizontal: space.gutter, paddingVertical: space.m, borderTopWidth: 1, borderTopColor: c.line }} testID="ai-off">
          <T v="meta" c="ink2">
            {name} can’t answer on this account yet: its AI is off. Today’s list and reminders work without it. Turn it on in the web app, under Settings › AI.
          </T>
        </View>
      ) : buddyOn ? (
        <Composer ref={composer} placeholder={`Tell ${name} something`} onSend={send} busy={talk.busy} onStop={() => void chat.stop()} about={aboutWords(about, name)} onClearAbout={() => setAbout(null)} />
      ) : null}

      <RowSheet
        row={rowSheet}
        onClose={() => setRowSheet(null)}
        onTick={(r) => void tick(r)}
        onMove={(r, days, words) => void moveTo(r, days, words)}
        onRemove={(r) => void removeFocus(r)}
        onOpenDoc={(docId) => router.push({ pathname: '/doc/[id]', params: { id: docId } })}
        onAbout={canTalk ? (r) => replyTo({ kind: 'row', label: r.title }) : null}
      />
      <ReminderSheet reminder={reminderSheet} onClose={() => setReminderSheet(null)} onChange={(r, next) => void reminderActions.change(r, next)} onRemove={(r) => void reminderActions.remove(r)} onDone={(r) => void reminderActions.done(r)} />
    </Screen>
  );
}
