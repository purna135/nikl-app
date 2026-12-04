import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { router, type Href } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type DimensionValue,
  type RefreshControlProps,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { palette } from '@nikl/tokens';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Screen wrapper: safe area, theme background, scrollable content (optionally pull-to-refresh). */
export function Screen({
  children,
  scroll = true,
  refreshControl,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const t = useNiklTheme();
  const content = <View style={styles.content}>{children}</View>;
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} refreshControl={refreshControl}>
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

type Variant = 'title' | 'heading' | 'body' | 'muted' | 'small' | 'wordmark';

export function T({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  const t = useNiklTheme();
  const v = {
    wordmark: { fontSize: 28, fontWeight: '800', letterSpacing: -1, color: t.ink },
    title: { fontSize: fontSize.display, fontWeight: '700', letterSpacing: -0.6, color: t.ink },
    heading: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3, color: t.ink },
    body: { fontSize: fontSize.md + 1, color: t.ink },
    muted: { fontSize: fontSize.md, color: t.muted },
    small: { fontSize: fontSize.sm, color: t.muted },
  } as const;
  // A screen's big title is a header for screen readers.
  return <Text accessibilityRole={variant === 'title' ? 'header' : undefined} {...props} style={[v[variant], style]} />;
}

/** "Nikl" with the pink dot. */
export function Wordmark() {
  const t = useNiklTheme();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Nikl">
      <T variant="wordmark">Nikl</T>
      <View style={[styles.dot, { backgroundColor: t.accent }]} />
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  /** `danger`: red, for actions that can't be undone (white text passes contrast in light and dark). */
  kind?: 'primary' | 'secondary' | 'dark' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}) {
  const t = useNiklTheme();
  const bg = kind === 'primary' ? t.accent : kind === 'dark' ? t.ink : kind === 'danger' ? palette.light.like : t.surface2;
  const fg = kind === 'primary' || kind === 'danger' ? t.onAccent : kind === 'dark' ? t.app : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

/** Dashed placeholder for empty lists and features that arrive in later weeks, with an optional action. */
export function EmptyState({
  emoji,
  title,
  body,
  action,
}: {
  emoji: string;
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
}) {
  const t = useNiklTheme();
  return (
    <View style={[styles.empty, { borderColor: t.line }]}>
      <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">
        {emoji}
      </Text>
      <T variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="muted" style={{ textAlign: 'center' }}>
        {body}
      </T>
      {action && (
        <View style={styles.emptyAction}>
          <Button label={action.label} onPress={action.onPress} kind="secondary" />
        </View>
      )}
    </View>
  );
}

/** Back to the screen before, or to `fallback` when there is none (the screen was opened from a link). */
export function goBack(fallback: Href = '/') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/**
 * A 44 pt round button with just an icon (back, close, settings, more). `label` is what screen
 * readers say. `filled` sits on a soft grey circle, for buttons over busy screens. Pass `on` for
 * toggles (save): it is read out as on or off.
 */
export function IconAction({
  icon,
  label,
  hint,
  onPress,
  filled = false,
  color,
  size = 24,
  disabled,
  on,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  filled?: boolean;
  color?: string;
  size?: number;
  disabled?: boolean;
  on?: boolean;
}) {
  const t = useNiklTheme();
  const toggle = on !== undefined;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole={toggle ? 'togglebutton' : 'button'}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={toggle || disabled ? { checked: toggle ? on : undefined, disabled: Boolean(disabled) } : undefined}
      style={({ pressed }) => [
        styles.iconAction,
        { backgroundColor: filled || pressed ? t.surface2 : 'transparent', opacity: disabled ? 0.4 : pressed && filled ? 0.75 : 1 },
      ]}>
      <Icon name={icon} size={size} color={color ?? t.ink} />
    </Pressable>
  );
}

/**
 * The top of a pushed screen: back (or close), the title with an optional line under it, and
 * buttons on the right. Screens share it so headers look and behave the same.
 * `onBack` defaults to going back (or Home); pass null for no back button.
 */
export function TopBar({
  title,
  sub,
  titleExtra,
  spokenTitle,
  onBack,
  back = 'back',
  backLabel,
  right,
}: {
  title: string;
  sub?: string | null;
  /** Shown right after the title, e.g. a verified tick. */
  titleExtra?: ReactNode;
  /** What screen readers say for the title, when it differs from what's shown. */
  spokenTitle?: string;
  onBack?: (() => void) | null;
  back?: 'back' | 'close';
  backLabel?: string;
  right?: ReactNode;
}) {
  const t = useNiklTheme();
  return (
    <View style={styles.topBar}>
      {onBack !== null && (
        <IconAction
          icon={back === 'close' ? ICONS.close : ICONS.back}
          size={back === 'close' ? 24 : 26}
          label={backLabel ?? (back === 'close' ? 'Close' : 'Go back')}
          onPress={onBack ?? (() => goBack())}
        />
      )}
      <View
        style={[styles.topTitleBox, onBack === null && styles.topTitleAlone]}
        accessible
        accessibilityRole="header"
        accessibilityLabel={spokenTitle ?? (sub ? `${title}, ${sub}` : title)}>
        <View style={styles.topTitleRow}>
          <Text style={[styles.topTitle, { color: t.ink }]} numberOfLines={1}>
            {title}
          </Text>
          {titleExtra}
        </View>
        {sub ? (
          <Text style={[styles.topSub, { color: t.muted }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.topRight}>{right}</View> : null}
    </View>
  );
}

/**
 * A pushed screen with a TopBar and scrolling content (Settings and its pages, and other simple
 * screens). Takes the TopBar's props.
 */
export function Page({
  children,
  refreshControl,
  ...bar
}: Parameters<typeof TopBar>[0] & { children: ReactNode; refreshControl?: ReactElement<RefreshControlProps> }) {
  const t = useNiklTheme();
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar {...bar} />
      <ScrollView contentContainerStyle={styles.page} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A small grey heading above a group of rows or a part of a list ("Notifications", "Today"). */
export function SectionLabel({ children, style }: { children: string; style?: StyleProp<ViewStyle> }) {
  const t = useNiklTheme();
  return (
    <View style={style}>
      <Text style={[styles.sectionLabel, { color: t.muted }]} accessibilityRole="header">
        {children}
      </Text>
    </View>
  );
}

/**
 * Settings-style rows on one soft card, with thin lines between them.
 * `title` goes above the card, `note` below it.
 */
export function ListGroup({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  const t = useNiklTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.group}>
      {title ? <SectionLabel style={styles.groupSide}>{title}</SectionLabel> : null}
      <View style={[styles.groupCard, { backgroundColor: t.surface2 }]}>
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 && <View style={[styles.groupLine, { backgroundColor: t.line }]} />}
            {row}
          </Fragment>
        ))}
      </View>
      {note ? <Text style={[styles.groupNote, { color: t.muted }]}>{note}</Text> : null}
    </View>
  );
}

