import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORIES, TIME_FILTERS, categoryById, formatEventDay, formatEventTime, inTimeWindow, stackBySpot, type CategoryId, type TimeFilter } from '@nikl/utils';
import { FilterChip } from '@/components/chip';
import { ClubDirectory } from '@/components/clubs/club-directory';
import { PeopleDirectory } from '@/components/people-directory';
import { SearchBox } from '@/components/clubs/search-box';
import { EventCard, PosterTile } from '@/components/event-card';
import { EventsMap, mapTokenAvailable, type MapPoint } from '@/components/events-map';
import { Icon, ICONS } from '@/components/icon';
import { Sheet, SheetRow, SheetTitle } from '@/components/sheet';
import { EmptyState, T } from '@/components/ui';
import { searchLengthBucket, track } from '@/lib/analytics';
import { matchesQuery, placeLabel, priceLabel, useExploreEvents, type ExploreEvent } from '@/lib/explore';
import { useKeyboardVisible } from '@/lib/keyboard';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const parseCategory = (raw?: string): CategoryId | null => (raw && categoryById(raw) ? (raw as CategoryId) : null);
const parseWhen = (raw?: string): TimeFilter => TIME_FILTERS.find((f) => f.id === raw)?.id ?? 'any';
type Section = 'events' | 'clubs' | 'people';
const parseSection = (raw?: string): Section => (raw === 'clubs' || raw === 'people' ? raw : 'events');

/** A search counts once the person stops typing for this long. */
const SEARCH_SETTLE_MS = 1500;

/**
 * Explore (founder, 4 Dec 2026; D14) has three parts, picked with the tabs at the top:
 * - Events: everything on in the next 60 days, on a map (with a swipeable row of cards that follows
 *   the pins) or in a list grouped by day; search, a When menu, Free and categories.
 * - Clubs: every approved club, to browse and follow.
 * - People: search people by name or @username, and people you may know (P53).
 * Links can open either one and preselect filters: /explore?category=music, /explore?when=weekend,
 * /explore?tab=clubs, /explore?tab=people.
 */
