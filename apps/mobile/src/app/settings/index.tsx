import { useCallback, useState } from 'react';
import { router, type Href } from 'expo-router';
import {  } from 'react-native';
import { formatEventWhen, formatIndianPhone } from '@nikl/utils';
import { ICONS } from '@/components/icon';
import { clubStatusShort } from '@/components/organize/account-switcher';
import { Button, EmptyState, goBack, ListGroup, ListRow, Page, SwitchRow } from '@/components/ui';
import { shareMyData } from '@/lib/account';
import { useActingAs } from '@/lib/acting';
import { setAnalyticsOn, useAnalyticsOn } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { fetchCheckinDates } from '@/lib/checkin';
import { useFocusData } from '@/lib/focus-data';
import { logOut } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { openWebPage } from '@/lib/web';
import { showDialog } from '@/lib/dialog';

/**
 * Settings, opened from the gear on the You tab: your account, notifications, privacy, your clubs,
 * your data, Nikl's legal pages and Log out, as calm grouped rows.
 */
export default function SettingsScreen() {
  const { loading, session } = useAuth();

  let body;
  if (!supabase) {
    body = (
      <>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />
        <UsageGroup />
        <AboutGroup />
      </>
    );
  } else if (!loading && !session) {
    body = (
      <>
        <Button label="Log in with your phone" onPress={() => router.push('/login')} />
        <UsageGroup />
        <AboutGroup />
      </>
    );
  } else if (session) {
    body = <SignedInSettings userId={session.user.id} phone={session.user.phone} />;
  } else {
    body = null;
  }

  return (
    <Page title="Settings" onBack={() => goBack('/profile')}>
      {body}
    </Page>
  );
}

function SignedInSettings({ userId, phone }: { userId: string; phone?: string }) {
  const [downloading, setDownloading] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const phoneText = phone ? formatIndianPhone(`+${phone}`) : null;

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    const problem = await shareMyData();
    setDownloading(false);
    if (problem) showDialog('Couldn’t get your data', problem);
  };

  const logOutNow = () => {
    showDialog('Log out of Nikl?', 'You can log in again any time with your phone number.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          setLeaving(true);
          try {
            await logOut();
            router.replace('/profile');
          } finally {
            setLeaving(false);
          }
        },
      },
    ]);
  };

  return (
    <>
      <ListGroup title="Account">
        <ListRow
          icon={ICONS.edit}
          title="Edit profile"
          sub="Photo, name, username, bio and interests"
          onPress={() => router.push('/settings/profile')}
        />
        {phoneText ? <ListRow icon="call-outline" title={phoneText} sub="Your phone number. Only you can see it." /> : null}
      </ListGroup>

      <ListGroup title="Notifications and privacy">
        <ListRow
          icon={ICONS.bell}
          title="Notifications"
          sub="Reminders, likes and comments, new followers"
          onPress={() => router.push('/settings/notifications')}
        />
        <ListRow icon={ICONS.lock} title="Privacy" sub="Who hears about your plans, usage data" onPress={() => router.push('/settings/privacy' as Href)} />
      </ListGroup>

      <ClubsGroup userId={userId} />

      <ListGroup title="Your data">
        <ListRow icon="download-outline" title="Download my data" sub="A copy of everything Nikl keeps about you" busy={downloading} onPress={download} />
        <ListRow icon={ICONS.trash} title="Delete my account" danger onPress={() => router.push('/settings/delete-account')} />
      </ListGroup>

      <AboutGroup />

      <ListGroup>
        <ListRow icon={ICONS.logout} title="Log out" busy={leaving} onPress={logOutNow} right={null} />
      </ListGroup>
    </>
  );
}

/** Your clubs (tap one to use Nikl as it), door check-in while you have a date to work, and Create a club. */
function ClubsGroup({ userId }: { userId: string }) {
  const acting = useActingAs();
  const load = useCallback(() => fetchCheckinDates(userId), [userId]);
  const door = useFocusData(`checkin:${userId}`, load);
  const dates = door.data?.dates ?? [];
  const current = acting.acting.kind === 'club' ? acting.acting.clubId : null;

  let doorSub = '';
  if (dates.length > 0) {
    const first = dates[0];
    doorSub = dates.length === 1 ? `${first.event_title} · ${formatEventWhen(first.starts_at)}` : `${first.event_title} and ${dates.length - 1} more`;
  }

  return (
    <ListGroup title="Your clubs" note={acting.clubs.length > 0 ? 'Tap a club to use Nikl as it. Tap your name on the You tab to switch back.' : undefined}>
      {acting.clubs.map((c) => {
        const status = clubStatusShort(c);
        const on = current === c.id;
        return (
          <ListRow
            key={c.id}
            icon={ICONS.people}
            title={c.name}
            sub={[`@${c.handle}`, status, on ? 'Using now' : null].filter(Boolean).join(' · ')}
            hint="Uses Nikl as this club"
            onPress={() => {
              acting.switchTo({ kind: 'club', clubId: c.id });
              router.navigate('/profile');
            }}
          />
        );
      })}
      {dates.length > 0 ? (
        <ListRow icon={ICONS.scan} title="Door check-in" sub={doorSub} hint="Opens the ticket scanner for your club’s dates" onPress={() => router.push('/checkin')} />
      ) : null}
      <ListRow
        icon={ICONS.addBox}
        title="Create a club"
        sub="Host events, sell tickets and post as your club"
        onPress={() => router.push('/organize/new-club')}
      />
    </ListGroup>
  );
}

/** "Share anonymous usage data": saved on this phone, so it works without logging in. */
function UsageGroup() {
  const on = useAnalyticsOn();
  return (
    <ListGroup title="Privacy" note="Helps us see which parts of Nikl people use. Never your name, number or anything you type.">
      <SwitchRow icon="analytics-outline" title="Share anonymous usage data" on={on} onChange={setAnalyticsOn} />
    </ListGroup>
  );
}

function AboutGroup() {
  return (
    <ListGroup title="About Nikl">
      <ListRow icon="shield-checkmark-outline" title="Privacy notice" role="link" onPress={() => void openWebPage('/privacy')} />
      <ListRow icon="document-text-outline" title="Terms" role="link" onPress={() => void openWebPage('/terms')} />
      <ListRow icon="receipt-outline" title="Refund policy" role="link" onPress={() => void openWebPage('/refund-policy')} />
    </ListGroup>
  );
}
