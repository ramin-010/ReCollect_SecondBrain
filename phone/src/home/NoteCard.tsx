// Kaaga's note or question for now: the one tinted block on Home. It is answered in place:
// a question by a tap on one of its answers, either of them in his own words through Reply,
// which ties the field below to this note. A note can also be told "more like this" or "not this".
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquareReply, ThumbsDown, ThumbsUp } from 'lucide-react-native';
import { View } from 'react-native';
import { api, type BuddyAsk, type BuddyLine, type BuddyToday } from '../api';
import type { About } from '../chat/store';
import { useKept } from '../data/kept';
import { keys } from '../data/query';
import { buddyName, untilWords } from '../logic/words';
import { Button, IconButton, Press, T } from '../parts/base';
import { KaagaMark } from '../parts/KaagaMark';
import { toast } from '../parts/Toast';
import { radius, space, useTheme } from '../theme';

const REASONS: Array<{ reason: string; label: string }> = [
  { reason: 'private', label: 'Too private' },
  { reason: 'time', label: 'Wrong time' },
  { reason: 'useless', label: 'Not useful' },
  { reason: 'wrong', label: 'Not true' },
];

const NOT_SAVED = 'That didn’t save. Check the connection and try again.';

function Head({ name, verb, until }: { name: string; verb?: string; until?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <KaagaMark size={16} ink="ink2" />
      <T v="meta" c="ink2" style={{ flex: 1 }}>
        {name}
        {verb ? ` ${verb}` : ''}
      </T>
      {until ? (
        <T v="meta" c="ink3">
          until {untilWords(until)}
        </T>
      ) : null}
    </View>
  );
}

/** "Reply": his own words, tied to this note. Words with an icon, so it reads as what it does. */
function ReplyButton({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press label="Reply in your own words" onPress={onPress} feedback="fade" testID="note-reply" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, height: space.tap, paddingRight: 10 }}>
      <MessageSquareReply size={18} color={c.accent} strokeWidth={1.75} />
      <T v="ui" c="accent">
        Reply
      </T>
    </Press>
  );
}

function AskCard({ ask, name, canReply, onReply }: { ask: BuddyAsk; name: string; canReply: boolean; onReply: (about: About) => void }) {
  const qc = useQueryClient();
  const [answered, setAnswered] = useKept<{ id: string; label: string } | null>('answered', null);
  const mine = answered?.id === ask._id ? answered : null;
  const answer = async (choice: number, label: string) => {
    setAnswered({ id: ask._id, label });
    try {
      await api.answerAsk(ask._id, { choice });
      void qc.invalidateQueries({ queryKey: keys.follow });
    } catch {
      setAnswered(null);
      toast.fail(NOT_SAVED);
    }
  };
  return (
    <>
      <Head name={name} verb="asks" until={ask.until} />
      <T v="voiceL" style={{ marginTop: space.s }} testID="note-text">
        {ask.text}
      </T>
      {mine ? (
        <T v="voiceS" c="ink2" style={{ marginTop: space.s, marginBottom: space.xs }} testID="note-answered">
          You said: {mine.label.replace(/[.!?]+$/, '')}. Noted.
        </T>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: space.m }}>
          {ask.answers.map((a, i) => (
            <Button key={a.label} title={a.label} kind={i === 0 ? 'main' : 'out'} onPress={() => void answer(i, a.label)} testID={`note-answer-${i}`} />
          ))}
          {canReply ? <ReplyButton onPress={() => onReply({ kind: 'ask', id: ask._id, text: ask.text })} /> : null}
        </View>
      )}
    </>
  );
}

function LineCard({ line, name, canReply, onReply }: { line: BuddyLine; name: string; canReply: boolean; onReply: (about: About) => void }) {
  const target = line.key ?? line.slot;
  const lineKey = `${line.dayId}:${target}`;
  const [thumbKept, setThumb] = useKept<{ key: string; verdict: 'more' | 'less' } | null>('thumb', null);
  const [whyKept, setWhy] = useKept<{ key: string; said: string } | null>('why', null);
  const thumb = thumbKept?.key === lineKey ? thumbKept.verdict : null;
  const why = whyKept?.key === lineKey ? whyKept.said : null;

  const sendThumb = async (verdict: 'more' | 'less') => {
    setThumb({ key: lineKey, verdict });
    try {
      await api.feedback({ buddyDayId: line.dayId, target, verdict });
    } catch {
      setThumb(null);
      toast.fail(NOT_SAVED);
    }
  };
  const sendWhy = async (reason: string) => {
    try {
      const r = await api.feedback({ buddyDayId: line.dayId, target, verdict: 'less', reason });
      setWhy({ key: lineKey, said: reason === 'private' && r.offScreens ? 'Got it. That stays off your screens now.' : 'Got it, thanks.' });
    } catch {
      toast.fail(NOT_SAVED);
    }
  };

  return (
    <>
      <Head name={name} until={line.until} />
      <T v="voiceL" style={{ marginTop: space.s }} testID="note-text">
        {line.text}
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.xs, marginRight: -10 }}>
        {canReply ? <ReplyButton onPress={() => onReply({ kind: 'line', dayId: line.dayId, key: target, text: line.text })} /> : null}
        <View style={{ flex: 1 }} />
        <IconButton icon={ThumbsUp} label="More like this" on={thumb === 'more'} onPress={() => void sendThumb('more')} testID="note-more" />
        <IconButton icon={ThumbsDown} label="Not this" on={thumb === 'less'} onPress={() => void sendThumb('less')} testID="note-less" />
      </View>
      {thumb === 'less' ? (
        why ? (
          <T v="voiceS" c="ink2" style={{ marginBottom: space.s }} testID="note-why-said">
            {why}
          </T>
        ) : (
          <View accessibilityLabel="What was off?" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.s }}>
            {REASONS.map((r) => (
              <Button key={r.reason} title={r.label} onPress={() => void sendWhy(r.reason)} testID={`note-why-${r.reason}`} />
            ))}
          </View>
        )
      ) : null}
    </>
  );
}

/** Nothing is drawn when Kaaga has nothing to say now. */
export function NoteCard({ buddy, canReply, onReply }: { buddy: BuddyToday | undefined; canReply: boolean; onReply: (about: About) => void }) {
  const { c } = useTheme();
  if (!buddy?.enabled || buddy.paused) return null;
  const ask = buddy.asks?.[0];
  const line = !ask && buddy.line && !buddy.line.fallback ? buddy.line : null;
  if (!ask && !line) return null;
  const name = buddyName(buddy.name);
  return (
    <View testID="note" style={{ backgroundColor: c.tint, borderRadius: radius.card, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 8, marginTop: space.m }}>
      {ask ? <AskCard ask={ask} name={name} canReply={canReply} onReply={onReply} /> : line ? <LineCard line={line} name={name} canReply={canReply} onReply={onReply} /> : null}
    </View>
  );
}
