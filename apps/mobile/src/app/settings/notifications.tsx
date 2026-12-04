import { useEffect, useState } from 'react';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, AppState, Linking } from 'react-native';
import type { IconName } from '@/components/icon';
import { EmptyState, goBack, ListGroup, ListRow, Page, SwitchRow } from '@/components/ui';
import { showFlash } from '@/lib/flash';
import { useNotificationSettings, type PushSwitch } from '@/lib/notification-settings';
import { getPushPermission, inExpoGo, pushAvailable, registerPushIfAllowed, turnOnPush, type PushPermission } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { space, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

const SWITCHES: { key: PushSwitch; icon: IconName; label: string; sub?: string }[] = [
  { key: 'reminders', icon: 'alarm-outline', label: 'Reminders before your events', sub: 'The day before, and 2 hours before it starts' },
  { key: 'friends_going', icon: 'people-outline', label: 'Friends going', sub: 'When a friend books an event' },
  { key: 'new_events', icon: 'sparkles-outline', label: 'New events from clubs you follow' },
  { key: 'follows', icon: 'person-add-outline', label: 'New followers' },
  // Comment pushes follow the same switch as likes (the server checks "likes" for both).
  { key: 'likes', icon: 'heart-outline', label: 'Likes and comments', sub: 'When someone likes or comments on your post or Moment' },
];

/** Settings → Notifications: what Nikl sends to this phone, and whether this phone allows notifications. */
export default function NotificationSettingsScreen() {
  const t = useNiklTheme();
  const settings = useNotificationSettings();

  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!settings.authLoading && !settings.userId) {
    body = (
      <EmptyState
        emoji="🔔"
        title="Log in to choose your notifications"
        body="Your settings are saved to your account."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (settings.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your settings" style={{ marginTop: space.xl }} />;
  } else if (!settings.loaded) {
    body = (
      <EmptyState
        emoji="📡"
        title="Couldn’t load your settings"
        body="Check your internet connection and try again."
        action={{ label: 'Try again', onPress: settings.refresh }}
      />
    );
  } else {
    body = (
      <>
        <ListGroup title="Send me" note="Everything still shows in Activity. Ticket, refund and safety messages are always on.">
          {SWITCHES.map((s) => (
            <SwitchRow key={s.key} icon={s.icon} title={s.label} sub={s.sub} on={settings.value(s.key)} onChange={(on) => settings.flip(s.key, on)} />
          ))}
        </ListGroup>
        <ListGroup title="This phone">
          <PushStatus />
        </ListGroup>
      </>
    );
  }

  return (
    <Page title="Notifications" onBack={() => goBack('/settings' as Href)}>
      {body}
    </Page>
  );
}

/** Whether this phone allows notifications, with a way to turn them on. */
function PushStatus() {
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
    return <ListRow icon="phone-portrait-outline" title="Push notifications need the Nikl app" sub="You’re in Expo Go. Your Activity still works here." />;
  }
  if (!pushAvailable) {
    return <ListRow icon="phone-portrait-outline" title="Push notifications work in the Nikl app" sub="Install Nikl on your phone to get them." />;
  }
  if (permission === null) {
    return <ListRow icon="phone-portrait-outline" title="Checking this phone…" busy />;
  }

  const turnOn = async () => {
    setBusy(true);
    const next = await turnOnPush();
    setPermission(next);
    setBusy(false);
    if (next === 'granted') showFlash('Notifications are on');
  };
  const openSettings = () =>
    Linking.openSettings().catch(() => showDialog('Couldn’t open settings', 'Open your phone’s Settings, then Nikl, then Notifications.'));

  if (permission === 'granted') {
    return <ListRow icon="checkmark-circle-outline" title="Notifications are on" sub="You can turn them off any time in your phone’s settings." />;
  }
  if (permission === 'ask') {
    return (
      <ListRow
        icon="notifications-off-outline"
        title="Turn on notifications"
        sub="They’re off on this phone, so reminders only show in Activity."
        busy={busy}
        onPress={turnOn}
      />
    );
  }
  if (permission === 'blocked') {
    return (
      <ListRow
        icon="notifications-off-outline"
        title="Open phone settings"
        sub="Notifications are turned off for Nikl in your phone’s settings."
        onPress={openSettings}
      />
    );
  }
  return <ListRow icon="alert-circle-outline" title="Couldn’t check this phone" sub="Your Activity still works." />;
}
