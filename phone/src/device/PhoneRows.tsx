// Settings' rows that need the phone: this phone and its update, notifications, quiet hours, the
// widget, and what Android allows. Drawn only where the phone's parts are in the build.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { API_BASE, api } from '../api';
import { agoWords, clockWords } from '../logic/words';
import { Button, T } from '../parts/base';
import { Group, GroupRow, SwitchRow } from '../parts/Group';
import { toast } from '../parts/Toast';
import { space } from '../theme';
import { KaagaDevice, useDevice, useDoorEvents, type DeviceState, type DoorEvent, type PermissionKind } from './index';

/** Gives this phone its own narrow code (it can read the day and answer questions, nothing else) and hands it to the phone's side. */
export async function connectThisPhone(): Promise<boolean> {
  try {
    const made = await api.makePhoneCode();
    KaagaDevice.connect(API_BASE, made.token);
    return true;
  } catch {
    toast.fail('It could not connect. Check the connection and try again.');
    return false;
  }
}

const minuteWords = (m: number) => {
  const d = new Date();
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return clockWords(d);
};

const UPDATE_FAILED: Record<string, string> = {
  offline: 'The server could not be reached.',
  download: 'The download stopped part way.',
  damaged: 'The file arrived damaged.',
  storage: 'There is not enough room on the phone.',
  conflict: 'Android refused it: another version is in the way.',
  incompatible: 'This version does not run on this phone.',
};

