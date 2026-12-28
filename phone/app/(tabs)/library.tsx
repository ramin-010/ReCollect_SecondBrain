// Library.
// Its one job: find a note (by its title or by words inside it) and open it; start the reviews
// due today; start a new note. No folders, trash or sharing here in 1.0.
// A row shows what the note is: its title and its own first words, never a thumbnail.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Plus, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, type DocHit, type DocListItem } from '@/api';
import { useDay } from '@/data/day';
import { keys, onOpen } from '@/data/query';
import { agoWords } from '@/logic/words';
import { Button, Field, IconButton, Label, Press, Skeleton, T } from '@/parts/base';
import { Failed, Screen, Stale, TabBarTitle } from '@/parts/Screen';
import { Sheet } from '@/parts/Sheet';
import { toast } from '@/parts/Toast';
import { fonts, radius, space, useTheme } from '@/theme';

const RECENT = 30;

/** The snippet with the found words set in the semibold. */
function Marked({ text, marks }: { text: string; marks: Array<[number, number]> }) {
  if (!marks.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  marks.forEach(([from, to], i) => {
    if (from > at) out.push(text.slice(at, from));
    out.push(
      <Text key={i} style={{ fontFamily: fonts.sansSemi }}>
        {text.slice(from, to)}
      </Text>,
    );
    at = to;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

function NoteRow({ title, line, meta, onPress, testID }: { title: string; line?: React.ReactNode; meta: string; onPress: () => void; testID: string }) {
  return (
    <Press label={`${title}. ${meta}`} onPress={onPress} testID={testID} style={{ minHeight: 58, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: radius.row }}>
      <T v="row" numberOfLines={1}>
        {title}
      </T>
      {line ? (
        <T v="meta" c="ink2" numberOfLines={2} style={{ marginTop: space.hair }}>
          {line}
        </T>
      ) : null}
      <T v="meta" c="ink3" numberOfLines={1} style={{ marginTop: space.hair }}>
        {meta}
      </T>
    </Press>
  );
}

export default function Library() {
  const { c } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [making, setMaking] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);

  // The search follows the typing a quarter of a second behind.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const docs = useQuery({ queryKey: keys.docs, queryFn: api.docs, ...onOpen });
  const previews = useQuery({ queryKey: keys.previews, queryFn: api.docPreviews, staleTime: 5 * 60_000 });
  const found = useQuery({ queryKey: keys.search(q), queryFn: ({ signal }) => api.searchDocs(q, signal), enabled: q.length >= 2, placeholderData: keepPreviousData });
  const day = useDay();

  const due = day.rows.filter((r) => r.kind === 'review' && !r.done);
  // Nothing is listed twice: a note that is due today stands under Due today only.
  const dueDocs = useMemo(() => new Set(due.map((r) => r.docId).filter(Boolean)), [due]);
  const recent = useMemo(() => (docs.data ?? []).filter((d) => !d.trashedAt && !dueDocs.has(d._id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [docs.data, dueDocs]);
  const searching = q.length >= 2;

  const open = (d: { _id: string; title: string }) => router.push({ pathname: '/doc/[id]', params: { id: d._id, title: d.title || 'Untitled' } });
  const firstWords = (d: DocListItem) => previews.data?.[d._id]?.find((b) => b.text.trim() && b.text.trim() !== d.title.trim())?.text;
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const made = await api.createDoc(title.trim() || 'Untitled');
      setMaking(false);
      setTitle('');
      void qc.invalidateQueries({ queryKey: keys.docs });
      open({ _id: made._id, title: title.trim() || 'Untitled' });
    } catch {
      toast.fail('The note wasn’t made. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => {
    setPulling(true);
    await Promise.all([docs.refetch(), previews.refetch(), day.refetch()]);
    setPulling(false);
  };

  return (
    <Screen>
      <TabBarTitle title="Library" right={<IconButton icon={Plus} label="New note" ink="ink1" size={22} onPress={() => setMaking(true)} testID="lib-new" />} />
      <View style={{ paddingHorizontal: space.gutter, paddingBottom: space.s }}>
        <Field
          icon={Search}
          value={typed}
          onChangeText={setTyped}
          placeholder="Search your notes"
          accessibilityLabel="Search your notes, by title or by words inside"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          testID="lib-search"
          right={typed ? <IconButton icon={X} label="Clear the search" onPress={() => setTyped('')} testID="lib-clear" /> : undefined}
        />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.l }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void refresh()} tintColor={c.icon} colors={[c.accentFill]} progressBackgroundColor={c.surface} />}
      >
        {searching ? (
          found.isPending ? (
            <View style={{ gap: 14, marginTop: space.m }}>
              <Skeleton height={40} />
              <Skeleton height={40} />
            </View>
          ) : found.isError ? (
            <Failed what="The search" onRetry={() => void found.refetch()} busy={found.isFetching} />
          ) : (found.data ?? []).length === 0 ? (
            <T v="body" c="ink2" style={{ marginTop: space.m }} testID="lib-none">
              Nothing found for “{q}”. Search looks in titles and in the words of your notes.
            </T>
          ) : (
            <View testID="lib-found" style={{ marginTop: space.xs }}>
              {(found.data ?? []).map((h: DocHit) => (
                <NoteRow key={h._id} title={h.title || 'Untitled'} line={h.snippet ? <Marked text={h.snippet} marks={h.marks} /> : undefined} meta={`${h.path.length ? `${h.path.join(' › ')} · ` : ''}Edited ${agoWords(h.updatedAt)}`} onPress={() => open(h)} testID="lib-hit" />
              ))}
            </View>
          )
        ) : (
          <>
            {docs.isError && docs.data ? <Stale at={docs.dataUpdatedAt} onRetry={() => void refresh()} busy={docs.isFetching} /> : null}
            {due.length ? (
              <>
                <Label style={{ marginTop: space.s }}>Due today</Label>
                <View testID="lib-due">
                  {due.map((r) => (
                    <NoteRow key={r.key} title={r.title} meta={`${r.meta}${r.minutes ? ` · ${r.minutes} min` : ''}`} onPress={() => (r.docId ? open({ _id: r.docId, title: r.title }) : toast.say('This review has no note to open. Tick it on Today.'))} testID="lib-due-row" />
                  ))}
                </View>
              </>
            ) : null}
            {docs.isPending ? (
              <View style={{ gap: 14, marginTop: space.l }}>
                <Skeleton height={16} width="30%" />
                <Skeleton height={40} />
                <Skeleton height={40} />
              </View>
            ) : docs.isError && !docs.data ? (
              <Failed what="Your notes" onRetry={() => void refresh()} busy={docs.isFetching} />
            ) : recent.length === 0 ? (
              <View style={{ marginTop: space.l, gap: space.m, alignItems: 'flex-start' }} testID="lib-empty">
                <T v="body" c="ink2">
                  No notes yet. A note you start here, or one your AI writes for you, is kept in this list.
                </T>
                <Button kind="main" title="Start a note" onPress={() => setMaking(true)} testID="lib-start" />
              </View>
            ) : (
              <>
                <Label style={due.length ? undefined : { marginTop: space.s }}>Recent</Label>
                <View testID="lib-recent">
                  {recent.slice(0, RECENT).map((d) => (
                    <NoteRow key={d._id} title={d.title || 'Untitled'} line={firstWords(d)} meta={`Edited ${agoWords(d.updatedAt)}`} onPress={() => open(d)} testID="lib-row" />
                  ))}
                </View>
                {recent.length > RECENT ? (
                  <T v="meta" c="ink3" style={{ marginTop: space.m }}>
                    The {RECENT} newest of {recent.length}. Search finds the rest.
                  </T>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>

      <Sheet open={making} onClose={() => setMaking(false)} title="A new note">
        <Field value={title} onChangeText={setTitle} placeholder="Its title" accessibilityLabel="The note’s title" autoFocus returnKeyType="done" onSubmitEditing={() => void create()} maxLength={200} testID="lib-title" />
        <View style={{ marginTop: space.m }}>
          <Button kind="main" wide busy={busy} title="Start writing" onPress={() => void create()} testID="lib-create" />
        </View>
      </Sheet>
    </Screen>
  );
}
