import type { Href } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { goBack, ListGroup, ListRow, Page, SwitchRow } from '@/components/ui';
import { setAnalyticsOn, useAnalyticsOn } from '@/lib/analytics';
import { useNotificationSettings } from '@/lib/notification-settings';
import { supabase } from '@/lib/supabase';
import { useNiklTheme } from '@/theme';

/**
 * Settings → Privacy: whether friends hear when you're going (saved to your account), and
 * anonymous usage data (saved on this phone, so it works without logging in).
 */
export default function PrivacySettingsScreen() {
  const t = useNiklTheme();
  const settings = useNotificationSettings();
  const usage = useAnalyticsOn();

  let plans = null;
  if (supabase && settings.userId) {
    if (settings.loading) {
      plans = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your settings" />;
    } else if (!settings.loaded) {
      plans = (
        <ListGroup title="Your plans">
          <ListRow icon="refresh-outline" title="Couldn’t load this setting" sub="Tap to try again." onPress={settings.refresh} />
        </ListGroup>
      );
    } else {
      plans = (
        <ListGroup title="Your plans" note="Friends are people who follow each other. They can get a note when you book a public event.">
          <SwitchRow
            icon="people-outline"
            title="Let friends see when I’m going"
            on={settings.value('shareGoing')}
            onChange={(on) => settings.flip('shareGoing', on)}
          />
        </ListGroup>
      );
      plans = (
        <>
          <ListGroup title="Finding you" note="People can search for you by name or @username in Explore, and see you in “People you may know”. Never by your phone number.">
            <SwitchRow
              icon="search-outline"
              title="Let people find me"
              on={settings.value('discoverable')}
              onChange={(on) => settings.flip('discoverable', on)}
            />
          </ListGroup>
          {plans}
        </>
      );
    }
  }

  return (
    <Page title="Privacy" onBack={() => goBack('/settings' as Href)}>
      {plans}
      <ListGroup title="This phone" note="Helps us see which parts of Nikl people use. Never your name, number or anything you type.">
        <SwitchRow icon="analytics-outline" title="Share anonymous usage data" on={usage} onChange={setAnalyticsOn} />
      </ListGroup>
    </Page>
  );
}
