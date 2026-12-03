import { useCallback, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { categoryById, formatEventWhen, formatIndianPhone } from '@nikl/utils';
import { EventCard } from '@/components/event-card';
import { CityPassport } from '@/components/passport';
import { AccountSheet, AccountTitle } from '@/components/organize/account-switcher';
import { ClubHome } from '@/components/organize/club-home';
import { PersonPostGrid, ProfileHeader } from '@/components/people';
import { Button, EmptyState, Screen, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { useAuth } from '@/lib/auth';
import { fetchCheckinDates } from '@/lib/checkin';
import { useExploreEvents } from '@/lib/explore';
import { useFocusData } from '@/lib/focus-data';
import { usePersonProfile } from '@/lib/people';
import { isProfileComplete, useMyProfile, type MyProfile } from '@/lib/profile';
import { logOut } from '@/lib/push';
import { useHidden } from '@/lib/safety';
import { useSavedEventIds, useSocial } from '@/lib/social';
import { supabaseConfigured } from '@/lib/supabase';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

export default function ProfileScreen() {
  const { loading, session } = useAuth();

  if (!supabaseConfigured) {
    return (
      <Screen>
        <T variant="title">You</T>
        <EmptyState emoji="🔌" title="Not connected yet" body="Copy the mobile values from .env.example into apps/mobile/.env, then restart Expo." />
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator style={{ marginTop: space.xxl }} accessibilityLabel="Loading your profile" />
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen>
        <T variant="title">You</T>
        <EmptyState emoji="👋" title="Log in to Nikl" body="Use your phone number. We'll text you a 6-digit code, no password needed." />
        <Button label="Log in with your phone" onPress={() => router.push('/login')} />
        <SettingsRow
          emoji="🔒"
          title="Privacy"
          sub="Anonymous usage data on this phone"
          hint="Opens your settings"
          onPress={() => router.push('/settings/notifications')}
        />
      </Screen>
    );
  }

  return <SignedInProfile userId={session.user.id} phone={session.user.phone} />;
}

function SignedInProfile({ userId, phone }: { userId: string; phone?: string }) {
  const t = useNiklTheme();
  const { profile, loading } = useMyProfile(userId);
  const acting = useActingAs();
  const [switching, setSwitching] = useState(false);
  const phoneText = phone ? formatIndianPhone(`+${phone}`) : 'Not available';

  // Coming back to this tab reloads the profile; keep showing the last one meanwhile.
  // While your clubs load, don't flash your own profile if you were last using Nikl as a club.
  if ((loading && !profile) || (acting.acting.kind === 'club' && !acting.club && acting.clubsLoading)) {
    return (
      <Screen>
        <ActivityIndicator style={{ marginTop: space.xxl }} accessibilityLabel="Loading your profile" />
      </Screen>
    );
  }

  if (!isProfileComplete(profile)) {
    return (
      <Screen>
        <T variant="title">You</T>
        <EmptyState emoji="✍️" title="Finish setting up" body="Add your name, a username and what you're into, so we can show you plans you'll like." />
        <Button label="Set up my profile" onPress={() => router.push('/profile-setup')} />
        <LogOutButton />
      </Screen>
    );
  }

  const club = acting.club;
  const titleLabel = club ? club.handle : (profile?.username ?? 'You');
  const header = (
    <>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <AccountTitle
            label={titleLabel}
            spoken={club ? `Using Nikl as ${club.name}` : `Using Nikl as yourself, @${profile?.username ?? ''}`}
            onPress={() => setSwitching(true)}
          />
        </View>
        {acting.clubs.length > 0 && (
          <Pressable
            onPress={() => setSwitching(true)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Switch account"
            accessibilityHint="Choose yourself or one of your clubs"
            style={({ pressed }) => [styles.switch, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.switchText, { color: t.ink }]}>Switch</Text>
          </Pressable>
        )}
      </View>
      <AccountSheet visible={switching} onClose={() => setSwitching(false)} state={acting} me={profile} />
    </>
  );

  const footer = (
    <>
      <SettingsRow
        emoji="⚙️"
        title="Settings"
        sub="Notifications, reminders, privacy"
        hint="Opens your settings"
        onPress={() => router.push('/settings/notifications')}
      />
      <LogOutButton />
    </>
  );

  if (club) {
    return <ClubHome club={club} header={header} footer={footer} onRefreshClubs={acting.refreshClubs} />;
  }

  const details = (
    <>
      <View style={styles.chips}>
        {(profile?.interests ?? []).map((id) => {
          const c = categoryById(id);
          return c ? (
            <View key={id} style={[styles.chip, { backgroundColor: t.tints[c.tint] }]}>
              <T style={{ color: t.onTint, fontSize: 13, fontWeight: '600' }} accessibilityLabel={c.name}>
                {c.emoji} {c.short}
              </T>
            </View>
          ) : null;
        })}
      </View>
      <T variant="small">Phone (only you can see this): {phoneText}</T>
      <Button label="Edit profile" kind="secondary" onPress={() => router.push('/settings/profile')} />
    </>
  );

  return (
    <Screen>
      {header}
      <DoorCheckinRow userId={userId} />
      {profile?.username ? <MyProfileAndPosts profile={profile} username={profile.username} details={details} /> : null}
      <SavedEvents />
      {footer}
    </Screen>
  );
}

/** Logs out (this phone's push notifications stop first). */
function LogOutButton() {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      await logOut();
    } finally {
      setBusy(false);
    }
  };
  return <Button label="Log out" kind="secondary" onPress={press} busy={busy} />;
}

/** A row that opens a settings screen. */
function SettingsRow({ emoji, title, sub, hint, onPress }: { emoji: string; title: string; sub: string; hint: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.doorRow, { backgroundColor: t.surface2, opacity: pressed ? 0.85 : 1 }]}>
      <Text style={styles.doorEmoji}>{emoji}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '700' }}>{title}</T>
        <T variant="small" numberOfLines={1}>
          {sub}
        </T>
      </View>
      <Text style={[styles.chevron, { color: t.muted }]}>›</Text>
    </Pressable>
  );
}

