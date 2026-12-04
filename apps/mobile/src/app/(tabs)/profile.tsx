import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EventCard, PosterTile } from '@/components/event-card';
import { Icon, ICONS } from '@/components/icon';
import { CityPassport } from '@/components/passport';
import { AccountSheet, AccountTitle } from '@/components/organize/account-switcher';
import { ClubHome } from '@/components/organize/club-home';
import { GRID_GAP, NewTile, PersonPostGrid, ProfileHeader, ProfileTabs } from '@/components/people';
import { Button, EmptyState, IconAction, Skeleton, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { openMoment } from '@/lib/activity';
import { useAuth } from '@/lib/auth';
import { fetchWallet, useNow } from '@/lib/booking';
import { placeLabel, useExploreEvents } from '@/lib/explore';
import { useFocusData } from '@/lib/focus-data';
import { checkPendingMoments } from '@/lib/moments';
import { usePersonProfile } from '@/lib/people';
import { fetchMyMoments, isProfileComplete, useMyProfile, type MyMoment, type MyProfile } from '@/lib/profile';
import { useHidden } from '@/lib/safety';
import { useSavedEventIds, useSocial } from '@/lib/social';
import { supabase, supabaseConfigured } from '@/lib/supabase';
import { bookingSection, categoryById, formatEventTime, relativeDay } from '@nikl/utils';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const openSettings = () => router.push('/settings' as Href);

/** The gear at the top right of the You tab: every option and setting lives behind it. */
function SettingsButton() {
  return <IconAction icon={ICONS.settings} label="Settings" hint="Notifications, privacy, your clubs, your data and log out" onPress={openSettings} />;
}

/** The You tab without an account: a title, the gear, and what to do. */
function PlainScreen({ title, children }: { title: string; children: ReactNode }) {
  const t = useNiklTheme();
  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
          {title}
        </Text>
        <SettingsButton />
      </View>
      <ScrollView contentContainerStyle={styles.plain}>{children}</ScrollView>
    </SafeAreaView>
  );
}

export default function ProfileScreen() {
  const { loading, session } = useAuth();

  if (!supabaseConfigured) {
    return (
      <PlainScreen title="You">
        <EmptyState emoji="🔌" title="Not connected yet" body="Copy the mobile values from .env.example into apps/mobile/.env, then restart Expo." />
      </PlainScreen>
    );
  }

  if (loading) {
    return (
      <PlainScreen title="You">
        <HeaderSkeleton />
      </PlainScreen>
    );
  }

  if (!session) {
    return (
      <PlainScreen title="You">
        <EmptyState emoji="👋" title="Log in to Nikl" body="Use your phone number. We’ll text you a 6-digit code, no password needed." />
        <Button label="Log in with your phone" onPress={() => router.push('/login')} />
      </PlainScreen>
    );
  }

  return <SignedInProfile userId={session.user.id} />;
}

function SignedInProfile({ userId }: { userId: string }) {
  const { profile, loading } = useMyProfile(userId);
  const acting = useActingAs();
  const [switching, setSwitching] = useState(false);

  // Coming back to this tab reloads the profile; keep showing the last one meanwhile.
  // While your clubs load, don't flash your own profile if you were last using Nikl as a club.
  if ((loading && !profile) || (acting.acting.kind === 'club' && !acting.club && acting.clubsLoading)) {
    return (
      <PlainScreen title="You">
        <HeaderSkeleton />
      </PlainScreen>
    );
  }

  if (!isProfileComplete(profile)) {
    return (
      <PlainScreen title="You">
        <EmptyState emoji="✍️" title="Finish setting up" body="Add your name, a username and what you’re into, so we can show you plans you’ll like." />
        <Button label="Set up my profile" onPress={() => router.push('/profile-setup')} />
      </PlainScreen>
    );
  }

  const club = acting.club;
  // Your username (or the club's handle) at the top: tap it to switch accounts, like Instagram.
  const header = (
    <>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <AccountTitle
            label={club ? club.handle : (profile?.username ?? 'You')}
            spoken={club ? `Using Nikl as ${club.name}` : `Using Nikl as yourself, @${profile?.username ?? ''}`}
            onPress={() => setSwitching(true)}
          />
        </View>
        <SettingsButton />
      </View>
      <AccountSheet visible={switching} onClose={() => setSwitching(false)} state={acting} me={profile} />
    </>
  );

  if (club) {
    return <ClubHome club={club} header={header} onRefreshClubs={acting.refreshClubs} />;
  }

  return profile?.username ? <OwnProfile profile={profile} username={profile.username} header={header} /> : null;
}