function UpdateRow({ d }: { d: DeviceState }) {
  const u = d.update;
  const checking = u.stage === 'checking';
  if (!u.available || !u.version)
    return <GroupRow title="Version" value={checking ? 'Checking…' : d.version} hint={checking || !u.checkedAt ? undefined : `Up to date · checked ${agoWords(u.checkedAt)}`} label={`Version ${d.version}. Check for a newer one`} disabled={checking} onPress={() => KaagaDevice.checkUpdate(API_BASE, true)} testID="phone-check" />;
  const mb = u.size ? ` · ${(u.size / 1_048_576).toFixed(0)} MB` : '';
  const moving = u.stage === 'downloading' || u.stage === 'installing';
  const hint = u.stage === 'downloading' ? `Downloading… ${u.progress}%` : u.stage === 'installing' ? 'Android is installing it…' : u.stage === 'failed' ? (UPDATE_FAILED[u.error ?? ''] ?? 'It did not install.') : !u.canInstall ? 'Android asks once to let Kaaga install its updates' : `You have ${d.version}${mb}`;
  return (
    <View>
      <GroupRow
        title={`Kaaga ${u.version} is ready`}
        hint={hint}
        hintInk={u.stage === 'failed' ? 'attention' : 'ink3'}
        right={
          moving ? null : !u.canInstall ? (
            <Button kind="main" title="Allow" onPress={KaagaDevice.allowInstalls} testID="phone-allow" />
          ) : (
            <Button kind="main" title={u.stage === 'failed' ? 'Try again' : 'Update'} onPress={KaagaDevice.startUpdate} testID="phone-update" />
          )
        }
      />
      {u.notes?.length ? (
        <View style={{ paddingHorizontal: space.m, paddingBottom: 14, gap: 4 }}>
          {u.notes.map((n) => (
            <T key={n} v="meta" c="ink2">
              {n}
            </T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const ALLOWS: Array<{ kind: PermissionKind; title: string; why: string }> = [
  { kind: 'notifications', title: 'Notifications', why: 'Needed for reminders, questions and an alarm’s Stop button' },
  { kind: 'fullScreenAlarm', title: 'Alarms over the lock screen', why: 'Needed to show Stop on the full screen' },
  { kind: 'exactAlarms', title: 'Alarms on the minute', why: 'Needed for reminders to ring exactly on time' },
  { kind: 'battery', title: 'Work while the phone rests', why: 'Held back now to save battery' },
  { kind: 'autoStart', title: 'Start after a restart', why: 'Some phones stop apps then. Check it once' },
  { kind: 'notificationAccess', title: 'Notification icons', why: 'Needed only for the live lock screen' },
];

const CANT_RING: Partial<Record<DeviceState['alarmMay'], string>> = {
  NOTIFICATIONS_OFF: 'Reminders cannot ring now: with Kaaga’s notifications off there would be nothing to stop them with.',
  ALARM_CHANNEL_OFF: 'Reminders cannot ring now: the Alarms notifications are off in Android’s settings for Kaaga.',
};

export function PhoneRows() {
  const d = useDevice();
  const [open, setOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const connected = d?.connected;
  useEffect(() => {
    if (connected !== undefined) KaagaDevice.checkUpdate(API_BASE, false);
  }, [connected]);
  useDoorEvents(
    useCallback((e: DoorEvent) => {
      if (e.kind !== 'diagnostics') return;
      if (e.text === 'sent') toast.say('Sent. Thank you.');
      else toast.fail('It wasn’t sent. Try again.');
    }, []),
  );
  if (!d) return null;
  const connect = async () => {
    setConnecting(true);
    await connectThisPhone();
    setConnecting(false);
  };
  const allows = ALLOWS.filter((a) => d.permissions[a.kind] && d.permissions[a.kind] !== 'not_asked' && (a.kind !== 'notificationAccess' || d.live || d.permissions.notificationAccess === 'ok'));
  // What needs him stands first; what is fine is one line that opens.
  const fix = allows.filter((a) => d.permissions[a.kind] === 'needed');
  const fine = allows.filter((a) => d.permissions[a.kind] !== 'needed');
  const allowRow = (a: (typeof ALLOWS)[number]) => {
    const st = d.permissions[a.kind];
    return <GroupRow key={a.kind} title={a.title} hint={st === 'ok' ? undefined : a.why} value={st === 'ok' ? 'On' : st === 'needed' ? 'Allow' : 'Check'} valueInk={st === 'ok' ? 'ink3' : 'accent'} onPress={() => KaagaDevice.openPermission(a.kind)} testID={`allow-${a.kind}`} />;
  };
  if (!d.connected)
    return (
      <Group title="This phone">
        <GroupRow title="Not connected" hint="Connect it for reminders that ring, questions you can answer, the widget and your lock screen" right={<Button kind="main" title="Connect" busy={connecting || d.busy} onPress={() => void connect()} testID="phone-connect" />} />
        <UpdateRow d={d} />
      </Group>
    );
  return (
    <>
      <Group title="Reminders and notifications" foot={CANT_RING[d.alarmMay]}>
        <SwitchRow title="Ring for my reminders" hint="For a minute, then once more" on={d.reminders} onChange={(on) => KaagaDevice.setSwitch('reminders', on)} testID="phone-reminders" />
        <SwitchRow title="Questions and notes" hint="At most two a day" on={d.notes} onChange={(on) => KaagaDevice.setSwitch('notes', on)} testID="phone-notes" />
        <SwitchRow title="Quiet hours" hint={d.quiet ? 'Only reminders come through' : undefined} on={d.quiet} onChange={(on) => KaagaDevice.setSwitch('quiet', on)} testID="phone-quiet" />
        {d.quiet ? <GroupRow title="From" value={minuteWords(d.quietFrom)} valueInk="accent" onPress={() => KaagaDevice.pickTime('from')} testID="phone-quiet-from" /> : null}
        {d.quiet ? <GroupRow title="Until" value={minuteWords(d.quietTo)} valueInk="accent" onPress={() => KaagaDevice.pickTime('to')} testID="phone-quiet-to" /> : null}
      </Group>

      <Group title="This phone">
        {fix.map(allowRow)}
        <GroupRow title="Your day here" value={d.busy ? 'Reading…' : 'Refresh'} valueInk={d.busy ? 'ink3' : 'accent'} hint={d.busy ? undefined : (d.failure ?? (d.okAt ? `Read ${agoWords(d.okAt)}` : 'Not read yet'))} hintInk={d.failure ? 'attention' : 'ink3'} disabled={d.busy} onPress={KaagaDevice.refresh} testID="phone-refresh" />
        {d.widgetPlaced ? <GroupRow title="Home screen widget" value="On" /> : d.widgetCanAdd ? <GroupRow title="Home screen widget" hint="The next thing to do" value="Add" valueInk="accent" onPress={KaagaDevice.addWidget} testID="phone-widget" /> : null}
        {fine.length ? <GroupRow title="Permissions" value={open ? 'Hide' : fix.length ? undefined : 'All set'} opens={!open} onPress={() => setOpen((o) => !o)} testID="phone-permissions" /> : null}
        {open ? fine.map(allowRow) : null}
        <UpdateRow d={d} />
      </Group>
    </>
  );
}

/** One row for Settings' help group: what this phone is, sent to the people who mend Kaaga. */
export function DiagnosticsRow() {
  const d = useDevice();
  if (!d?.connected) return null;
  return <GroupRow title="Send diagnostics" hint="This phone’s model, its Android and these settings. Nothing personal" onPress={KaagaDevice.sendDiagnostics} testID="phone-diagnostics" />;
}
