import { ScrollView, StyleSheet, View } from 'react-native';
import { EventCard } from '@/components/event-card';
import { T } from '@/components/ui';
import { useExploreEvents, type ExploreEvent } from '@/lib/explore';
import { space, useNiklTheme } from '@/theme';

/**
 * Home's "Featured" strip (DECISIONS.md P38): events Nikl's team is featuring, under the stories.
 * Shows nothing when nothing is featured. The cards come from the Explore list (upcoming public
 * events), loaded again whenever the featured events change.
 */
export function FeaturedRow({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return <FeaturedCards key={ids.join(',')} ids={ids} />;
}

function FeaturedCards({ ids }: { ids: string[] }) {
  const t = useNiklTheme();
  const explore = useExploreEvents();
  const byId = new Map(explore.rows.map((e) => [e.event_id, e]));
  const events = ids.map((id) => byId.get(id)).filter((e): e is ExploreEvent => e !== undefined);
  if (events.length === 0) return null;

  return (
    <View style={[styles.section, { borderBottomColor: t.hair }]}>
      <T variant="heading" accessibilityRole="header" style={styles.title}>
        Featured
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
        {events.map((e) => (
          <EventCard key={e.event_id} event={e} variant="compact" />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: space.md, paddingBottom: space.lg, gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { paddingHorizontal: space.lg },
  cards: { paddingHorizontal: space.lg, gap: space.md },
});
