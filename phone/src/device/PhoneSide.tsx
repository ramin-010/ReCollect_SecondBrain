// What the phone's side needs from the app while it is open, mounted once while signed in:
// it says that the app is up (a sounding alarm then goes silent), shows an alarm that waits for
// Stop or Snooze, puts text shared from another app into the conversation's field, reads the day
// again when the phone's side did, and once offers to put the day on this phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { keys } from '../data/query';
import { Button, T } from '../parts/base';
import { Sheet } from '../parts/Sheet';
import { space, useTheme } from '../theme';
import { KaagaDevice, useDevice, useDoorEvents, type DoorEvent } from './index';
import { connectThisPhone } from './PhoneRows';

const ASKED = 'kaaga:kept:phone-asked';

export function PhoneSide() {
  const { c } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const d = useDevice();
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [put, setPut] = useState<string | null>(null);

  const share = useCallback(() => {
    const text = KaagaDevice.takeShared();
    if (text) router.push({ pathname: '/kaaga', params: { q: text } });
  }, [router]);

  useEffect(() => {
    KaagaDevice.opened();
    share();
  }, [share]);
  // The widget wears the app's look.
  useEffect(() => KaagaDevice.setBars(c.ground), [c.ground]);
  useDoorEvents(
    useCallback(
      (e: DoorEvent) => {
        if (e.kind === 'shared') share();
      },
      [share],
    ),
  );
  const okAt = d?.okAt ?? 0;
  useEffect(() => {
    if (okAt) for (const k of [keys.reminders, keys.buddyToday]) void qc.invalidateQueries({ queryKey: k });
  }, [okAt, qc]);

  // The next alarm shows its sheet, whatever was closed before.
  const waiting = d?.alarm?.id;
  useEffect(() => {
    if (!waiting) setPut(null);
  }, [waiting]);

  // Asked once for each sign-in on this phone (the answer is wiped with the rest at sign-out).
  const here = d !== null;
  const connected = d?.connected ?? false;
  useEffect(() => {
    if (!here || connected) return;
    let alive = true;
    void AsyncStorage.getItem(ASKED).then((said) => alive && !said && setOffer(true));
    return () => {
      alive = false;
    };
  }, [here, connected]);
  const answer = async (yes: boolean) => {
    if (yes) {
      setBusy(true);
      const ok = await connectThisPhone();
      setBusy(false);
      if (!ok) return;
    }
    setOffer(false);
    await AsyncStorage.setItem(ASKED, '1').catch(() => undefined);
  };

  if (!d) return null;
  // Closing the sheet is not an answer: the notification waits, and a second ring still comes. Only Stop and Again answer.
  const alarm = d.alarm && (d.alarm.sounding || d.alarm.id !== put) ? d.alarm : null;
  return (
    <>
      <Sheet open={!!alarm} onClose={() => (alarm?.sounding ? KaagaDevice.opened() : null, setPut(d.alarm?.id ?? null))} title={alarm?.text || 'You have a reminder'}>
        <T v="meta" c="ink3" style={{ marginBottom: space.m }}>
          {alarm?.sounding ? 'Ringing' : 'It rang and is silent now'}
        </T>
        <View style={{ gap: 10 }}>
          <Button kind="main" big wide title="Stop" onPress={() => KaagaDevice.answerAlarm(false)} testID="alarm-stop" />
          <Button big wide title="Again in 10 minutes" onPress={() => KaagaDevice.answerAlarm(true)} testID="alarm-snooze" />
        </View>
      </Sheet>
      <Sheet open={offer && !alarm} onClose={() => void answer(false)} title="Put your day on this phone?">
        <T v="body" c="ink2">
          Your reminders then ring here, Kaaga’s questions come as notifications you can answer, and your lock screen can show your day.
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.m }}>
          <Button kind="main" title="Yes, connect it" busy={busy} onPress={() => void answer(true)} testID="offer-yes" />
          <Button kind="quiet" title="Not now" onPress={() => void answer(false)} testID="offer-no" />
        </View>
        <T v="meta" c="ink3" style={{ marginTop: space.m }}>
          You can change it any time in Settings › This phone.
        </T>
      </Sheet>
    </>
  );
}