type Tab = 'posts' | 'moments' | 'passport' | 'saved';

const TABS = [
  { key: 'posts', label: 'Posts', icon: 'grid-outline', iconOn: 'grid' },
  { key: 'moments', label: 'Moments', icon: 'play-circle-outline', iconOn: 'play-circle' },
  { key: 'passport', label: 'City Passport', icon: 'ribbon-outline', iconOn: 'ribbon' },
  { key: 'saved', label: 'Saved events', icon: 'bookmark-outline', iconOn: 'bookmark' },
] as const;

/** Your own profile: header with counts, Edit profile, then Posts / Moments / City Passport / Saved. */
function OwnProfile({ profile, username, header }: { profile: MyProfile; username: string; header: ReactNode }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const hidden = useHidden();
  const mine = usePersonProfile(username);
  const [tab, setTab] = useState<Tab>('posts');
  const [refreshing, setRefreshing] = useState(false);
  const me = mine.data?.profile ?? null;
  const posts = (mine.data?.posts ?? []).filter((p) => !hidden.posts.has(p.id));

  const refresh = async () => {
    setRefreshing(true);
    await mine.refresh();
    setRefreshing(false);
  };

  let top;
  if (me) {
    top = (
      <ProfileHeader profile={me} posts={posts.length} followers={me.followers}>
        {!me.bio && (
          <Pressable onPress={() => router.push('/settings/profile')} accessibilityRole="button" hitSlop={8} style={styles.addBio}>
            <Icon name={ICONS.edit} size={15} color={t.muted} />
            <Text style={[styles.addBioText, { color: t.muted }]}>Add a bio</Text>
          </Pressable>
        )}
        <Interests ids={profile.interests} />
      </ProfileHeader>
    );
  } else if (mine.loading) {
    top = <HeaderSkeleton />;
  } else {
    // Counts didn't load: the basics we already have.
    top = (
      <View style={styles.basics}>
        <T style={styles.name} accessibilityRole="header">
          {profile.name ?? username}
        </T>
        <T variant="muted">{[`@${username}`, profile.area].filter(Boolean).join(' · ')}</T>
      </View>
    );
  }

  let content;
  if (tab === 'posts') {
    if (mine.loading) {
      content = <GridSkeleton width={width} />;
    } else if (mine.failed && !mine.data) {
      content = (
        <View style={styles.pad}>
          <EmptyState emoji="📡" title="Couldn’t load your posts" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: mine.refresh }} />
        </View>
      );
    } else if (posts.length === 0) {
      content = (
        <View style={styles.pad}>
          <EmptyState
            emoji="📸"
            title="No posts yet"
            body="Share photos from the plans you go to. They show up here and for your followers."
            action={{ label: 'New post', onPress: () => router.push('/create/post') }}
          />
        </View>
      );
    } else {
      content = <PersonPostGrid posts={posts} width={width} own onNew={() => router.push('/create/post')} />;
    }
  } else if (tab === 'moments') {
    content = <MyMoments width={width} />;
  } else if (tab === 'passport') {
    content = (
      <View style={styles.pad}>
        <CityPassport username={username} own />
      </View>
    );
  } else {
    content = (
      <View style={styles.pad}>
        <SavedEvents />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.muted} colors={[t.accent]} />}>
        {header}
        <View style={styles.head}>
          {top}
          <Button label="Edit profile" kind="secondary" onPress={() => router.push('/settings/profile')} />
          <NextPlan />
        </View>
        <ProfileTabs tabs={[...TABS]} value={tab} onChange={setTab} />
        <View style={styles.tabBody}>{content}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Your Moments (short videos), three to a row. Ones still being prepared say so. */
