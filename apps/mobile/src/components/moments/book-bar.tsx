import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatEventDay, formatEventTime, priceSummary } from '@nikl/utils';
import { bookLabel, openBooking, PosterTile } from '@/components/event-card';
import { openEvent } from '@/components/feed';
import type { MomentItem } from '@/lib/moments';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Moments with an event still to come show it at the bottom, with Book / RSVP one tap away. */
export function hasBookBar(item: MomentItem): item is MomentItem & { event_slug: string; event_title: string; starts_at: string } {
  return Boolean(item.event_slug && item.event_title && item.starts_at);
}

export function BookBar({ item }: { item: MomentItem & { event_slug: string; event_title: string; starts_at: string } }) {
  const t = useNiklTheme();
  const price = priceSummary(item.is_free ?? false, item.min_price_paise);
  const action = bookLabel(item);
  const meta = [`${formatEventDay(item.starts_at)} · ${formatEventTime(item.starts_at)}`, item.area, price].filter(Boolean).join(' · ');
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={() => openEvent(item.event_slug)}
        accessibilityRole="button"
        accessibilityLabel={`Event: ${item.event_title}. ${meta}`}
        accessibilityHint="Opens the event"
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.8 : 1 }]}>
        <PosterTile posterUrl={item.poster_url} category="other" emojiSize={18} recyclingKey={`bar-${item.item_id}`} style={styles.poster} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {item.event_title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => openBooking(item.event_slug)}
        accessibilityRole="button"
        accessibilityLabel={`${action}: ${item.event_title}`}
        style={({ pressed }) => [styles.book, { backgroundColor: t.accent, opacity: pressed ? 0.85 : 1 }]}>
        <Text style={[styles.bookText, { color: t.onAccent }]}>{action}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(20,20,24,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget, minWidth: 0 },
  poster: { width: 40, height: 48, borderRadius: radius.sm },
  text: { flex: 1, minWidth: 0 },
  title: { color: '#FFFFFF', fontSize: fontSize.md, fontWeight: '700' },
  meta: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.sm },
  book: { minHeight: touchTarget, minWidth: 76, paddingHorizontal: space.lg, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  bookText: { fontSize: fontSize.md, fontWeight: '700' },
});
