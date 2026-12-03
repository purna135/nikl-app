import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, IST } from '@nikl/utils';
import { Sheet, SheetRow } from '@/components/sheet';
import { T } from '@/components/ui';
import { useCityPassport, type Badge } from '@/lib/passport';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const shortDate = new Intl.DateTimeFormat('en-IN', { timeZone: IST, month: 'short', year: 'numeric' });
const longDate = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** "Went to 5 events." → "Go to 5 events.": a badge's description as what to do to earn it. */
function howToEarn(description: string): string {
  return description
    .replace(/^Went\b/, 'Go')
    .replace(/^Tried\b/, 'Try')
    .replace(/^Booked\b/, 'Book')
    .replace(/^Planned\b/, 'Plan');
}

/**
 * A person's City Passport, between their profile header and posts: events and clubs gone to, a
 * stamp for each kind of event tried, and badges (tap one to see what it's for). `own` is your own
 * profile, which explains how to start an empty passport.
 */
export function CityPassport({ username, own }: { username: string; own: boolean }) {
  const t = useNiklTheme();
  const passport = useCityPassport(username);
  const [open, setOpen] = useState<Badge | null>(null);
  const data = passport.data;

  let body;
  if (passport.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading City Passport" style={styles.loading} />;
  } else if (!data) {
    if (!passport.failed) return null;
    body = (
      <Pressable
        onPress={passport.refresh}
        accessibilityRole="button"
        accessibilityLabel="Couldn’t load the City Passport. Try again"
        style={styles.retry}>
        <T variant="muted">
          Couldn’t load the City Passport. <Text style={{ color: t.ink, fontWeight: '600' }}>Try again</Text>
        </T>
      </Pressable>
    );
  } else if (data.events === 0 && !own) {
    body = <T variant="muted">@{username} hasn’t been to an event on Nikl yet.</T>;
  } else {
    const tried = new Set(data.categories);
    const triedNames = CATEGORIES.filter((c) => tried.has(c.id)).map((c) => c.short);
    const earned = data.badges.filter((b) => b.earnedAt).length;
    body = (
      <>
        {data.events === 0 ? (
          <T variant="muted">Go to an event and get checked in at the door to start your passport.</T>
        ) : (
          <T variant="muted" accessibilityLabel={`${plural(data.events, 'event', 'events')} and ${plural(data.clubs, 'club', 'clubs')}`}>
            {plural(data.events, 'event', 'events')} · {plural(data.clubs, 'club', 'clubs')}
          </T>
        )}

        <View
          accessible
          accessibilityLabel={
            triedNames.length > 0
              ? `Stamps: ${triedNames.length} of ${CATEGORIES.length} kinds of events tried. ${triedNames.join(', ')}`
              : `Stamps: no kinds of events tried yet, ${CATEGORIES.length} to collect`
          }>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stamps}>
            {CATEGORIES.map((c) => {
              const on = tried.has(c.id);
              return (
                <View
                  key={c.id}
                  style={[
                    styles.stamp,
                    on ? { backgroundColor: t.tints[c.tint], borderColor: t.tints[c.tint] } : { backgroundColor: 'transparent', borderColor: t.line },
                  ]}>
                  <Text style={[styles.stampEmoji, !on && styles.faint]}>{c.emoji}</Text>
                </View>
              );
            })}
          </ScrollView>
        </View>

        {data.badges.length > 0 && (
          <>
            <T variant="small">
              Badges · {earned} of {data.badges.length}
            </T>
            <View style={styles.badges}>
              {data.badges.map((b) => (
                <BadgeTile key={b.id} badge={b} onPress={() => setOpen(b)} />
              ))}
            </View>
          </>
        )}
      </>
    );
  }

  return (
    <View style={[styles.card, { borderColor: t.hair }]}>
      <T style={styles.title} accessibilityRole="header">
        City Passport
      </T>
      {body}
      <Sheet visible={open !== null} onClose={() => setOpen(null)} label="Badge">
        {open && <BadgeDetails badge={open} />}
        <SheetRow label="Close" onPress={() => setOpen(null)} />
      </Sheet>
    </View>
  );
}

function BadgeTile({ badge, onPress }: { badge: Badge; onPress: () => void }) {
  const t = useNiklTheme();
  const earned = badge.earnedAt !== null;
  const label = earned
    ? `${badge.name}, earned ${longDate.format(new Date(badge.earnedAt!))}`
    : `${badge.name}, not earned yet. ${howToEarn(badge.description)}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Shows what this badge is for"
      style={({ pressed }) => [
        styles.badge,
        earned ? { backgroundColor: t.accentSoft, borderColor: t.accentSoft } : { backgroundColor: 'transparent', borderColor: t.line, borderStyle: 'dashed' },
        { opacity: pressed ? 0.7 : 1 },
      ]}>
      <Text style={[styles.badgeEmoji, !earned && styles.faint]}>{badge.icon}</Text>
      <Text style={[styles.badgeName, { color: earned ? t.ink : t.muted }]} numberOfLines={2}>
        {badge.name}
      </Text>
      {earned && <Text style={[styles.badgeDate, { color: t.muted }]}>{shortDate.format(new Date(badge.earnedAt!))}</Text>}
    </Pressable>
  );
}

function BadgeDetails({ badge }: { badge: Badge }) {
  const t = useNiklTheme();
  const earned = badge.earnedAt !== null;
  return (
    <View style={styles.details}>
      <Text style={[styles.detailsEmoji, !earned && styles.faint]} accessibilityElementsHidden importantForAccessibility="no">
        {badge.icon}
      </Text>
      <Text style={[styles.detailsName, { color: t.ink }]} accessibilityRole="header">
        {badge.name}
      </Text>
      {earned ? (
        <>
          <Text style={[styles.detailsBody, { color: t.ink }]}>{badge.description}</Text>
          <Text style={[styles.detailsMeta, { color: t.muted }]}>Earned {longDate.format(new Date(badge.earnedAt!))}</Text>
        </>
      ) : (
        <>
          <Text style={[styles.detailsMeta, { color: t.muted }]}>Not earned yet</Text>
          <Text style={[styles.detailsBody, { color: t.ink }]}>{howToEarn(badge.description)}</Text>
          <Text style={[styles.detailsMeta, { color: t.muted }]}>Events count once your ticket is checked in at the door.</Text>
        </>
      )}
    </View>
  );
}

const STAMP = 40;

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  title: { fontWeight: '700' },
  loading: { marginVertical: space.sm },
  retry: { minHeight: touchTarget, justifyContent: 'center' },
  stamps: { gap: 6 },
  stamp: { width: STAMP, height: STAMP, borderRadius: STAMP / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stampEmoji: { fontSize: 19 },
  faint: { opacity: 0.3 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 6 },
  badge: {
    width: '23%',
    flexGrow: 1,
    maxWidth: '25%',
    minHeight: 78,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: 3,
    alignItems: 'center',
    gap: 2,
  },
  badgeEmoji: { fontSize: 22 },
  badgeName: { fontSize: fontSize.xs, fontWeight: '600', textAlign: 'center' },
  badgeDate: { fontSize: 10 },
  details: { alignItems: 'center', gap: space.xs, paddingVertical: space.md },
  detailsEmoji: { fontSize: 44 },
  detailsName: { fontSize: fontSize.lg + 2, fontWeight: '700' },
  detailsBody: { fontSize: fontSize.md + 1, textAlign: 'center', lineHeight: 21 },
  detailsMeta: { fontSize: fontSize.sm, textAlign: 'center' },
});
