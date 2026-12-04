import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { formatEventWhen } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { T } from '@/components/ui';
import { placeLabel, priceLabel, useExploreEvents, type ExploreEvent } from '@/lib/explore';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

/**
 * Home's "Featured" strip (DECISIONS.md P38): events Nikl's team is featuring, under the stories.
 * One featured event fills the width as a banner; several become a swipeable row of banners that
 * snap into place, with a peek of the next one and dots for where you are. Shows nothing when
 * nothing is featured. The cards come from the Explore list (upcoming public events).
 */
export function FeaturedRow({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return <FeaturedCards key={ids.join(',')} ids={ids} />;
}

/** How much of the next banner shows at the right edge. */
const PEEK = 28;

function FeaturedCards({ ids }: { ids: string[] }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const explore = useExploreEvents();
  const [page, setPage] = useState(0);
  const byId = new Map(explore.rows.map((e) => [e.event_id, e]));
  const events = ids.map((id) => byId.get(id)).filter((e): e is ExploreEvent => e !== undefined);
  if (events.length === 0) return null;

  const single = events.length === 1;
  const full = width - space.lg * 2;
  const cardWidth = single ? full : full - PEEK;
  const step = cardWidth + space.md;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / step);
    if (next !== page) setPage(Math.max(0, Math.min(events.length - 1, next)));
  };

  return (
    <View style={[styles.section, { borderBottomColor: t.hair }]}>
      <T variant="heading" accessibilityRole="header" style={styles.title}>
        Featured
      </T>
      {single ? (
        <View style={styles.pad}>
          <Banner event={events[0]} width={cardWidth} />
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={step}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            onScroll={onScroll}
            scrollEventThrottle={32}
            contentContainerStyle={styles.cards}>
            {events.map((e) => (
              <Banner key={e.event_id} event={e} width={cardWidth} />
            ))}
          </ScrollView>
          <View style={styles.dots} accessible accessibilityLabel={`Featured event ${page + 1} of ${events.length}`}>
            {events.map((e, i) => (
              <View key={e.event_id} style={[styles.dot, { backgroundColor: i === page ? t.ink : t.hair }, i === page && styles.dotOn]} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** A featured event: its poster edge to edge, with when, title and the club on a soft shade. */
function Banner({ event: e, width }: { event: ExploreEvent; width: number }) {
  const place = placeLabel(e.venue_name, e.area);
  const label = [e.title, formatEventWhen(e.starts_at), place, priceLabel(e), `by ${e.club_name}`].filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[slug]', params: { slug: e.slug } })}
      accessibilityRole="button"
      accessibilityLabel={`Featured: ${label}`}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [styles.banner, { width, opacity: pressed ? 0.9 : 1 }]}>
      <PosterTile posterUrl={e.poster_url} category={e.category} emojiSize={56} recyclingKey={`featured-${e.event_id}`} style={StyleSheet.absoluteFill} />
      <View style={styles.shade} />
      <View style={styles.bannerText}>
        <Text style={styles.bannerWhen} numberOfLines={1}>
          {formatEventWhen(e.starts_at)}
        </Text>
        <Text style={styles.bannerTitle} numberOfLines={2}>
          {e.title}
        </Text>
        <Text style={styles.bannerMeta} numberOfLines={1}>
          {[e.club_name, priceLabel(e)].join('  ·  ')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: space.md, paddingBottom: space.lg, gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { paddingHorizontal: space.lg },
  pad: { paddingHorizontal: space.lg },
  cards: { paddingHorizontal: space.lg, gap: space.md },
  banner: { aspectRatio: 16 / 10, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end' },
  // Darker towards the bottom, so white text reads on any poster.
  shade: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.72) 100%)' },
  bannerText: { padding: space.md, gap: 2 },
  bannerWhen: { color: '#FFFFFF', opacity: 0.9, fontSize: fontSize.sm, fontWeight: '600' },
  bannerTitle: { color: '#FFFFFF', fontSize: fontSize.lg + 2, fontWeight: '700', letterSpacing: -0.3, lineHeight: 23 },
  bannerMeta: { color: '#FFFFFF', opacity: 0.85, fontSize: fontSize.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { width: 16 },
});
