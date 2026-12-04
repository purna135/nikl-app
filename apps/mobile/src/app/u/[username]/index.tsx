import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CityPassport, PassportSummary } from '@/components/passport';
import { GRID_GAP, Interests, MomentGrid, PersonPostGrid, ProfileAction, ProfileActions, ProfileHeader, ProfileTabs } from '@/components/people';
import { ContentMenu, useContentMenu } from '@/components/safety';
import { Icon, ICONS } from '@/components/icon';
import { Button, EmptyState, IconAction, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useFocusData } from '@/lib/focus-data';
import { usePersonProfile, type PersonData, type PersonProfile } from '@/lib/people';
import { fetchPersonMoments } from '@/lib/profile';
import { setBlock, useHidden } from '@/lib/safety';
import { adjustCount, useSocial } from '@/lib/social';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

/** A person's profile: who they are, follow, their posts. Report and block from the ••• button. */
export default function PersonScreen() {
  const t = useNiklTheme();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { connected, loading, refreshing, data, failed, fetchedAt, refresh } = usePersonProfile(username);
  const hidden = useHidden();
  const menu = useContentMenu();
  const profile = data?.profile ?? null;
  // Blocked on this phone since the profile loaded: show it as blocked straight away.
  const blocked = Boolean(profile && (profile.blocked_by_me || hidden.users.has(profile.user_id)));

  let body;
  if (!connected) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />
      </View>
    );
  } else if (loading || (refreshing && !data)) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading profile" />
      </View>
    );
  } else if (!data || fetchedAt === null) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load this profile" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: refresh }} />
      </View>
    );
  } else if (!profile) {
    body = (
      <View style={styles.pad}>
        <EmptyState
          emoji="🔍"
          title="We couldn’t find this person"
          body="They may have changed their username, or the account isn’t available."
          action={{ label: 'Go to Home', onPress: () => router.navigate('/') }}
        />
      </View>
    );
  } else if (blocked) {
    body = <BlockedBody profile={profile} onChanged={refresh} />;
  } else {
    body = <PersonBody profile={profile} data={data} fetchedAt={fetchedAt} failed={failed} refreshing={refreshing} onRefresh={refresh} />;
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar
        title={profile ? profile.username : (username ?? '')}
        right={
          profile && !profile.is_me ? (
            <IconAction
              icon={ICONS.more}
              label="More options"
              hint="Report or block"
              onPress={() =>
                menu.open({
                  type: 'user',
                  id: profile.user_id,
                  mine: false,
                  handle: profile.username,
                  person: { id: profile.user_id, handle: profile.username },
                  blocked,
                })
              }
            />
          ) : undefined
        }
      />
      {body}
      <ContentMenu target={menu.target} onClose={menu.close} onDone={refresh} />
    </SafeAreaView>
  );
}

type PersonTab = 'posts' | 'moments' | 'passport';

const PERSON_TABS = [
  { key: 'posts', label: 'Posts', icon: 'grid-outline', iconOn: 'grid' },
  { key: 'moments', label: 'Moments', icon: 'play-circle-outline', iconOn: 'play-circle' },
  { key: 'passport', label: 'City Passport', icon: 'ribbon-outline', iconOn: 'ribbon' },
] as const;

/**
 * Someone's profile, laid out like your own (founder, 4 Dec 2026; D19): photo with name and counts,
 * bio, "Follows you" and interests, a Follow button in the same style as Edit profile, their City
 * Passport card, then Posts and City Passport tabs.
 */
