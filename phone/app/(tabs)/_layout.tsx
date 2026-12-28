// The tabs. In the home screen's 'stream' form the conversation lives on Home, so Kaaga has no tab.
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { usePrefs } from '@/data/prefs';
import { TabBar } from '@/parts/Tabs';
import { useTheme } from '@/theme';

export default function TabsLayout() {
  const { c } = useTheme();
  const { homeForm } = usePrefs();
  // Every tab is built once the first one is on screen, so going to one is showing it, not making it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 700);
    return () => clearTimeout(t);
  }, []);
  const hidden = homeForm === 'stream' ? ['kaaga'] : [];
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.ground }, animation: 'none', lazy: !ready }}
      tabBar={(props) => <TabBar state={props.state} navigateToTab={props.navigateToTab} hidden={hidden} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="kaaga" options={homeForm === 'stream' ? { href: null } : {}} />
      <Tabs.Screen name="library" />
      <Tabs.Screen name="you" />
    </Tabs>
  );
}
