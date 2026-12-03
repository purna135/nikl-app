import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState, T } from '@/components/ui';
import { setAnalyticsOn, useAnalyticsOn } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { showFlash } from '@/lib/flash';
import { shareMyData } from '@/lib/account';
import { useFocusData } from '@/lib/focus-data';
import { fetchNotificationSettings, saveNotificationSetting, type PushSwitch } from '@/lib/notification-settings';
import { getPushPermission, inExpoGo, pushAvailable, registerPushIfAllowed, turnOnPush, type PushPermission } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { openWebPage } from '@/lib/web';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/profile');
}

const SWITCHES: { key: PushSwitch; label: string; sub?: string }[] = [
  { key: 'reminders', label: 'Reminders before your events', sub: 'The day before, and 2 hours before it starts' },
  { key: 'friends_going', label: 'Friends going', sub: 'When a friend books an event' },
  { key: 'new_events', label: 'New events from clubs you follow' },
  { key: 'follows', label: 'New followers' },
  { key: 'likes', label: 'Likes', sub: 'When someone likes your post' },
];

type Changes = Partial<Record<PushSwitch | 'shareGoing', boolean>>;

/**
 * Settings: what Nikl sends to your phone, who sees your plans, anonymous usage data, whether
 * this phone allows notifications, your data and account, and Nikl's privacy notice and terms.
 */
export default function NotificationSettingsScreen() {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchNotificationSettings(), []);
  const settings = useFocusData(supabase && userId ? `notify-settings:${userId}` : null, load);
  // Switches flipped on this screen, shown straight away while they save.
  const [changes, setChanges] = useState<Changes>({});

  const flip = async (key: PushSwitch | 'shareGoing', on: boolean) => {
    setChanges((c) => ({ ...c, [key]: on }));
    const problem = await saveNotificationSetting(key === 'shareGoing' ? { shareGoing: on } : { key, on });
    if (problem) {
      setChanges((c) => {
        const next = { ...c };
        delete next[key];
        return next;
      });
      Alert.alert('Couldn’t save that', problem);
    }
  };

  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!authLoading && !userId) {
    body = (
      <EmptyState
        emoji="🔔"
        title="Log in to choose your notifications"
        body="Your settings are saved to your account."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (authLoading || settings.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your settings" style={{ marginTop: space.xl }} />;
  } else if (!settings.data) {
    body = (
      <EmptyState
        emoji="📡"
        title="Couldn’t load your settings"
        body="Check your internet connection and try again."
        action={{ label: 'Try again', onPress: settings.refresh }}
      />
    );
  } else {
    const saved = settings.data;
    body = (
      <>
        <Section title="Send me" note="Choose what Nikl sends to this phone. Everything still shows in Activity.">
          {SWITCHES.map((s) => (
            <SwitchRow key={s.key} label={s.label} sub={s.sub} on={changes[s.key] ?? saved.prefs[s.key]} onChange={(on) => flip(s.key, on)} />
          ))}
          <T variant="small" style={styles.always}>
            Ticket, refund and safety messages are always on.
          </T>
        </Section>

        <Section title="Privacy">
          <SwitchRow
            label="Let friends see when I’m going"
            sub="Friends are people who follow each other. They can get a note when you book a public event."
            on={changes.shareGoing ?? saved.shareGoing}
            onChange={(on) => flip('shareGoing', on)}
          />
          <UsageDataRow />
        </Section>

        <Section title="This phone">
          <PushStatus />
        </Section>
      </>
    );
  }

  // Usage data is a setting of this phone, so it can be changed without logging in.
  const loadingAccount = Boolean(supabase) && (authLoading || (Boolean(userId) && settings.loading));
  const accountShown = Boolean(supabase && userId && settings.data);
  if (!loadingAccount && !accountShown) {
    body = (
      <>
        {body}
        <Section title="Privacy">
          <UsageDataRow />
        </Section>
      </>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.back, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.backGlyph, { color: t.ink }]}>←</Text>
        </Pressable>
        <Text style={[styles.topTitle, { color: t.ink }]} accessibilityRole="header">
          Settings
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {body}
        {supabase && userId && !authLoading ? <AccountSection /> : null}
        <Section title="About">
          <View style={styles.rows}>
            <LinkRow label="Privacy notice" role="link" onPress={() => void openWebPage('/privacy')} />
            <LinkRow label="Terms" role="link" onPress={() => void openWebPage('/terms')} />
            <LinkRow label="Refund policy" role="link" onPress={() => void openWebPage('/refund-policy')} />
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Download my data, and delete my account. */
function AccountSection() {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await shareMyData();
    setBusy(false);
    if (problem) Alert.alert('Couldn’t get your data', problem);
  };
  return (
    <Section title="Your account">
      <View style={styles.rows}>
        <LinkRow
          label="Download my data"
          sub="A copy of everything Nikl keeps about you"
          busy={busy}
          onPress={download}
        />
        <LinkRow label="Delete my account" color={t.like} onPress={() => router.push('/settings/delete-account')} />
      </View>
    </Section>
  );
}

/** A row that opens something: a screen, a web page or the share sheet. */
function LinkRow({
  label,
  sub,
  color,
  busy,
  role = 'button',
  onPress,
}: {
  label: string;
  sub?: string;
  color?: string;
  busy?: boolean;
  role?: 'button' | 'link';
  onPress: () => void;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={sub}
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(busy) }}
      style={({ pressed }) => [styles.row, { borderColor: t.hair, backgroundColor: pressed ? t.surface2 : t.surface }]}>
      <View style={styles.rowText}>
        <T style={{ fontWeight: '600', color: color ?? t.ink }}>{label}</T>
        {sub ? <T variant="small">{sub}</T> : null}
      </View>
      {busy ? (
        <ActivityIndicator color={t.muted} />
      ) : (
        <Text style={[styles.chevron, { color: t.muted }]} accessibilityElementsHidden importantForAccessibility="no">
          ›
        </Text>
      )}
    </Pressable>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={{ gap: space.xs }}>
        <T variant="heading" accessibilityRole="header">
          {title}
        </T>
        {note ? <T variant="muted">{note}</T> : null}
      </View>
      {children}
    </View>
  );
}

