// Settings. Every row either acts or tells him something he came here for. In the order he is
// likely to want it: Kaaga itself, what may reach him, this phone, where it hears him, help, sign out.
// Look is a page of its own, reached from You (listed once).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { TEST_BUILD, api, type BuddySettings, type YouData } from '@/api';
import { setPref, usePrefs } from '@/data/prefs';
import { keys } from '@/data/query';
import { useSession, useUser } from '@/data/session';
import { KaagaDevice } from '@/device';
import { DiagnosticsRow, PhoneRows } from '@/device/PhoneRows';
import { SOURCE_WORDS, agoWords, buddyName } from '@/logic/words';
import { Button, Segments, Skeleton, T, webNoOutline } from '@/parts/base';
import { BlockRow, Group, GroupRow, SwitchRow } from '@/parts/Group';
import { Initial } from '@/parts/Initial';
import { BackBar, Screen } from '@/parts/Screen';
import { Sheet } from '@/parts/Sheet';
import { toast } from '@/parts/Toast';
import { radius, space, type, useTheme } from '@/theme';

const NOT_SAVED = 'That didn’t save. Check the connection and try again.';

export default function Settings() {
  const { c } = useTheme();
  const qc = useQueryClient();
  const user = useUser();
  const { signOut } = useSession();
  const { homeForm } = usePrefs();
  const you = useQuery({ queryKey: keys.you, queryFn: api.you });
  const usage = useQuery({ queryKey: keys.aiUsage, queryFn: api.aiUsage, staleTime: 60_000 });
  const settings = you.data?.settings;
  const name = buddyName(settings?.name);

  const [typedName, setTypedName] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [writing, setWriting] = useState(false);
  const [sending, setSending] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setTypedName(null);
  }, [settings?.name]);

  const patch = async (change: Partial<Pick<BuddySettings, 'name' | 'tone' | 'asksOn' | 'paused'>>) => {
    const before = qc.getQueryData<YouData>(keys.you);
    qc.setQueryData<YouData>(keys.you, (d) => (d ? { ...d, settings: { ...d.settings, ...change } } : d));
    try {
      const next = await api.updateBuddySettings(change);
      qc.setQueryData<YouData>(keys.you, (d) => (d ? { ...d, settings: { ...d.settings, ...next } } : d));
      void qc.invalidateQueries({ queryKey: keys.buddyToday });
    } catch {
      qc.setQueryData(keys.you, before);
      toast.fail(NOT_SAVED);
    }
  };
  const saveName = () => {
    if (typedName === null) return;
    const next = typedName.trim().slice(0, 40);
    if (next === (settings?.name ?? '')) return setTypedName(null);
    void patch({ name: next || null });
  };
  const send = async () => {
    const text = feedback.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await api.sendFeedback(text, 'phone-app/settings');
      setFeedback('');
      setWriting(false);
      toast.say('Sent. Thank you.');
    } catch {
      toast.fail('It wasn’t sent. Check the connection and try again.');
    } finally {
      setSending(false);
    }
  };
  const leave = async () => {
    setBusy(true);
    await KaagaDevice.disconnect();
    await signOut();
  };

  return (
    <Screen bottomInset>
      <BackBar title="Settings" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.m, paddingBottom: space.xl }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.m, paddingTop: space.s }}>
          <Initial name={user?.name ?? ''} size={52} />
          <View style={{ flex: 1 }}>
            <T v="head" testID="set-name">
              {user?.name}
            </T>
            <T v="meta" c="ink3" style={{ marginTop: space.hair }} testID="set-email">
              {user?.email}
            </T>
          </View>
        </View>

        {you.isPending ? (
          <Skeleton height={220} style={{ marginTop: space.l, borderRadius: radius.group }} />
        ) : !settings ? (
          <Group title="Kaaga">
            <GroupRow title="Kaaga’s settings could not load" hint="Check the connection" value="Try again" valueInk="accent" onPress={() => void you.refetch()} />
          </Group>
        ) : !settings.enabled ? (
          <Group title="Kaaga">
            <GroupRow title="Off for this account" hint="Turn it on in the web app, under You" testID="set-buddy-off" />
          </Group>
        ) : (
          <Group title="Kaaga">
            <GroupRow
              title="Name"
              right={
                <TextInput
                  value={typedName ?? settings.name ?? ''}
                  onChangeText={setTypedName}
                  onBlur={saveName}
                  onSubmitEditing={saveName}
                  placeholder="Kaaga"
                  placeholderTextColor={c.ink3}
                  selectionColor={c.accentFill}
                  accessibilityLabel="What you call it"
                  maxLength={40}
                  maxFontSizeMultiplier={1.4}
                  returnKeyType="done"
                  testID="set-buddy-name"
                  style={[type.body, { lineHeight: undefined, color: c.accent, textAlign: 'right', width: 180, height: 44, marginVertical: -10, padding: 0 }, webNoOutline]}
                />
              }
            />
            <BlockRow title="How it talks">
              <Segments
                label="How it talks"
                value={settings.tone}
                onChange={(tone) => void patch({ tone })}
                options={[
                  { value: 'candid', title: 'Candid' },
                  { value: 'gentle', title: 'Gentle' },
                  { value: 'bro', title: 'Like a mate' },
                ]}
              />
            </BlockRow>
            <SwitchRow title="Asks me questions" hint="At most two a day" on={settings.asksOn !== false} onChange={(asksOn) => void patch({ asksOn })} testID="set-asks" />
            <SwitchRow
              title="Thinks with AI"
              hintID="set-usage"
              hint={settings.paused ? 'Paused: it reads nothing, asks nothing and writes no notes' : usage.data ? `$${usage.data.spentUsd.toFixed(2)} of $${usage.data.capUsd.toFixed(0)} used this month` : 'It reads what you tell it and writes its notes'}
              on={!settings.paused}
              onChange={(on) => void patch({ paused: !on })}
              testID="set-ai"
            />
          </Group>
        )}

        <PhoneRows />

        {you.data?.sources?.length ? (
          <Group title={`Where ${name} hears you`} testID="set-sources">
            {you.data.sources.map((s) => (
              <GroupRow key={s.source} title={SOURCE_WORDS[s.source] ?? s.source} hint={s.silent ? 'Silent for over a week' : `${s.last ? `${agoWords(s.last).replace(/^./, (ch) => ch.toUpperCase())}` : 'Not heard yet'} · ${s.seen7} this week`} hintInk={s.silent ? 'attention' : 'ink3'} />
            ))}
          </Group>
        ) : null}

        <Group title="Help">
          <GroupRow title="Send feedback" opens onPress={() => setWriting(true)} testID="set-feedback-open" />
          <DiagnosticsRow />
        </Group>

        {TEST_BUILD ? (
          <Group title="Test build only">
            <BlockRow title="Where the conversation lives">
              <Segments
                label="Where the conversation lives"
                value={homeForm}
                onChange={(v) => setPref('homeForm', v)}
                options={[
                  { value: 'tab', title: 'Its own tab' },
                  { value: 'stream', title: 'On Home' },
                ]}
              />
            </BlockRow>
          </Group>
        ) : null}

        <Group>
          <GroupRow title="Sign out" ink="danger" onPress={() => setLeaving(true)} testID="set-signout" />
        </Group>
        {KaagaDevice.here ? null : (
          <T v="meta" c="ink3" style={{ marginTop: space.m, textAlign: 'center' }}>
            Kaaga {Constants.expoConfig?.version ?? ''}
          </T>
        )}
      </ScrollView>

      <Sheet open={writing} onClose={() => setWriting(false)} title="Send feedback">
        <View style={{ borderRadius: radius.field, backgroundColor: c.tint, paddingHorizontal: 14, paddingVertical: 4 }}>
          <TextInput
            value={feedback}
            onChangeText={setFeedback}
            placeholder="What works, what does not, what you miss"
            placeholderTextColor={c.ink3}
            selectionColor={c.accentFill}
            accessibilityLabel="Your feedback"
            autoFocus
            multiline
            maxLength={4000}
            maxFontSizeMultiplier={1.4}
            testID="set-feedback"
            style={[type.body, { color: c.ink1, minHeight: 120, textAlignVertical: 'top', paddingVertical: 10 }, webNoOutline]}
          />
        </View>
        <View style={{ marginTop: space.m }}>
          <Button kind="main" wide title="Send" busy={sending} disabled={!feedback.trim()} onPress={() => void send()} testID="set-feedback-send" />
        </View>
      </Sheet>

      <Sheet open={leaving} onClose={() => setLeaving(false)} title="Sign out?">
        <T v="body" c="ink2">
          Your notes and your day stay with Kaaga. What this phone kept of them is wiped from it.
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.m }}>
          <Button kind="main" title="Sign out" busy={busy} onPress={() => void leave()} testID="set-signout-yes" />
          <Button kind="quiet" title="Stay signed in" onPress={() => setLeaving(false)} testID="set-signout-no" />
        </View>
      </Sheet>
    </Screen>
  );
}
