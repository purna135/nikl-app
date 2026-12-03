import type { ReactElement, ReactNode } from 'react';
import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/**
 * Opens one of the club tool screens by address ("/organize/…"). Typed routes only learn new
 * screens when the dev server runs, so these addresses are passed as plain strings.
 */
export function openOrganize(path: string) {
  router.push(path as Href);
}

/** Back to the screen before, or to the You tab (where the club lives) when there is none. */
export function goBackToYou() {
  if (router.canGoBack()) router.back();
  else router.replace('/profile');
}

/** A club tool screen: ← back, a title with the club's name under it, and scrolling content. */
export function OrganizeScreen({
  title,
  sub,
  children,
  refreshControl,
}: {
  title: string;
  sub?: string | null;
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const t = useNiklTheme();
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={goBackToYou}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.back, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.backGlyph, { color: t.ink }]}>←</Text>
        </Pressable>
        <View style={styles.titleBox} accessible accessibilityRole="header" accessibilityLabel={sub ? `${title}, ${sub}` : title}>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={1}>
            {title}
          </Text>
          {sub ? (
            <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} refreshControl={refreshControl} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export type PillTone = 'muted' | 'warn' | 'good' | 'bad';

/** A small status label ("Draft", "Live", "Ready to pay out"). */
export function Pill({ tone, children }: { tone: PillTone; children: string }) {
  const t = useNiklTheme();
  const color = tone === 'good' ? t.good : tone === 'warn' ? t.warn : tone === 'bad' ? t.like : t.muted;
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={[styles.pillText, { color }]}>{children}</Text>
    </View>
  );
}

/** A calm notice box (waiting for approval, changes needed). */
export function Notice({ tone, title, children }: { tone: PillTone; title?: string; children: string }) {
  const t = useNiklTheme();
  const color = tone === 'good' ? t.good : tone === 'warn' ? t.warn : tone === 'bad' ? t.like : t.muted;
  return (
    <View style={[styles.notice, { backgroundColor: t.surface2, borderLeftColor: color }]} accessible accessibilityLabel={title ? `${title}. ${children}` : children}>
      {title ? <Text style={[styles.noticeTitle, { color: t.ink }]}>{title}</Text> : null}
      <Text style={[styles.noticeBody, { color: t.ink }]}>{children}</Text>
    </View>
  );
}

export const organizeStyles = StyleSheet.create({
  section: { gap: space.sm },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: '700' },
  hint: { fontSize: fontSize.sm, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget + 12, paddingVertical: space.sm },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: fontSize.md + 1, fontWeight: '600' },
  rowSub: { fontSize: fontSize.sm },
  rowSide: { alignItems: 'flex-end', gap: space.xs },
  error: { fontSize: fontSize.md },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  titleBox: { flex: 1, minWidth: 0 },
  title: { fontSize: fontSize.lg + 2, fontWeight: '700' },
  sub: { fontSize: fontSize.sm },
  content: { padding: space.lg, paddingTop: space.sm, gap: space.lg, flexGrow: 1 },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: fontSize.xs + 0.5, fontWeight: '700' },
  notice: { borderRadius: radius.md, borderLeftWidth: 3, padding: space.md, gap: space.xs },
  noticeTitle: { fontSize: fontSize.md, fontWeight: '700' },
  noticeBody: { fontSize: fontSize.md, lineHeight: 20 },
});
