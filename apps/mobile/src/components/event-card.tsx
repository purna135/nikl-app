import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { formatEventWhen } from '@nikl/utils';
import { VerifiedTick } from '@/components/social';
import { categoryLook, placeLabel, priceLabel, type ExploreEvent } from '@/lib/explore';
import { fontSize, radius, space, useNiklTheme } from '@/theme';
import { onDevMachine } from '@/lib/dev-host';

/**
 * The event's poster, or a soft category-coloured tile with its emoji when there is none.
 * Hidden from screen readers (the card around it says what it is) unless it gets a `label`.
 */
export function PosterTile({
  posterUrl,
  category,
  emojiSize = 30,
  contentFit = 'cover',
  recyclingKey,
  label,
  style,
}: {
  posterUrl: string | null;
  category: string;
  emojiSize?: number;
  contentFit?: 'cover' | 'contain';
  recyclingKey?: string;
  /** Read out for a poster shown on its own (e.g. at the top of the event screen). */
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useNiklTheme();
  const look = categoryLook(category);
  return (
    <View
      style={[styles.poster, { backgroundColor: posterUrl ? t.surface2 : t.tints[look.tint] }, style]}
      {...(label
        ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label }
        : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const })}>
      {posterUrl ? (
        <Image
          source={{ uri: onDevMachine(posterUrl) }}
          style={StyleSheet.absoluteFill}
          contentFit={contentFit}
          transition={150}
          recyclingKey={recyclingKey ?? posterUrl}
          cachePolicy="memory-disk"
        />
      ) : (
        <Text style={{ fontSize: emojiSize }}>{look.emoji}</Text>
      )}
    </View>
  );
}

function openEvent(slug: string) {
  router.push({ pathname: '/event/[slug]', params: { slug } });
}

/** Booking (or a free RSVP) for an event's next date. */
export function openBooking(slug: string) {
  router.push({ pathname: '/book/[slug]', params: { slug } });
}

/** "Book" for paid events, "RSVP" for free ones. */
export const bookLabel = (e: { is_free: boolean | null; min_price_paise: number | null }) =>
  priceLabel({ is_free: e.is_free ?? false, min_price_paise: e.min_price_paise }) === 'Free' ? 'RSVP' : 'Book';

/** "Only 3 spots left" / "Full" when it matters, otherwise nothing. */
function spotsNote(spotsLeft: number | null): string | null {
  if (spotsLeft === null) return null;
  if (spotsLeft <= 0) return 'Full · join the waitlist';
  if (spotsLeft <= 10) return `Only ${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`;
  return null;
}

function cardLabel(e: ExploreEvent): string {
  const parts = [e.title, formatEventWhen(e.starts_at), placeLabel(e.venue_name, e.area), priceLabel(e), `by ${e.club_name}`];
  if (e.more_dates > 0) parts.push(`${e.more_dates} more ${e.more_dates === 1 ? 'date' : 'dates'}`);
  const spots = spotsNote(e.spots_left);
  if (spots) parts.push(spots);
  return parts.filter(Boolean).join(', ');
}

const moreDates = (n: number) => (n > 0 ? `+${n} more ${n === 1 ? 'date' : 'dates'}` : null);

function ClubLine({ e }: { e: ExploreEvent }) {
  const t = useNiklTheme();
  return (
    <View style={styles.clubLine}>
      <Text style={[styles.meta, styles.shrink, { color: t.muted }]} numberOfLines={1}>
        {e.club_name}
      </Text>
      {e.club_verified && <VerifiedTick size={12} />}
    </View>
  );
}

/**
 * An event in a list (Explore): a small poster beside the details. Home's big cards are
 * `EventFeedCard` (components/event-feed-card.tsx).
 */
export function EventCard({ event: e }: { event: ExploreEvent }) {
  const t = useNiklTheme();
  const place = placeLabel(e.venue_name, e.area);
  const more = moreDates(e.more_dates);

  const details = (
    <View style={styles.details}>
      <Text style={[styles.when, { color: t.muted }]} numberOfLines={1}>
        {formatEventWhen(e.starts_at)}
      </Text>
      <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
        {e.title}
      </Text>
      {place ? (
        <Text style={[styles.meta, { color: t.muted }]} numberOfLines={1}>
          {place}
        </Text>
      ) : null}
      <ClubLine e={e} />
      <View style={styles.priceRow}>
        <Text style={[styles.price, { color: t.ink }]}>{priceLabel(e)}</Text>
        {more && <Text style={[styles.meta, { color: t.muted }]}>· {more}</Text>}
      </View>
    </View>
  );

  return (
    <Pressable
      onPress={() => openEvent(e.slug)}
      accessibilityRole="button"
      accessibilityLabel={cardLabel(e)}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [styles.row, { backgroundColor: t.surface, borderColor: t.hair, opacity: pressed ? 0.85 : 1 }]}>
      <PosterTile posterUrl={e.poster_url} category={e.category} recyclingKey={e.event_id} style={styles.rowPoster} />
      {details}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  poster: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', gap: space.md, padding: space.sm, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  rowPoster: { width: 92, height: 116, borderRadius: radius.md },
  details: { flex: 1, gap: 3, paddingVertical: space.xs, paddingHorizontal: space.xs },
  when: { fontSize: fontSize.sm, fontWeight: '600' },
  title: { fontSize: fontSize.lg, fontWeight: '700', letterSpacing: -0.2 },
  meta: { fontSize: fontSize.sm },
  shrink: { flexShrink: 1 },
  clubLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: 2 },
  price: { fontSize: fontSize.md, fontWeight: '700' },
});
