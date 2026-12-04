import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, type CategoryId } from '@nikl/utils';
import { FilterChip } from '@/components/chip';
import { EmptyState, T } from '@/components/ui';
import { useClubDirectory, type DirectoryClub } from '@/lib/clubs';
import { adjustCount, useSocial } from '@/lib/social';
import { fontSize, space, touchTarget, useNiklTheme } from '@/theme';
import { ClubRow } from './club-row';
import { SearchBox } from './search-box';

/** The search runs once typing pauses for this long. */
const SEARCH_DELAY_MS = 350;

/**
 * Explore → Clubs: every approved club, most followed first, with search, category chips and
 * Follow. Loads 20 at a time as the list scrolls. Follow asks people who aren't logged in to log in.
 */
export function ClubDirectory() {
  const t = useNiklTheme();
  const social = useSocial();
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  const [category, setCategory] = useState<CategoryId | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), query.trim() ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [query]);

  const dir = useClubDirectory(settled, category);
  const filtering = Boolean(settled.trim() || category);

  const clearFilters = () => {
    setQuery('');
    setSettled('');
    setCategory(null);
  };
  const follow = (club: DirectoryClub, on: boolean) => social.setFollow(club.club_id, on);

  let body;
  if (!dir.connected) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet, so there are no clubs to show." />
      </View>
    );
  } else if (dir.loading) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading clubs" />
      </View>
    );
  } else if (dir.error && dir.rows.length === 0) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load clubs" body={dir.error} action={{ label: 'Try again', onPress: dir.refresh }} />
      </View>
    );
  } else {
    body = (
      <FlatList
        data={dir.rows}
        extraData={social}
        keyExtractor={(c) => c.club_id}
        renderItem={({ item }) => {
          const following = social.isFollowing(item.club_id, item.following, dir.fetchedAt);
          return <ClubRow club={item} following={following} followers={adjustCount(item.followers, item.following, following)} onFollow={follow} />;
        }}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        onEndReached={dir.hasMore && !dir.moreError ? dir.loadMore : undefined}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={dir.refreshing} onRefresh={dir.refresh} tintColor={t.muted} colors={[t.accent]} />}
        ListHeaderComponent={
          dir.error || dir.searching ? (
            <View style={styles.status}>
              {dir.searching && <ActivityIndicator size="small" color={t.muted} accessibilityLabel="Searching clubs" />}
              {dir.error && (
                <T variant="small" style={{ color: t.warn }} accessibilityLiveRegion="polite">
                  Couldn’t refresh. Showing what we had.
                </T>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          dir.searching ? undefined : filtering ? (
            <EmptyState emoji="🔍" title="No clubs match" body="Try another word or a different category." action={{ label: 'Clear filters', onPress: clearFilters }} />
          ) : (
            <EmptyState emoji="🌱" title="No clubs yet" body="Clubs are joining Nikl. Check back soon." />
          )
        }
        ListFooterComponent={
          dir.loadingMore ? (
            <ActivityIndicator style={styles.footer} color={t.muted} accessibilityLabel="Loading more clubs" />
          ) : dir.moreError ? (
            <Pressable onPress={dir.loadMore} accessibilityRole="button" style={styles.retry}>
              <Text style={{ color: t.ink, fontSize: fontSize.md, fontWeight: '600' }}>Couldn’t load more. Try again</Text>
            </Pressable>
          ) : undefined
        }
      />
    );
  }

  return (
    <View style={styles.flex}>
      <View style={styles.searchWrap}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search clubs" label="Search clubs by name, kind or area" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        <FilterChip label="All" selected={category === null} onPress={() => setCategory(null)} accessibilityLabel="All categories" />
        {CATEGORIES.map((c) => (
          <FilterChip
            key={c.id}
            label={c.short}
            emoji={c.emoji}
            selected={category === c.id}
            onPress={() => setCategory(category === c.id ? null : c.id)}
            accessibilityLabel={c.name}
          />
        ))}
      </ScrollView>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.md },
  chipsScroll: { flexGrow: 0 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, alignItems: 'center' },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  footer: { marginVertical: space.lg },
  retry: { minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', marginVertical: space.sm },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
