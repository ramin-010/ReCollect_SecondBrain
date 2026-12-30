// Look's part for the phone's own screens: how the lock screen and the home screen are now (each
// opens its own page), and what holds for both.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Press, Segments, T } from '../parts/base';
import { BlockRow, Group, GroupRow, SwitchRow } from '../parts/Group';
import { Sheet } from '../parts/Sheet';
import { radius, space } from '../theme';
import { KaagaDevice, useDevice, type PictureTheme } from './index';
import { connectThisPhone } from './PhoneRows';
import { LOOK_WIDTH, Picture, appliedDesign, pictureUrl } from './Picture';

export function ScreensRows() {
  const d = useDevice();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  if (!d) return null;
  if (!d.connected)
    return (
      <Group title="Wallpapers">
        <GroupRow title="Your day on your lock and home screens" hint="Connect this phone first" right={<Button kind="main" title="Connect" busy={d.busy} onPress={() => void connectThisPhone()} testID="screens-connect" />} />
      </Group>
    );
  const needAccess = d.live && !d.liveAllowed;
  const needSet = d.live && d.liveAllowed && !d.liveActive;
  return (
    <>
      <T v="section" c="ink3" accessibilityRole="header" style={{ marginLeft: space.m, marginTop: space.l, marginBottom: 8 }}>
        Wallpapers
      </T>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {(['lock', 'home'] as const).map((s) => {
          const title = s === 'lock' ? 'Lock screen' : 'Home screen';
          return (
            <Press key={s} label={`${title}. ${d[s] ? 'Kaaga’s picture' : 'Your own picture'}`} feedback="fade" onPress={() => router.push({ pathname: '/wallpaper', params: { screen: s } })} testID={`screens-${s}`} style={{ flex: 1, alignItems: 'center', paddingVertical: space.s, borderRadius: radius.card }}>
              <Picture url={pictureUrl(d, s, appliedDesign(d, s), LOOK_WIDTH)} height={264} dim={!d[s]} label={title} />
              <T v="row" style={{ marginTop: 10 }}>
                {title}
              </T>
              <T v="meta" c={d[s] ? 'ink3' : 'accent'}>
                {d[s] ? 'Change' : 'Off · try one'}
              </T>
            </Press>
          );
        })}
      </View>
      {d.lock || d.home ? (
        <Group>
          <BlockRow title="Their colours">
            <Segments<PictureTheme>
              label="The pictures’ colours"
              prefix="pictures"
              value={d.theme}
              onChange={KaagaDevice.setPictureTheme}
              options={[
                { value: 'light', title: 'Light' },
                { value: 'dark', title: 'Dark' },
                { value: 'system', title: 'Automatic' },
              ]}
            />
          </BlockRow>
          <SwitchRow title="Hide personal details" hint="Names and titles stay off both screens" on={d.hideTitles} onChange={(on) => KaagaDevice.setSwitch('hideTitles', on)} testID="screens-hide" />
          {d.lock ? <SwitchRow title="Notification icons" hint={needAccess ? 'Step 1 of 2: let Kaaga see which apps have some' : needSet ? 'Step 2 of 2: set the live wallpaper' : 'Under the words on the lock screen'} on={d.live} onChange={(on) => (on && !d.liveAllowed ? setAsking(true) : KaagaDevice.setSwitch('live', on))} testID="screens-live" /> : null}
          {d.lock && needAccess ? <GroupRow title="Allow notification access" ink="accent" onPress={() => setAsking(true)} /> : d.lock && needSet ? <GroupRow title="Set the live wallpaper" ink="accent" onPress={KaagaDevice.openLivePicker} /> : null}
        </Group>
      ) : null}

      <Sheet open={asking} onClose={() => setAsking(false)} title="Notification access">
        <T v="body" c="ink2">
          To draw their icons, Android has to let Kaaga see your notifications. Its next screen says the app could read them all.
        </T>
        <T v="body" c="ink2" style={{ marginTop: space.s }}>
          Kaaga keeps only which apps have some waiting and how many, on this phone. It never keeps what they say or who sent them, and sends nothing anywhere.
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: space.m }}>
          <Button
            kind="main"
            title="Continue"
            onPress={() => {
              setAsking(false);
              if (d.live) KaagaDevice.openPermission('notificationAccess');
              else KaagaDevice.setSwitch('live', true);
            }}
          />
          <Button kind="quiet" title="Not now" onPress={() => setAsking(false)} />
        </View>
      </Sheet>
    </>
  );
}