function MyMoments({ width }: { width: number }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => fetchMyMoments(), []);
  const moments = useFocusData(supabase && userId ? `moments:mine:${userId}` : null, load);
  const size = Math.floor((width - GRID_GAP * 2) / 3);
  // Videos still being prepared: ask the video service now and then (at most once a minute each),
  // so one that finished after the composer stopped checking still goes live.
  const pending = (moments.data ?? [])
    .filter((m) => m.status === 'uploading' || m.status === 'processing')
    .map((m) => m.moment_id)
    .join(',');
  const { refresh } = moments;
  useEffect(() => {
    if (!pending) return;
    let active = true;
    const check = () => {
      void checkPendingMoments(pending.split(',')).then((changed) => {
        if (active && changed) void refresh();
      });
    };
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pending, refresh]);

  if (moments.loading) return <GridSkeleton width={width} tall />;
  if (!moments.data) {
    return (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load your Moments" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: moments.refresh }} />
      </View>
    );
  }
  if (moments.data.length === 0) {
    return (
      <View style={styles.pad}>
        <EmptyState
          emoji="🎬"
          title="No Moments yet"
          body="Short videos you share from your plans show up here."
          action={{ label: 'Post a Moment', onPress: () => router.push('/create/moment') }}
        />
      </View>
    );
  }
  return (
    <View style={styles.grid}>
      <NewTile size={size} height={Math.round((size * 16) / 9)} label="New Moment" onPress={() => router.push('/create/moment')} />
      {moments.data.map((m) => (
        <MomentTile key={m.moment_id} moment={m} width={size} />
      ))}
    </View>
  );
}

function momentNote(m: MyMoment): string | null {
  if (m.moderation_status === 'rejected') return 'Removed';
  if (m.moderation_status === 'flagged') return 'Hidden for now';
  if (m.status === 'failed') return 'Didn’t upload';
  if (m.status !== 'ready') return 'Preparing…';
  return null;
}