/**
 * One row in a ListGroup: an icon, a title, an optional line under it and a chevron when it
 * opens something. `right` replaces the chevron (a count, a button). `danger` is for delete.
 */
export function ListRow({
  icon,
  title,
  sub,
  onPress,
  right,
  danger,
  busy,
  role = 'button',
  hint,
  spoken,
}: {
  icon?: IconName;
  title: string;
  sub?: string | null;
  onPress?: () => void;
  right?: ReactNode;
  danger?: boolean;
  busy?: boolean;
  role?: 'button' | 'link';
  hint?: string;
  /** What screen readers say, when it differs from the title and the line under it. */
  spoken?: string;
}) {
  const t = useNiklTheme();
  const color = danger ? t.like : t.ink;
  let side: ReactNode = null;
  if (busy) side = <ActivityIndicator color={t.muted} />;
  else if (right !== undefined) side = right;
  else if (onPress) side = <Icon name={ICONS.chevron} size={18} color={t.muted} />;
  const inner = (
    <>
      {icon ? <Icon name={icon} size={22} color={color} /> : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      {side}
    </>
  );
  const label = spoken ?? (sub ? `${title}. ${sub}` : title);
  if (!onPress) {
    return (
      <View style={styles.listRow} accessible accessibilityLabel={label}>
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={busy ? { busy: true, disabled: true } : undefined}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: t.line }]}>
      {inner}
    </Pressable>
  );
}

/** A ListRow with an on/off switch. The whole row can be tapped. */
export function SwitchRow({
  icon,
  title,
  sub,
  on,
  onChange,
}: {
  icon?: IconName;
  title: string;
  sub?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={sub}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: t.line }]}>
      {icon ? <Icon name={icon} size={22} /> : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: t.ink }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      <View style={styles.noTouch} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Switch
          value={on}
          trackColor={{ false: t.line, true: t.accent }}
          thumbColor={Platform.OS === 'android' ? t.surface : undefined}
          ios_backgroundColor={t.line}
        />
      </View>
    </Pressable>
  );
}

/** A soft grey block that stands in for something while it loads. */
export function Skeleton({
  width = '100%',
  height,
  round = false,
  style,
}: {
  width?: DimensionValue;
  height: number;
  round?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useNiklTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: round ? height / 2 : radius.sm, backgroundColor: t.surface2 }, style]}
    />
  );
}

const ROW_ICON = 22;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { flex: 1, padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, marginLeft: 3, marginTop: 10 },
  button: { minHeight: touchTarget + 4, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  buttonText: { fontSize: fontSize.lg, fontWeight: '600' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.lg, padding: space.xl, gap: space.sm, alignItems: 'center' },
  emoji: { fontSize: 34 },
  emptyAction: { alignSelf: 'stretch', marginTop: space.sm },
  iconAction: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs, minHeight: touchTarget + 12 },
  topTitleBox: { flex: 1, minWidth: 0, paddingHorizontal: space.xs },
  topTitleAlone: { paddingHorizontal: space.sm },
  topTitleRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  topTitle: { fontSize: fontSize.lg + 2, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  topSub: { fontSize: fontSize.sm },
  topRight: { flexDirection: 'row', alignItems: 'center' },
  page: { flexGrow: 1, padding: space.lg, paddingTop: space.sm, gap: space.xl, paddingBottom: space.xxl },
  sectionLabel: { fontSize: fontSize.sm, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  group: { gap: space.sm },
  groupSide: { paddingHorizontal: space.xs },
  groupCard: { borderRadius: radius.lg, overflow: 'hidden' },
  groupLine: { height: StyleSheet.hairlineWidth, marginLeft: space.md * 2 + ROW_ICON },
  groupNote: { fontSize: fontSize.sm, lineHeight: 18, paddingHorizontal: space.xs },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2, minHeight: touchTarget + 8 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: fontSize.md + 1, fontWeight: '500' },
  rowSub: { fontSize: fontSize.sm, lineHeight: 17 },
  noTouch: { pointerEvents: 'none' },
});
