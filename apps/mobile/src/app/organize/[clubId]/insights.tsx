import { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { formatCount, formatPaise } from '@nikl/utils';
import { OrganizeScreen, organizeStyles } from '@/components/organize/frame';
import { EmptyState, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { useFocusData } from '@/lib/focus-data';
import { fetchClubInsights, type ClubInsights } from '@/lib/organizer';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

const BAR_HEIGHT = 72;

/**
 * Club insights (founder, 8 Dec 2026; D23): followers and how they're growing, and totals across
 * the club's events (bookings, tickets, check-ins, sales, views) with the top events. Like the
 * website's Insights panel.
 */
export default function InsightsScreen() {
  const t = useNiklTheme();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const { clubs } = useActingAs();
  const club = clubs.find((c) => c.id === clubId) ?? null;
  const load = useCallback(() => fetchClubInsights(clubId ?? ''), [clubId]);
  const insights = useFocusData(clubId ? `club-home:insights:${clubId}` : null, load);

  let body;
  if (insights.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading insights" style={{ marginVertical: space.lg }} />;
  } else if (!insights.data) {
    body = <EmptyState emoji="📡" title="Couldn’t load insights" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: insights.refresh }} />;
  } else {
    body = <Numbers data={insights.data} />;
  }

  return (
    <OrganizeScreen
      title="Insights"
      sub={club?.name}
      refreshControl={<RefreshControl refreshing={insights.refreshing} onRefresh={insights.refresh} tintColor={t.muted} colors={[t.accent]} />}>
      {body}
      <T variant="small">Views count each phone or browser once a day. Sales are ticket prices after promo codes; refunded bookings aren’t counted.</T>
    </OrganizeScreen>
  );
}

function Numbers({ data: d }: { data: ClubInsights }) {
  const t = useNiklTheme();
  const weeks = d.weekly_followers ?? [];
  const most = Math.max(1, ...weeks.map((w) => w.new));
  const checkInRate = d.tickets > 0 ? Math.round((d.checked_in / d.tickets) * 100) : null;
  return (
    <>
      <View style={organizeStyles.section}>
        <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
          Followers
        </Text>
        <View style={styles.totals}>
          <Total label="Followers" value={formatCount(d.followers)} />
          <Total label="New this week" value={`+${formatCount(d.followers_7d)}`} />
          <Total label="New in 30 days" value={`+${formatCount(d.followers_30d)}`} />
        </View>
        <View
          style={[styles.chart, { borderColor: t.line }]}
          accessible
          accessibilityLabel={`New followers per week, last ${weeks.length} weeks: ${weeks.map((w) => w.new).join(', ')}`}>
          <View style={styles.bars}>
            {weeks.map((w, i) => (
              <View key={w.week} style={styles.barSlot}>
                <Text style={[styles.barValue, { color: t.muted }]}>{w.new > 0 ? w.new : ''}</Text>
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(3, Math.round((w.new / most) * BAR_HEIGHT)), backgroundColor: i === weeks.length - 1 ? t.ink : t.surface2 },
                  ]}
                />
              </View>
            ))}
          </View>
          <Text style={[styles.chartNote, { color: t.muted }]}>New followers each week · this week on the right</Text>
        </View>
      </View>

      <View style={organizeStyles.section}>
        <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
          Events
        </Text>
        <View style={styles.totals}>
          <Total label="Live events" value={formatCount(d.events)} />
          <Total label="Upcoming dates" value={formatCount(d.upcoming_dates)} />
          <Total label="Bookings" value={formatCount(d.bookings)} />
          <Total label="Tickets" value={formatCount(d.tickets)} />
          <Total label="Checked in" value={checkInRate === null ? '0' : `${formatCount(d.checked_in)} · ${checkInRate}%`} />
          <Total label="Sales" value={formatPaise(Number(d.sales_paise), { zeroAsFree: false })} />
          <Total label="Event views, 30 days" value={formatCount(d.views_30d)} />
        </View>
      </View>

      {d.top_events.length > 0 && (
        <View style={organizeStyles.section}>
          <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
            Most booked
          </Text>
          {d.top_events.map((e, i) => (
            <View key={`${e.title}-${i}`} style={[organizeStyles.row, styles.top, { borderBottomColor: t.hair }]}>
              <Text style={[styles.rank, { color: t.muted }]}>{i + 1}</Text>
              <Text style={[organizeStyles.rowTitle, organizeStyles.rowMain, { color: t.ink }]} numberOfLines={2}>
                {e.title}
              </Text>
              <Text style={[styles.topCount, { color: t.ink }]}>{`${e.bookings} ${e.bookings === 1 ? 'booking' : 'bookings'}`}</Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  const t = useNiklTheme();
  return (
    <View style={[styles.total, { backgroundColor: t.surface2 }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.totalLabel, { color: t.muted }]}>{label}</Text>
      <Text style={[styles.totalValue, { color: t.ink }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { flexBasis: '30%', flexGrow: 1, borderRadius: radius.md, padding: space.md, gap: 2 },
  totalLabel: { fontSize: fontSize.sm },
  totalValue: { fontSize: fontSize.lg + 2, fontWeight: '700' },
  chart: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.sm },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: BAR_HEIGHT + 18 },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  barValue: { fontSize: fontSize.xs, fontWeight: '600' },
  bar: { width: '100%', borderRadius: 4 },
  chartNote: { fontSize: fontSize.xs },
  top: { borderBottomWidth: StyleSheet.hairlineWidth, gap: space.md },
  rank: { width: 18, fontSize: fontSize.md, fontWeight: '700' },
  topCount: { fontSize: fontSize.sm, fontWeight: '600' },
});