function MomentTile({ moment, width }: { moment: MyMoment; width: number }) {
  const t = useNiklTheme();
  const note = momentNote(moment);
  const ready = moment.status === 'ready' && moment.moderation_status !== 'rejected';
  const label = [moment.caption?.trim() || 'Moment', note].filter(Boolean).join(', ');
  const tile = (
    <>
      {moment.thumbnail_url ? (
        <Image source={{ uri: moment.thumbnail_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={moment.moment_id} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.momentEmpty]}>
          <Icon name={ICONS.video} size={26} color={t.muted} />
        </View>
      )}
      {note ? (
        <View style={styles.momentNote}>
          <Text style={styles.momentNoteText}>{note}</Text>
        </View>
      ) : (
        <View style={styles.momentPlay}>
          <Icon name={ICONS.play} size={14} color="#FFFFFF" />
        </View>
      )}
    </>
  );
  const box = { width, height: Math.round((width * 16) / 9), backgroundColor: t.surface2 };
  if (!ready) {
    return (
      <View style={box} accessible accessibilityLabel={label}>
        {tile}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => openMoment(moment.moment_id)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Plays the Moment"
      style={({ pressed }) => [box, { opacity: pressed ? 0.85 : 1 }]}>
      {tile}
    </Pressable>
  );
}

/** What you're into (from profile set-up): small chips; each opens Explore on that category. */
function Interests({ ids }: { ids: string[] }) {
  const t = useNiklTheme();
  const shown = ids.map((id) => categoryById(id)).filter((c): c is NonNullable<ReturnType<typeof categoryById>> => c !== undefined);
  if (shown.length === 0) return null;
  return (
    <View style={styles.interests} accessibilityLabel={`Into ${shown.map((c) => c.name).join(', ')}`}>
      {shown.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => router.navigate({ pathname: '/explore', params: { category: c.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${c.name}. Opens Explore`}
          style={({ pressed }) => [styles.interest, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[styles.interestText, { color: t.ink }]}>{`${c.emoji} ${c.short}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Your soonest upcoming ticket ("Your next plan · Tomorrow"); tap for Tickets. Nothing when there's none. */
function NextPlan() {
  const t = useNiklTheme();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => (userId ? fetchWallet(userId) : Promise.resolve({ bookings: [], savedAt: null })), [userId]);
  const wallet = useFocusData(userId ? `bookings:${userId}:next` : null, load);
  const now = useNow(false);
  const next = (wallet.data?.bookings ?? [])
    .filter((b) => b.occurrence_status !== 'cancelled' && bookingSection({ ...b, ticket_count: b.tickets.length }, now) === 'upcoming')
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())[0];
  if (!next) return null;
  const when = relativeDay(next.starts_at, now);
  const place = placeLabel(next.venue_name, next.area);
  return (
    <Pressable
      onPress={() => router.navigate('/tickets')}
      accessibilityRole="button"
      accessibilityLabel={`Your next plan, ${when}: ${next.event_title}, ${formatEventTime(next.starts_at)}${place ? `, ${place}` : ''}`}
      accessibilityHint="Opens your tickets"
      style={({ pressed }) => [styles.next, { borderColor: t.hair, backgroundColor: t.surface, opacity: pressed ? 0.85 : 1 }]}>
      <PosterTile posterUrl={next.poster_url} category={next.category} emojiSize={22} recyclingKey={`next-${next.booking_id}`} style={styles.nextPoster} />
      <View style={styles.nextText}>
        <Text style={[styles.nextLabel, { color: t.accent }]}>{`Your next plan · ${when}`}</Text>
        <Text style={[styles.nextTitle, { color: t.ink }]} numberOfLines={1}>
          {next.event_title}
        </Text>
        <Text style={[styles.nextMeta, { color: t.muted }]} numberOfLines={1}>
          {[formatEventTime(next.starts_at), place].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Icon name={ICONS.ticket} size={22} color={t.ink} />
    </Pressable>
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

  if (saves.loading || explore.loading) {
    return <ActivityIndicator color={t.muted} accessibilityLabel="Loading saved events" style={{ marginVertical: space.lg }} />;
  }
  if ((saves.failed && !saves.data) || (explore.error && explore.rows.length === 0)) {
    return (
      <EmptyState emoji="📡" title="Couldn’t load your saved events" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: retry }} />
    );
  }
  if (saved.length === 0) {
    return (
      <EmptyState
        emoji="🔖"
        title="Nothing saved yet"
        body="Tap the bookmark on a post or an event to keep it here for later."
        action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
      />
    );
  }
  return (
    <View style={styles.saved}>
      {saved.map((e) => (
        <EventCard key={e.event_id} event={e} />
      ))}
    </View>
  );
}

/** Grey shapes where the profile header will be. */
function HeaderSkeleton() {
  return (
    <View style={styles.skeleton}>
      <View style={styles.skeletonRow}>
        <Skeleton width={82} height={82} round />
        <View style={styles.skeletonStats}>
          <Skeleton width={52} height={34} />
          <Skeleton width={52} height={34} />
          <Skeleton width={52} height={34} />
        </View>
      </View>
      <Skeleton width="45%" height={16} />
      <Skeleton width="70%" height={14} />
    </View>
  );
}

/** Grey tiles where the grid will be. */
function GridSkeleton({ width, tall = false }: { width: number; tall?: boolean }) {
  const size = Math.floor((width - GRID_GAP * 2) / 3);
  const height = tall ? Math.round((size * 16) / 9) : size;
  return (
    <View style={styles.grid} accessibilityLabel="Loading" accessible>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} width={size} height={height} style={{ borderRadius: 0 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: space.xxl },
  plain: { flexGrow: 1, padding: space.lg, paddingTop: space.sm, gap: space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, minHeight: touchTarget + 12 },
  title: { flex: 1, fontSize: fontSize.xxl, fontWeight: '700', letterSpacing: -0.4 },
  grow: { flex: 1, minWidth: 0 },
  head: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.lg, gap: space.md },
  basics: { gap: 2 },
  name: { fontWeight: '700' },
  tabBody: { paddingTop: GRID_GAP },
  pad: { padding: space.lg },
  saved: { gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  addBio: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', minHeight: 32 },
  addBioText: { fontSize: fontSize.sm, fontWeight: '600' },
  interests: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  interest: { borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 5 },
  interestText: { fontSize: fontSize.sm, fontWeight: '600' },
  next: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.sm },
  nextPoster: { width: 52, height: 52, borderRadius: radius.md },
  nextText: { flex: 1, minWidth: 0, gap: 2 },
  nextLabel: { fontSize: fontSize.xs + 1, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  nextTitle: { fontSize: fontSize.md, fontWeight: '700' },
  nextMeta: { fontSize: fontSize.sm },
  momentEmpty: { alignItems: 'center', justifyContent: 'center' },
  momentNote: { position: 'absolute', left: 4, right: 4, bottom: 4, borderRadius: radius.sm, paddingVertical: 3, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  momentNoteText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '700' },
  momentPlay: { position: 'absolute', top: 6, right: 6 },
  skeleton: { gap: space.sm },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.xs },
  skeletonStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
});
