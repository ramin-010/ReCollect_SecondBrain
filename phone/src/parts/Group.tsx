// Controls sit in groups; content sits on the page. (Settings, Look and You are made of groups;
// Home, Library and the conversation are not.) One row shape for every control: its name at the
// left, one thing at the right, and one line that says what it does only where the name does not.
import { ChevronRight } from 'lucide-react-native';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space, useTheme } from '../theme';
import { Press, Switch, T, type IconType, type Ink } from './base';

const PAD = 16;

/** A set of rows on one sheet, a hairline between them. `title` names it, `foot` explains it. */
export function Group({ title, foot, children, style, testID }: { title?: string; foot?: string; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  if (!rows.length) return null;
  return (
    <View style={[{ marginTop: space.l }, style]} testID={testID}>
      {title ? (
        <T v="section" c="ink3" accessibilityRole="header" style={{ marginLeft: PAD, marginBottom: 8 }}>
          {title}
        </T>
      ) : null}
      <View style={{ backgroundColor: c.group, borderRadius: radius.group, overflow: 'hidden' }}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i ? <View style={{ height: 1, marginLeft: PAD, backgroundColor: c.line }} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {foot ? (
        <T v="meta" c="ink3" style={{ marginHorizontal: PAD, marginTop: 8 }}>
          {foot}
        </T>
      ) : null}
    </View>
  );
}

interface RowProps {
  title: string;
  hint?: string;
  hintInk?: Ink;
  hintID?: string;
  /** Said at the right, quietly: the row's present state. */
  value?: string;
  valueInk?: Ink;
  /** Something other than words at the right. */
  right?: ReactNode;
  icon?: IconType;
  ink?: Ink;
  /** The row opens something. */
  opens?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  label?: string;
  testID?: string;
  titleID?: string;
}

export function GroupRow({ title, hint, hintInk = 'ink3', hintID, value, valueInk = 'ink3', right, icon: Icon, ink = 'ink1', opens, onPress, disabled, label, testID, titleID }: RowProps) {
  const { c } = useTheme();
  const inside = (
    <>
      {Icon ? <Icon size={20} color={ink === 'danger' ? c.danger : c.ink2} strokeWidth={1.75} /> : null}
      <View style={{ flex: 1 }}>
        <T v="row" c={ink} testID={titleID}>
          {title}
        </T>
        {hint ? (
          <T v="meta" c={hintInk} style={{ marginTop: space.hair }} testID={hintID}>
            {hint}
          </T>
        ) : null}
      </View>
      {value ? (
        <T v="body" c={valueInk} numberOfLines={1} style={{ maxWidth: '55%' }}>
          {value}
        </T>
      ) : null}
      {right}
      {opens ? <ChevronRight size={18} color={c.icon} strokeWidth={2} style={{ marginRight: -4 }} /> : null}
    </>
  );
  const shape: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: hint ? 64 : 52, paddingHorizontal: PAD, paddingVertical: 10 };
  if (!onPress)
    return (
      <View style={shape} testID={testID}>
        {inside}
      </View>
    );
  return (
    <Press label={label ?? [title, value, hint].filter(Boolean).join('. ')} onPress={onPress} disabled={disabled} testID={testID} style={shape}>
      {inside}
    </Press>
  );
}

/** A row that is on or off. */
export function SwitchRow({ title, hint, hintID, on, onChange, testID }: { title: string; hint?: string; hintID?: string; on: boolean; onChange: (next: boolean) => void; testID?: string }) {
  return <GroupRow title={title} hint={hint} hintID={hintID} right={<Switch on={on} label={title} onChange={onChange} testID={testID} />} />;
}

/** A row whose control needs the whole width, under its name. */
export function BlockRow({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 14, paddingBottom: PAD, gap: 10 }}>
      {title ? <T v="row">{title}</T> : null}
      {children}
    </View>
  );
}