function PersonBody({
  profile,
  data,
  fetchedAt,
  failed,
  refreshing,
  onRefresh,
}: {
  profile: PersonProfile;
  data: PersonData;
  fetchedAt: number;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useNiklTheme();
  const social = useSocial();
  const { width } = useWindowDimensions();
  const hidden = useHidden();
  const [tab, setTab] = useState<PersonTab>('posts');
  const following = social.isFollowingUser(profile.user_id, profile.i_follow, fetchedAt);
  const followers = adjustCount(profile.followers, profile.i_follow, following);
  const posts = data.posts.filter((p) => !hidden.posts.has(p.id));
  const name = profile.name ?? profile.username;
  const followLabel = following ? 'Following' : profile.follows_me ? 'Follow back' : 'Follow';

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.muted} colors={[t.accent]} />}>
      <View style={styles.headPad}>
        <ProfileHeader
          profile={profile}
          posts={posts.length}
          followers={followers}
          about={<Interests ids={profile.interests ?? []} />}>
          {profile.is_me ? (
            <ProfileActions>
              <ProfileAction icon={ICONS.person} label="Go to your profile" onPress={() => router.navigate('/profile')} />
            </ProfileActions>
          ) : (
            <ProfileActions>
              <ProfileAction
                icon={following ? ICONS.check : 'person-add-outline'}
                label={followLabel}
                tone={following ? 'quiet' : 'ink'}
                toggled={following}
                spoken={`Follow ${name}`}
                onPress={() => social.setFollowUser(profile.user_id, !following)}
              />
              {profile.follows_me && (
                <View style={[styles.followsYou, { backgroundColor: t.surface2 }]} accessible accessibilityLabel={`${name} follows you`}>
                  <Icon name="people-outline" size={15} color={t.muted} />
                  <Text style={[styles.followsYouText, { color: t.muted }]}>Follows you</Text>
                </View>
              )}
            </ProfileActions>
          )}
          {failed && (
            <T variant="small" style={{ color: t.warn }} accessibilityLiveRegion="polite">
              Couldn’t refresh. Showing what we had.
            </T>
          )}
        </ProfileHeader>
        <View style={styles.passport}>
          <PassportSummary username={profile.username} onOpen={() => setTab('passport')} />
        </View>
      </View>

      <ProfileTabs tabs={[...PERSON_TABS]} value={tab} onChange={setTab} />
      <View style={styles.tabBody}>
        {tab === 'passport' ? (
          <View style={styles.pad}>
            <CityPassport username={profile.username} own={profile.is_me} />
          </View>
        ) : tab === 'moments' ? (
          <PersonMoments username={profile.username} width={width} />
        ) : posts.length === 0 ? (
          <T variant="muted" style={styles.none}>
            {profile.is_me ? 'You haven’t posted yet.' : 'No posts yet.'}
          </T>
        ) : (
          <PersonPostGrid posts={posts} width={width} own={profile.is_me} />
        )}
      </View>
    </ScrollView>
  );
}

/** Someone's Moments (short videos), three to a row; tap one to play it. */
function PersonMoments({ username, width }: { username: string; width: number }) {
  const t = useNiklTheme();
  const { session } = useAuth();
  const load = useCallback(() => fetchPersonMoments(username), [username]);
  const moments = useFocusData(`person-moments:${session?.user.id ?? 'guest'}:${username.toLowerCase()}`, load);
  if (moments.loading) return <ActivityIndicator color={t.muted} style={styles.spinner} accessibilityLabel="Loading Moments" />;
  if (!moments.data) {
    return (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load Moments" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: moments.refresh }} />
      </View>
    );
  }
  if (moments.data.length === 0) {
    return (
      <T variant="muted" style={styles.none}>
        No Moments yet.
      </T>
    );
  }
  return <MomentGrid moments={moments.data} width={width} />;
}

/** You blocked this person: nothing of theirs shows until you unblock them. */
function BlockedBody({ profile, onChanged }: { profile: PersonProfile; onChanged: () => void }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const unblock = async () => {
    setBusy(true);
    setProblem(null);
    const failed = await setBlock(profile.user_id, false);
    setBusy(false);
    if (failed) setProblem(failed);
    else onChanged();
  };
  return (
    <View style={styles.pad}>
      <EmptyState emoji="⛔" title={`You blocked @${profile.username}`} body="You can’t see each other’s posts, stories or profiles. They don’t know you blocked them." />
      <View style={styles.unblock}>
        <Button label={`Unblock @${profile.username}`} kind="secondary" busy={busy} onPress={unblock} />
        {problem && (
          <Text style={{ color: t.like, fontSize: fontSize.md }} accessibilityLiveRegion="polite">
            {problem}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingBottom: space.xxl },
  headPad: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.lg },
  passport: { marginTop: space.md },
  followsYou: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, borderRadius: radius.md },
  followsYouText: { fontSize: fontSize.sm + 0.5, fontWeight: '700' },
  spinner: { marginTop: space.xl },
  tabBody: { paddingTop: GRID_GAP },
  none: { textAlign: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg },
  pad: { padding: space.lg },
  unblock: { gap: space.sm, marginTop: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
