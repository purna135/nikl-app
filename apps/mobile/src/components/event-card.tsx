import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { formatEventWhen } from '@nikl/utils';
import { Icon, ICONS } from '@/components/icon';
import { VerifiedTick } from '@/components/social';
import { categoryLook, placeLabel, priceLabel, type ExploreEvent } from '@/lib/explore';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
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
 * An event in a list. `row` (Explore) puts a small poster beside the details; `compact` (Home's
 * sideways strips) is a narrow card with the poster on top; `feed` (Home's events) is a full-width
 * card with a big poster and a Book / RSVP button. Pass `save` to show the bookmark.
 */
export function EventCard({
  event: e,
  variant = 'row',
  save,
}: {
  event: ExploreEvent;
  variant?: 'row' | 'compact' | 'feed';
  save?: { on: boolean; toggle: () => void };
}) {
  if (variant === 'feed') return <FeedEventCard event={e} save={save} />;
  return <ListEventCard event={e} variant={variant} />;
}

function ListEventCard({ event: e, variant }: { event: ExploreEvent; variant: 'row' | 'compact' }) {
  const t = useNiklTheme();
  const place = placeLabel(e.venue_name, e.area);
  const more = moreDates(e.more_dates);

  const details = (
    <View style={[styles.details, variant === 'compact' && styles.compactDetails]}>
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
      {variant === 'row' && <ClubLine e={e} />}
      <View style={styles.priceRow}>
        <Text style={[styles.price, { color: t.ink }]}>{priceLabel(e)}</Text>
        {more && <Text style={[styles.meta, { color: t.muted }]}>· {more}</Text>}
      </View>
      {variant === 'compact' && <ClubLine e={e} />}
    </View>
  );

  return (
    <Pressable
      onPress={() => openEvent(e.slug)}
      accessibilityRole="button"
      accessibilityLabel={cardLabel(e)}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [
        variant === 'row' ? styles.row : styles.compact,
        { backgroundColor: t.surface, borderColor: t.hair, opacity: pressed ? 0.85 : 1 },
      ]}>
      <PosterTile
        posterUrl={e.poster_url}
        category={e.category}
        recyclingKey={e.event_id}
        style={variant === 'row' ? styles.rowPoster : styles.compactPoster}
      />
      {details}
    </Pressable>
  );
}

/** Home's event card: poster, title, when, where, price and Book / RSVP, Instagram-calm. */
function FeedEventCard({ event: e, save }: { event: ExploreEvent; save?: { on: boolean; toggle: () => void } }) {
  const t = useNiklTheme();
  const place = placeLabel(e.venue_name, e.area);
  const more = moreDates(e.more_dates);
  const spots = spotsNote(e.spots_left);
  const action = bookLabel(e);
  const going = e.going > 0 ? `${e.going.toLocaleString('en-IN')} going` : null;

  return (
    <View style={[styles.feed, { backgroundColor: t.surface, borderColor: t.hair }]}>
      <Pressable
        onPress={() => openEvent(e.slug)}
        accessibilityRole="button"
        accessibilityLabel={cardLabel(e)}
        accessibilityHint="Opens the event"
        style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}>
        <PosterTile posterUrl={e.poster_url} category={e.category} emojiSize={44} recyclingKey={e.event_id} style={styles.feedPoster} />
        <View style={styles.feedDetails}>
          <Text style={[styles.when, { color: t.accent }]} numberOfLines={1}>
            {formatEventWhen(e.starts_at)}
            {more ? <Text style={[styles.light, { color: t.muted }]}>{`  ·  ${more}`}</Text> : null}
          </Text>
          <Text style={[styles.feedTitle, { color: t.ink }]} numberOfLines={2}>
            {e.title}
          </Text>
          {place ? (
            <View style={styles.iconLine}>
              <Icon name={ICONS.place} size={15} color={t.muted} />
              <Text style={[styles.meta, styles.shrink, { color: t.muted }]} numberOfLines={1}>
                {place}
              </Text>
            </View>
          ) : null}
          <ClubLine e={e} />
        </View>
      </Pressable>
      <View style={[styles.feedFooter, { borderTopColor: t.hair }]}>
        <View style={styles.footerText}>
          <Text style={[styles.price, { color: t.ink }]} numberOfLines={1}>
            {priceLabel(e)}
            {going ? <Text style={[styles.meta, styles.light, { color: t.muted }]}>{`  ·  ${going}`}</Text> : null}
          </Text>
          {spots ? <Text style={[styles.meta, { color: t.warn }]}>{spots}</Text> : null}
        </View>
        {save && (
          <Pressable
            onPress={save.toggle}
            accessibilityRole="togglebutton"
            accessibilityLabel="Save event"
            accessibilityState={{ checked: save.on }}
            style={({ pressed }) => [styles.saveButton, { opacity: pressed ? 0.6 : 1 }]}>
            <Icon name={save.on ? ICONS.saved : ICONS.save} size={24} color={save.on ? t.accent : t.ink} />
          </Pressable>
        )}
        <Pressable
          onPress={() => openBooking(e.slug)}
          hitSlop={{ top: 4, bottom: 4 }}
          accessibilityRole="button"
          accessibilityLabel={`${action}: ${e.title}`}
          style={({ pressed }) => [styles.book, { backgroundColor: t.accent, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[styles.bookText, { color: t.onAccent }]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const COMPACT_CARD_WIDTH = 236;

const styles = StyleSheet.create({
  poster: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', gap: space.md, padding: space.sm, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  rowPoster: { width: 92, height: 116, borderRadius: radius.md },
  compact: { width: COMPACT_CARD_WIDTH, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  compactPoster: { width: '100%', height: 140 },
  details: { flex: 1, gap: 3, paddingVertical: space.xs, paddingHorizontal: space.xs },
  compactDetails: { padding: space.md },
  when: { fontSize: fontSize.sm, fontWeight: '600' },
  light: { fontWeight: '400' },
  title: { fontSize: fontSize.lg, fontWeight: '700', letterSpacing: -0.2 },
  meta: { fontSize: fontSize.sm },
  shrink: { flexShrink: 1 },
  clubLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  iconLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: 2 },
  price: { fontSize: fontSize.md, fontWeight: '700' },
  feed: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  feedPoster: { width: '100%', aspectRatio: 5 / 4 },
  feedDetails: { gap: 4, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.sm },
  feedTitle: { fontSize: fontSize.lg + 2, fontWeight: '700', letterSpacing: -0.3, lineHeight: 23 },
  feedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingLeft: space.md,
    paddingRight: space.sm,
    paddingVertical: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerText: { flex: 1, minWidth: 0 },
  saveButton: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  book: {
    minHeight: touchTarget - 4,
    minWidth: 84,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  bookText: { fontSize: fontSize.md, fontWeight: '700' },
});
