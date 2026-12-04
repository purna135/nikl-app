import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { SearchBox } from '@/components/clubs/search-box';
import { openPerson } from '@/components/feed';
import { Icon, ICONS } from '@/components/icon';
import { FollowButton, PersonAvatar } from '@/components/social';
import { EmptyState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { usePeopleSearch, usePeopleSuggestions, type FoundPerson } from '@/lib/people-search';
import { useSocial } from '@/lib/social';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Tells friends about Nikl (the app link joins once it's in the stores). */
function inviteToNikl() {
  Share.share({ message: 'I’m finding things to do in Bhubaneswar on Nikl: events, workshops and clubs. Join me there!' }).catch(() => {});
}

/**
 * Explore → People (founder, 4 Dec 2026; P53): search by name or @username, and "People you may
 * know" (who follows you, friends of friends, people at the same events, the same interests). A
 * Follow (or Follow back) on each. Logged-in people only.
 */
export function PeopleDirectory() {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const [query, setQuery] = useState('');
  const search = usePeopleSearch(query);
  const suggestions = usePeopleSuggestions();
  const searching = !search.tooShort;

  if (!authLoading && !session) {
    return (
      <View style={styles.pad}>
        <EmptyState emoji="👋" title="Find your friends on Nikl" body="Log in to search for people and see who you may know." action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }} />
      </View>
    );
  }

  const rows = searching ? search.rows : (suggestions.data ?? []);
  const fetchedAt = searching ? search.fetchedAt : suggestions.fetchedAt;
  const loading = searching ? search.searching : suggestions.loading;

  let empty;
  if (loading) {
    empty = <ActivityIndicator color={t.muted} style={styles.spinner} accessibilityLabel={searching ? 'Searching people' : 'Loading suggestions'} />;
  } else if (searching && search.failed) {
    empty = <EmptyState emoji="📡" title="Couldn’t search" body="Check your internet connection and try again." />;
  } else if (searching) {
    empty = <EmptyState emoji="🔍" title="No one by that name" body="Try their @username, or invite them to Nikl." action={{ label: 'Invite friends', onPress: inviteToNikl }} />;
  } else if (suggestions.failed && !suggestions.data) {
    empty = <EmptyState emoji="📡" title="Couldn’t load suggestions" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: suggestions.refresh }} />;
  } else {
    empty = (
      <EmptyState
        emoji="🤝"
        title="No suggestions yet"
        body="Follow a few people, or go to an event, and people you may know show up here. You can search by name too."
        action={{ label: 'Invite friends', onPress: inviteToNikl }}
      />
    );
  }

  return (
    <View style={styles.flex}>
      <View style={styles.searchWrap}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search people by name or @username" label="Search people by name or username" />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(p) => p.user_id}
        renderItem={({ item }) => <PersonRow person={item} fetchedAt={fetchedAt} />}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={searching ? undefined : <RefreshControl refreshing={suggestions.refreshing} onRefresh={suggestions.refresh} tintColor={t.muted} colors={[t.accent]} />}
        ListHeaderComponent={
          rows.length > 0 ? (
            <Text style={[styles.heading, { color: t.ink }]} accessibilityRole="header">
              {searching ? 'People' : 'People you may know'}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={<View style={styles.emptyPad}>{empty}</View>}
        ListFooterComponent={
          !searching && rows.length > 0 ? (
            <Pressable
              onPress={inviteToNikl}
              accessibilityRole="button"
              style={({ pressed }) => [styles.invite, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
              <View style={[styles.inviteIcon, { backgroundColor: t.accentSoft }]}>
                <Icon name="person-add-outline" size={20} color={t.accent} />
              </View>
              <View style={styles.text}>
                <Text style={[styles.name, { color: t.ink }]}>Invite friends to Nikl</Text>
                <Text style={[styles.sub, { color: t.muted }]}>Plans are better together.</Text>
              </View>
              <Icon name={ICONS.chevron} size={18} color={t.muted} />
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}

/** One person: photo, name, @username and why they're here, and Follow (or Follow back). */
function PersonRow({ person: p, fetchedAt }: { person: FoundPerson; fetchedAt: number | null }) {
  const t = useNiklTheme();
  const social = useSocial();
  const following = social.isFollowingUser(p.user_id, p.i_follow, fetchedAt);
  const sub = [`@${p.username}`, p.reason].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { borderBottomColor: t.hair }]}>
      <Pressable
        onPress={() => openPerson(p.username)}
        accessibilityRole="link"
        accessibilityLabel={[p.name, `@${p.username}`, p.reason].filter(Boolean).join(', ')}
        accessibilityHint="Opens their profile"
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
        <PersonAvatar name={p.name} avatarUrl={p.avatar_url} seed={p.user_id} size={50} />
        <View style={styles.text}>
          <Text style={[styles.name, { color: t.ink }]} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
            {sub}
          </Text>
        </View>
      </Pressable>
      <FollowButton
        size="sm"
        name={p.name}
        following={following}
        label={p.follows_me ? 'Follow back' : 'Follow'}
        onPress={() => social.setFollowUser(p.user_id, !following)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: space.lg },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
  heading: { fontSize: fontSize.lg, fontWeight: '800', paddingTop: space.lg, paddingBottom: space.xs },
  spinner: { marginTop: space.xxl },
  emptyPad: { paddingTop: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget + space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: fontSize.md + 1, fontWeight: '700' },
  sub: { fontSize: fontSize.sm },
  invite: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, marginTop: space.lg },
  inviteIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