/** A setting with a switch. The whole row can be tapped. */
function SwitchRow({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (on: boolean) => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={sub}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.row, { borderColor: t.hair, backgroundColor: pressed ? t.surface2 : t.surface }]}>
      <View style={styles.rowText}>
        <T style={{ fontWeight: '600' }}>{label}</T>
        {sub ? <T variant="small">{sub}</T> : null}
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

/** "Share anonymous usage data": saved on this phone (it stays after logging out). */
function UsageDataRow() {
  const on = useAnalyticsOn();
  return (
    <SwitchRow
      label="Share anonymous usage data"
      sub="Helps us see which parts of Nikl people use. Never your name, number or anything you type."
      on={on}
      onChange={setAnalyticsOn}
    />
  );
}

/** Whether this phone allows notifications, with a way to turn them on. */
function PushStatus() {
  const t = useNiklTheme();
  const [permission, setPermission] = useState<PushPermission | null>(pushAvailable ? null : 'unavailable');
  const [busy, setBusy] = useState(false);

  // Check again when coming back from the phone's settings.
  useEffect(() => {
    if (!pushAvailable) return;
    let active = true;
    const check = () =>
      getPushPermission().then((p) => {
        if (!active) return;
        setPermission(p);
        if (p === 'granted') void registerPushIfAllowed();
      });
    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  if (inExpoGo) {
    return <T variant="muted">Push notifications need the Nikl app build; your Activity still works here.</T>;
  }
  if (!pushAvailable) {
    return <T variant="muted">Push notifications work in the Nikl app on your phone.</T>;
  }
  if (permission === null) {
    return <ActivityIndicator color={t.muted} accessibilityLabel="Checking notifications on this phone" />;
  }

  const turnOn = async () => {
    setBusy(true);
    const next = await turnOnPush();
    setPermission(next);
    setBusy(false);
    if (next === 'granted') showFlash('Notifications are on');
  };
  const openSettings = () => Linking.openSettings().catch(() => Alert.alert('Couldn’t open settings', 'Open your phone’s Settings, then Nikl, then Notifications.'));

  if (permission === 'granted') {
    return (
      <View style={[styles.status, { backgroundColor: t.surface2 }]} accessible accessibilityLabel="Notifications are on for this phone">
        <T style={{ fontWeight: '600' }}>✓ Notifications are on for this phone</T>
        <T variant="small">You can turn them off any time in your phone’s settings.</T>
      </View>
    );
  }
  if (permission === 'ask') {
    return (
      <View style={styles.statusGap}>
        <T variant="muted">Notifications are off on this phone, so reminders only show in Activity.</T>
        <Button label="Turn on notifications" onPress={turnOn} busy={busy} />
      </View>
    );
  }
  if (permission === 'blocked') {
    return (
      <View style={styles.statusGap}>
        <T variant="muted">Notifications are turned off for Nikl in your phone’s settings.</T>
        <Button label="Open phone settings" kind="secondary" onPress={openSettings} />
      </View>
    );
  }
  return <T variant="muted">Couldn’t check notifications on this phone. Your Activity still works.</T>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  topTitle: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.xl, paddingBottom: space.xxl },
  section: { gap: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: touchTarget + 12,
  },
  rowText: { flex: 1, gap: 2 },
  rows: { gap: space.sm },
  chevron: { fontSize: 24, fontWeight: '300' },
  noTouch: { pointerEvents: 'none' },
  always: { marginTop: space.xs },
  status: { borderRadius: radius.lg, padding: space.md, gap: space.xs },
  statusGap: { gap: space.sm },
});
