import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventWhen } from '@nikl/utils';
import { EmptyState, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCheckinDates, queuedCount, syncDoor, useDoor, type CheckinDate, type DoorDates } from '@/lib/checkin';
import { useNow } from '@/lib/booking';
import { useFocusData } from '@/lib/focus-data';
import { formatSavedAt } from '@/lib/offline';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const NONE: DoorDates = { dates: [], savedAt: null };

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/profile');
}

function openDoor(occurrenceId: string) {
  router.push({ pathname: '/checkin/[occurrenceId]', params: { occurrenceId } });
}

/** The dates the signed-in person works the door for, from a week ahead to just after they end. */
export default function CheckinDatesScreen() {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => (userId ? fetchCheckinDates(userId) : Promise.resolve(NONE)), [userId]);
  const list = useFocusData(userId ? `checkin:${userId}` : null, load);
  const dates = list.data?.dates ?? [];
  const savedAt = list.data?.savedAt ?? null;
  const now = useNow(false);

  // Send scans made offline at any of these doors.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      for (const d of list.data?.dates ?? []) {
        if (queuedCount(userId, d.occurrence_id) > 0) void syncDoor(userId, d.occurrence_id);
      }
    }, [userId, list.data]),
  );

  let body;
  if (!authLoading && !userId) {
    body = <EmptyState emoji="🔐" title="Log in first" body="Door check-in is for the club’s team." action={{ label: 'Log in', onPress: () => router.push('/login') }} />;
  } else if (list.loading || authLoading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your dates" style={{ marginTop: space.xl }} />;
  } else if (list.failed && !list.data) {
    body = <EmptyState emoji="📡" title="Couldn’t load your dates" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: list.refresh }} />;
  } else if (dates.length === 0) {
    body = (
      <EmptyState
        emoji="🚪"
        title="No dates to check in"
        body="Dates show up here a week before they start, for the club’s owner, admins and door staff."
      />
    );
  } else {
    body = (
      <>
        {savedAt && (
          <View style={[styles.notice, { backgroundColor: t.surface2 }]} accessibilityRole="alert">
            <T variant="small" style={{ color: t.ink }}>
              Offline: showing your dates as of {formatSavedAt(savedAt, now)}.
            </T>
          </View>
        )}
        {dates.map((d) => (
          <DateCard key={d.occurrence_id} date={d} userId={userId ?? ''} now={now} />
        ))}
      </>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.back, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.backGlyph, { color: t.ink }]}>←</Text>
        </Pressable>
        <T variant="heading" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
          Door check-in
        </T>
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={t.muted} />}>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

function DateCard({ date: d, userId, now }: { date: CheckinDate; userId: string; now: Date }) {
  const t = useNiklTheme();
  const door = useDoor(userId, d.occurrence_id);
  const waiting = door.queue.length;
  const start = new Date(d.starts_at).getTime();
  const end = d.ends_at ? new Date(d.ends_at).getTime() : start + 3 * 60 * 60 * 1000;
  const onNow = start <= now.getTime() && now.getTime() < end;
  const place = [d.club_name, d.venue_name].filter(Boolean).join(' · ');
  const counts = `${d.checked_in_count} of ${d.ticket_count} checked in`;
  const queued = waiting > 0 ? `${waiting} ${waiting === 1 ? 'scan' : 'scans'} waiting to sync` : null;

  return (
    <Pressable
      onPress={() => openDoor(d.occurrence_id)}
      accessibilityRole="button"
      accessibilityLabel={[d.event_title, formatEventWhen(d.starts_at), onNow ? 'On now' : null, place, counts, queued].filter(Boolean).join(', ')}
      accessibilityHint="Opens the scanner"
      style={({ pressed }) => [styles.card, { borderColor: onNow ? t.accent : t.hair, backgroundColor: t.surface, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.cardTop}>
        <Text style={[styles.when, { color: t.muted }]}>{formatEventWhen(d.starts_at)}</Text>
        {onNow && (
          <View style={[styles.pill, { backgroundColor: t.accentSoft }]}>
            <Text style={[styles.pillText, { color: t.accent }]}>On now</Text>
          </View>
        )}
      </View>
      <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
        {d.event_title}
      </Text>
      {place ? <T variant="small">{place}</T> : null}
      <T style={{ fontWeight: '600' }}>{counts}</T>
      {queued && <T variant="small">{queued}</T>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  content: { padding: space.lg, paddingTop: space.sm, gap: space.md, flexGrow: 1 },
  notice: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.xs, minHeight: touchTarget },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  when: { fontSize: fontSize.sm, fontWeight: '600', flex: 1 },
  title: { fontSize: fontSize.lg, fontWeight: '700', letterSpacing: -0.2 },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: fontSize.xs, fontWeight: '700' },
});