export default function ExploreScreen() {
  const t = useNiklTheme();
  const params = useLocalSearchParams<{ tab?: string; category?: string; when?: string }>();
  const [section, setSection] = useState<Section>(() => parseSection(params.tab));
  // Clubs and People load the first time they're opened, then stay, so switching back and forth keeps their place.
  const [opened, setOpened] = useState({ clubs: section === 'clubs', people: section === 'people' });

  // Follow new links even when this tab is already open.
  // A link with event filters (from Home) opens Events.
  const [seenLink, setSeenLink] = useState({ tab: params.tab, category: params.category, when: params.when });
  if (seenLink.tab !== params.tab || seenLink.category !== params.category || seenLink.when !== params.when) {
    const eventFilters = (params.category && params.category !== seenLink.category) || (params.when && params.when !== seenLink.when);
    setSeenLink({ tab: params.tab, category: params.category, when: params.when });
    if ((params.tab === 'clubs' || params.tab === 'people') && params.tab !== seenLink.tab) {
      const tab = params.tab;
      setSection(tab);
      setOpened((o) => ({ ...o, [tab]: true }));
    } else if (eventFilters) {
      setSection('events');
    }
  }

  const pickSection = (next: Section) => {
    setSection(next);
    if (next !== 'events') setOpened((o) => ({ ...o, [next]: true }));
    router.setParams({ tab: next === 'events' ? undefined : next });
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      {/* The tabs are the title: Events · Clubs. */}
      <View style={[styles.tabs, { borderBottomColor: t.hair }]} accessibilityRole="tablist">
        {(
          [
            ['events', 'Events'],
            ['clubs', 'Clubs'],
            ['people', 'People'],
          ] as const
        ).map(([id, label]) => {
          const on = section === id;
          return (
            <Pressable key={id} onPress={() => pickSection(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={styles.tab}>
              <Text style={[styles.tabText, { color: on ? t.ink : t.muted }]}>{label}</Text>
              <View style={[styles.tabLine, { backgroundColor: on ? t.ink : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.flex, section !== 'events' && styles.hidden]}>
        <ExploreEvents category={params.category} when={params.when} />
      </View>
      {opened.clubs && (
        <View style={[styles.flex, section !== 'clubs' && styles.hidden]}>
          <ClubDirectory />
        </View>
      )}
      {opened.people && (
        <View style={[styles.flex, section !== 'people' && styles.hidden]}>
          <PeopleDirectory />
        </View>
      )}
    </SafeAreaView>
  );
}

/** The day heading for an event: "Today", "Tomorrow" or "Sat, 14 Dec" (India time). */
function dayHeading(startsAt: string, now: number): string {
  const day = formatEventDay(startsAt);
  if (day === formatEventDay(new Date(now))) return 'Today';
  if (day === formatEventDay(new Date(now + 24 * 60 * 60 * 1000))) return 'Tomorrow';
  return day;
}

/** A card in the map's swipeable row: poster, when, title, place and price. */
function MapCard({ event: e, width, selected }: { event: ExploreEvent; width: number; selected: boolean }) {
  const t = useNiklTheme();
  const place = placeLabel(e.venue_name, e.area);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[slug]', params: { slug: e.slug } })}
      accessibilityRole="button"
      accessibilityLabel={[e.title, `${formatEventDay(e.starts_at)} ${formatEventTime(e.starts_at)}`, place, priceLabel(e)].filter(Boolean).join(', ')}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [
        styles.mapCard,
        { width, backgroundColor: t.surface, borderColor: selected ? t.ink : t.hair, opacity: pressed ? 0.9 : 1 },
      ]}>
      <PosterTile posterUrl={e.poster_url} category={e.category} recyclingKey={`map-${e.event_id}`} style={styles.mapPoster} />
      <View style={styles.mapCardText}>
        <Text style={[styles.mapWhen, { color: t.accent }]} numberOfLines={1}>
          {`${formatEventDay(e.starts_at)} · ${formatEventTime(e.starts_at)}`}
        </Text>
        <Text style={[styles.mapTitle, { color: t.ink }]} numberOfLines={2}>
          {e.title}
        </Text>
        <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
          {[place, priceLabel(e)].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

const CARD_GAP = space.sm;

/**
 * Explore → Events. Opens on the map (DECISIONS.md D4): the native map in Nikl's own builds, the
 * lighter WebView map in Expo Go, and the list when there's no Mapbox token.
 */
function ExploreEvents(params: { category?: string; when?: string }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const { connected, loading, refreshing, error, rows, fetchedAt, refresh } = useExploreEvents();
  const [view, setView] = useState<'map' | 'list'>(EventsMap ? 'map' : 'list');

  const [query, setQuery] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [category, setCategory] = useState(() => parseCategory(params.category));
  const [when, setWhen] = useState(() => parseWhen(params.when));
  const [whenOpen, setWhenOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // While typing a search the cards step aside, instead of riding up with the keyboard (founder).
  const typing = useKeyboardVisible();

  // Follow new links from Home even when this tab is already open.
  const [seen, setSeen] = useState({ category: params.category, when: params.when });
  if (seen.category !== params.category || seen.when !== params.when) {
    if (seen.category !== params.category) setCategory(parseCategory(params.category));
    if (seen.when !== params.when) setWhen(parseWhen(params.when));
    setSeen({ category: params.category, when: params.when });
  }

  const pickCategory = (id: CategoryId) => {
    const next = category === id ? null : id;
    setCategory(next);
    router.setParams({ category: next ?? undefined });
  };
  const pickWhen = (id: TimeFilter) => {
    setWhen(id);
    setWhenOpen(false);
    router.setParams({ when: id === 'any' ? undefined : id });
  };
  const clearFilters = () => {
    setQuery('');
    setFreeOnly(false);
    setCategory(null);
    setWhen('any');
    router.setParams({ category: undefined, when: undefined });
  };

  const filtered = useMemo(
    () =>
      rows.filter(
        (e) =>
          (!category || e.category === category) &&
          (!freeOnly || e.is_free || e.min_price_paise === 0) &&
          (when === 'any' || (fetchedAt !== null && inTimeWindow(e.starts_at, e.ends_at, when, fetchedAt))) &&
          matchesQuery(e, query),
      ),
    [rows, category, freeOnly, when, fetchedAt, query],
  );
  const filtering = Boolean(category || freeOnly || when !== 'any' || query.trim());

  // One "search_used" once typing pauses: only roughly how long the search was, never the words.
  const lastSearch = useRef('');
  useEffect(() => {
    const q = query.trim();
    if (!q || q === lastSearch.current) return;
    const timer = setTimeout(() => {
      lastSearch.current = q;
      track('search_used', { length: searchLengthBucket(q) });
    }, SEARCH_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // Pins for events with a venue pin; events at the same spot get fanned out.
  const pinned = useMemo(() => filtered.filter((e) => e.lat != null && e.lng != null), [filtered]);
  const points: MapPoint[] = useMemo(
    () => stackBySpot(pinned.map((e) => ({ id: e.event_id, lat: e.lat!, lng: e.lng!, category: e.category, title: e.title }))),
    [pinned],
  );
  const noPin = filtered.length - pinned.length;

  // The map's row of cards follows the pins: swiping picks a pin, tapping a pin scrolls to its card.
  const cardWidth = Math.min(width - space.lg * 2 - 28, 420);
  const step = cardWidth + CARD_GAP;
  const cards = useRef<FlatList<ExploreEvent>>(null);
  const shownIndex = useRef(0);
  const selectedIndex = selectedId ? pinned.findIndex((e) => e.event_id === selectedId) : -1;
  useEffect(() => {
    if (selectedIndex < 0 || selectedIndex === shownIndex.current) return;
    shownIndex.current = selectedIndex;
    cards.current?.scrollToOffset({ offset: selectedIndex * step, animated: true });
  }, [selectedIndex, step]);
  const onCardsSettled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.max(0, Math.min(pinned.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
    shownIndex.current = index;
    const event = pinned[index];
    if (event && event.event_id !== selectedId) setSelectedId(event.event_id);
  };

  // The list, by day.
  const now = fetchedAt?.getTime() ?? 0;
  const sections = useMemo(() => {
    const out: { title: string; data: ExploreEvent[] }[] = [];
    filtered.forEach((e) => {
      const title = dayHeading(e.starts_at, now);
      const last = out[out.length - 1];
      if (last && last.title === title) last.data.push(e);
      else out.push({ title, data: [e] });
    });
    return out;
  }, [filtered, now]);

  const whenLabel = TIME_FILTERS.find((f) => f.id === when)?.label ?? 'Any time';
  const countLabel = error
    ? 'Couldn’t refresh. Showing the last list.'
    : rows.length === 0
      ? 'Nothing on in the next 60 days'
      : filtered.length === 0
        ? 'No events match'
        : `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'}${noPin > 0 && view === 'map' ? ` · ${noPin} only in the list` : ''}`;

  let body;
  if (!connected) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet, so there are no events to show." />
      </View>
    );
  } else if (loading) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading events" />
      </View>
    );
  } else if (error && rows.length === 0) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load events" body={error} action={{ label: 'Try again', onPress: refresh }} />
      </View>
    );
  } else if (view === 'map' && EventsMap) {
    body = (
      <View style={styles.mapArea}>
        <EventsMap points={points} selectedId={selectedId} onSelect={setSelectedId} onShowList={() => setView('list')} />
        <View style={styles.mapTop} pointerEvents="box-none">
          <View style={[styles.mapPill, { backgroundColor: t.surface }]}>
            <Text style={[styles.small, { color: error ? t.warn : t.ink, fontWeight: '600' }]} accessibilityLiveRegion="polite">
              {countLabel}
            </Text>
          </View>
          <Pressable
            onPress={refresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh events"
            style={[styles.mapPill, styles.mapRefresh, { backgroundColor: t.surface }]}>
            {refreshing ? <ActivityIndicator size="small" color={t.muted} /> : <Icon name={ICONS.refresh} size={20} />}
          </Pressable>
        </View>
        {pinned.length > 0 ? (
          <FlatList
            ref={cards}
            // Kept (so it remembers where you were) but out of sight while the keyboard is up.
            pointerEvents={typing ? 'none' : 'auto'}
            importantForAccessibility={typing ? 'no-hide-descendants' : 'auto'}
            horizontal
            data={pinned}
            keyExtractor={(e) => e.event_id}
            renderItem={({ item }) => <MapCard event={item} width={cardWidth} selected={item.event_id === selectedId} />}
            style={[styles.mapCards, typing && styles.outOfSight]}
            contentContainerStyle={styles.mapCardsContent}
            ItemSeparatorComponent={CardGap}
            showsHorizontalScrollIndicator={false}
            snapToInterval={step}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            onMomentumScrollEnd={onCardsSettled}
            getItemLayout={(_, index) => ({ length: step, offset: index * step, index })}
            initialNumToRender={3}
            windowSize={5}
          />
        ) : (
          !typing &&
          filtered.length === 0 &&
          rows.length > 0 && (
            <View style={[styles.mapEmpty, { backgroundColor: t.surface, borderColor: t.line }]}>
              <EmptyState emoji="🔍" title="No matches" body="Try fewer filters or another word." action={{ label: 'Clear filters', onPress: clearFilters }} />
            </View>
          )
        )}
      </View>
    );
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.event_id}
        renderItem={({ item }) => (
          <View style={styles.listItem}>
            <EventCard event={item} />
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.dayHeading, { color: t.ink, backgroundColor: t.app }]} accessibilityRole="header">
            {section.title}
          </Text>
        )}
        stickySectionHeadersEnabled
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.muted} colors={[t.accent]} />}
        ListHeaderComponent={
          <View style={styles.listHead}>
            {!mapTokenAvailable && Platform.OS !== 'web' && <T variant="small">The map isn’t set up in this copy of the app, so here’s the list.</T>}
            {filtered.length > 0 && (
              <View style={styles.countRow}>
                <Text style={[styles.small, { color: t.muted }]}>
                  {filtered.length} {filtered.length === 1 ? 'event' : 'events'}
                  {filtering ? '' : ' in the next 60 days'}
                </Text>
                {filtering && (
                  <Pressable onPress={clearFilters} hitSlop={10} accessibilityRole="button">
                    <Text style={[styles.small, { color: t.ink, fontWeight: '700' }]}>Clear filters</Text>
                  </Pressable>
                )}
              </View>
            )}
            {error && (
              <T variant="small" style={{ color: t.warn }} accessibilityLiveRegion="polite">
                {error}
              </T>
            )}
          </View>
        }
        ListEmptyComponent={
          rows.length === 0 ? (
            <EmptyState emoji="🌱" title="Nothing on yet" body="No events in the next 60 days. Clubs are adding plans, so check back soon." />
          ) : (
            <EmptyState
              emoji="🔍"
              title="No matches"
              body="Nothing fits those filters right now. Try fewer filters or another word."
              action={{ label: 'Clear filters', onPress: clearFilters }}
            />
          )
        }
      />
    );
  }

  return (
    <>
      <View style={styles.searchRow}>
        <View style={styles.flex}>
          <SearchBox value={query} onChangeText={setQuery} placeholder="Search events, clubs, places" label="Search events, clubs and places" />
        </View>
        {EventsMap && (
          <Pressable
            onPress={() => setView(view === 'map' ? 'list' : 'map')}
            accessibilityRole="button"
            accessibilityLabel={view === 'map' ? 'Show events as a list' : 'Show events on the map'}
            style={({ pressed }) => [styles.viewToggle, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
            <Icon name={view === 'map' ? ICONS.list : ICONS.map} size={22} />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        <FilterChip
          label={whenLabel}
          selected={when !== 'any'}
          trailingIcon={ICONS.down}
          onPress={() => setWhenOpen(true)}
          accessibilityLabel={`When: ${whenLabel}. Change`}
        />
        <FilterChip label="Free" selected={freeOnly} onPress={() => setFreeOnly((v) => !v)} accessibilityLabel="Free events only" />
        <View style={[styles.divider, { backgroundColor: t.line }]} />
        {CATEGORIES.map((c) => (
          <FilterChip key={c.id} label={c.short} emoji={c.emoji} selected={category === c.id} onPress={() => pickCategory(c.id)} accessibilityLabel={c.name} />
        ))}
      </ScrollView>

      {body}

      <Sheet visible={whenOpen} onClose={() => setWhenOpen(false)} label="When">
        <SheetTitle>When?</SheetTitle>
        {TIME_FILTERS.map((f) => (
          <SheetRow key={f.id} icon={when === f.id ? 'radio-button-on' : 'radio-button-off'} label={f.label} onPress={() => pickWhen(f.id)} />
        ))}
      </Sheet>
    </>
  );
}

function CardGap() {
  return <View style={{ width: CARD_GAP }} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  hidden: { display: 'none' },
  tabs: { flexDirection: 'row', gap: space.xl, paddingHorizontal: space.lg, paddingTop: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { minHeight: touchTarget, justifyContent: 'flex-end' },
  tabText: { fontSize: fontSize.xl, fontWeight: '800', letterSpacing: -0.4, paddingBottom: space.sm },
  tabLine: { height: 3, borderRadius: 2 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  viewToggle: { width: touchTarget, height: touchTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  chipsScroll: { flexGrow: 0 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, alignItems: 'center' },
  divider: { width: 1, height: 22, marginHorizontal: space.xs },
  mapArea: { flex: 1, overflow: 'hidden' },
  mapTop: { position: 'absolute', top: space.md, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.sm },
  mapPill: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.sm - 2, flexShrink: 1, boxShadow: '0 2px 10px rgba(0, 0, 0, 0.14)' },
  mapRefresh: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mapCards: { position: 'absolute', left: 0, right: 0, bottom: space.lg, flexGrow: 0 },
  mapCardsContent: { paddingHorizontal: space.lg },
  outOfSight: { opacity: 0 },
  mapCard: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
  },
  mapPoster: { width: 84, height: 84, borderRadius: radius.md },
  mapCardText: { flex: 1, minWidth: 0, gap: 3, justifyContent: 'center', paddingRight: space.xs },
  mapWhen: { fontSize: fontSize.sm, fontWeight: '700' },
  mapTitle: { fontSize: fontSize.md + 1, fontWeight: '700', letterSpacing: -0.2 },
  mapEmpty: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.sm },
  small: { fontSize: fontSize.sm },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, flexGrow: 1 },
  listHead: { gap: space.xs, marginBottom: space.xs },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayHeading: { fontSize: fontSize.lg, fontWeight: '800', letterSpacing: -0.2, paddingTop: space.md, paddingBottom: space.sm },
  listItem: { marginBottom: space.md },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
