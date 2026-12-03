import type { ReactElement, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type RefreshControlProps, type TextProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { palette } from '@nikl/tokens';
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
});
