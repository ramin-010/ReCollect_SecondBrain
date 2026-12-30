// A sheet from the bottom: a thing's detail and what can be done with it. Closed by its scrim,
// by Back, or by one of its own actions.
import { X } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { motion, radius, space, useStill, useTheme } from '../theme';
import { IconButton, Press, T, type IconType } from './base';
import { useBottomRoom } from './Screen';

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { c } = useTheme();
  const bottom = useBottomRoom();
  const still = useStill();
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!open) return;
    if (still) return y.setValue(1);
    y.setValue(0);
    Animated.timing(y, { toValue: 1, duration: motion.moment, easing: Easing.bezier(0.2, 0.9, 0.25, 1), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [open, y, still]);
  return (
    <Modal visible={open} transparent animationType={still ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.scrim }} />
        <Animated.View
          style={{
            maxHeight: '86%',
            backgroundColor: c.surface,
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            paddingBottom: bottom + space.s,
            transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.gutter, paddingRight: 8, paddingTop: space.m }}>
            <T v="head" accessibilityRole="header" style={{ flex: 1, paddingTop: 11, paddingRight: space.s }}>
              {title}
            </T>
            <IconButton icon={X} label="Close" onPress={onClose} testID="sheet-close" />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s }}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** One thing a sheet can do: an icon in the text's ink and the words. A row of the sheet's own list. */
export function SheetAction({ icon: Icon, title, hint, onPress, danger, testID }: { icon: IconType; title: string; hint?: string; onPress: () => void; danger?: boolean; testID?: string }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} label={title} testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, marginHorizontal: -10, paddingHorizontal: 10, borderRadius: radius.row }}>
      <Icon size={20} color={danger ? c.danger : c.ink2} strokeWidth={1.75} />
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <T v="row" c={danger ? 'danger' : 'ink1'}>
          {title}
        </T>
        {hint ? (
          <T v="meta" c="ink3">
            {hint}
          </T>
        ) : null}
      </View>
    </Press>
  );
}