/**
 * For a club's organizers: opens door check-in. Shown only while they have
 * a date to work, from a week before it until just after it ends.
 */
function DoorCheckinRow({ userId }: { userId: string }) {
  const t = useNiklTheme();
  const load = useCallback(() => fetchCheckinDates(userId), [userId]);
  const door = useFocusData(`checkin:${userId}`, load);
  const dates = door.data?.dates ?? [];
  if (dates.length === 0) return null;

  const first = dates[0];
  const summary = dates.length === 1 ? `${first.event_title} · ${formatEventWhen(first.starts_at)}` : `${first.event_title} and ${dates.length - 1} more`;
  return (
    <Pressable
      onPress={() => router.push('/checkin')}
      accessibilityRole="button"
      accessibilityLabel={`Door check-in. ${summary}`}
      accessibilityHint="Opens the ticket scanner for your club’s dates"
      style={({ pressed }) => [styles.doorRow, { backgroundColor: t.surface2, opacity: pressed ? 0.85 : 1 }]}>
      <Text style={styles.doorEmoji}>🎟️</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '700' }}>Door check-in</T>
        <T variant="small" numberOfLines={1}>
          {summary}
        </T>
      </View>
      <Text style={[styles.chevron, { color: t.muted }]}>›</Text>
    </Pressable>
  );
}

/** Your profile header (counts) and your posts, with "Under review" and "Removed" on your own tiles. */
function MyProfileAndPosts({ profile, username, details }: { profile: MyProfile; username: string; details: ReactNode }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const hidden = useHidden();
  const mine = usePersonProfile(username);
  const me = mine.data?.profile ?? null;
  const posts = (mine.data?.posts ?? []).filter((p) => !hidden.posts.has(p.id));

  let header;
  if (me) {
    header = (
      <ProfileHeader profile={me} posts={posts.length} followers={me.followers}>
        {details}
      </ProfileHeader>
    );
  } else {
    // Counts didn't load (yet): the basics we already have.
    header = (
      <View style={[styles.card, { backgroundColor: t.surface2 }]}>
        <T variant="heading">{profile.name}</T>
        <T variant="muted">
          @{username}
          {profile.area ? ` · ${profile.area}` : ''}
        </T>
        {details}
      </View>
    );
  }

  let grid;
  if (mine.loading) {
    grid = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your posts" style={{ marginVertical: space.lg }} />;
  } else if (mine.failed && !mine.data) {
    grid = <EmptyState emoji="📡" title="Couldn’t load your posts" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: mine.refresh }} />;
  } else if (posts.length === 0) {
    grid = (
      <EmptyState
        emoji="📸"
        title="No posts yet"
        body="Share photos from the plans you go to. Nikl checks new posts before others see them."
        action={{ label: 'New post', onPress: () => router.push('/create/post') }}
      />
    );
  } else {
    grid = <PersonPostGrid posts={posts} width={width - space.lg * 2} own />;
  }

  return (
    <>
      {header}
      <CityPassport username={username} own />
      <View style={styles.section}>
        <T variant="heading" accessibilityRole="header">
          Your posts
        </T>
        {grid}
      </View>
    </>
  );
}

/** Upcoming events you saved (bookmarked), soonest first. */
function SavedEvents() {
  const t = useNiklTheme();
  const saves = useSavedEventIds();
  const explore = useExploreEvents();
  const social = useSocial();

  const saved = explore.rows.filter((e) => social.isSaved(e.event_id, saves.data?.has(e.event_id) ?? false, saves.fetchedAt));
  const retry = () => {
    saves.refresh();
    explore.refresh();
  };

  let body;
  if (saves.loading || explore.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading saved events" style={{ marginVertical: space.lg }} />;
  } else if ((saves.failed && !saves.data) || (explore.error && explore.rows.length === 0)) {
    body = (
      <EmptyState
        emoji="📡"
        title="Couldn’t load your saved events"
        body="Check your internet connection and try again."
        action={{ label: 'Try again', onPress: retry }}
      />
    );
  } else if (saved.length === 0) {
    body = (
      <EmptyState
        emoji="🔖"
        title="Nothing saved yet"
        body="Tap the bookmark on a post or an event to keep it here for later."
        action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
      />
    );
  } else {
    body = saved.map((e) => <EventCard key={e.event_id} event={e} />);
  }

  return (
    <View style={styles.section}>
      <T variant="heading" accessibilityRole="header">
        Saved
      </T>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1, minWidth: 0 },
  switch: { minHeight: touchTarget - 8, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  switchText: { fontSize: fontSize.md, fontWeight: '600' },
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginVertical: space.xs },
  chip: { paddingHorizontal: space.sm + 2, paddingVertical: space.xs + 2, borderRadius: radius.pill },
  section: { gap: space.md },
  doorRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, padding: space.md, minHeight: touchTarget + 12 },
  doorEmoji: { fontSize: 24 },
  chevron: { fontSize: fontSize.xxl, fontWeight: '600' },
});
