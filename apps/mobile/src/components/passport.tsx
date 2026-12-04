import { useState } from 'react';
import { Icon, ICONS } from '@/components/icon';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, IST } from '@nikl/utils';
import type { TintName } from '@nikl/tokens';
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
              return <Stamp key={c.id} emoji={c.emoji} tint={c.tint} on={tried.has(c.id)} />;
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

/** One stamp: a kind of event, in its colour once you've tried it, faint until then. */
function Stamp({ emoji, tint, on, size = STAMP }: { emoji: string; tint: TintName; on: boolean; size?: number }) {
  const t = useNiklTheme();
  return (
    <View
      style={[
        styles.stamp,
        { width: size, height: size, borderRadius: size / 2 },
        on ? { backgroundColor: t.tints[tint], borderColor: t.tints[tint] } : { backgroundColor: 'transparent', borderColor: t.line, borderStyle: 'dashed' },
      ]}>
      <Text style={[styles.stampEmoji, { fontSize: Math.round(size * 0.48) }, !on && styles.faint]}>{emoji}</Text>
    </View>
  );
}

/**
 * Your City Passport at a glance, on your own profile (D19): the round stamps (the ones you've
 * collected first, in colour), with how many and your events, clubs and badges; tap for the whole
 * passport (`onOpen`).
 */
export function PassportSummary({ username, onOpen }: { username: string; onOpen: () => void }) {
  const t = useNiklTheme();
  const passport = useCityPassport(username);
  const data = passport.data;
  if (!data) return null;
  const tried = new Set(data.categories);
  // Collected stamps first, then the ones still to collect.
  const stamps = [...CATEGORIES].sort((x, y) => Number(tried.has(y.id)) - Number(tried.has(x.id)));
  const collected = CATEGORIES.filter((c) => tried.has(c.id)).length;
  const earned = data.badges.filter((b) => b.earnedAt).length;
  const line =
    data.events === 0
      ? 'Go to an event and get checked in to collect your first stamp.'
      : [plural(data.events, 'event', 'events'), plural(data.clubs, 'club', 'clubs'), plural(earned, 'badge', 'badges')].join(' · ');
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`City Passport: ${collected} of ${CATEGORIES.length} stamps. ${line}`}
      accessibilityHint="Opens your City Passport"
      style={({ pressed }) => [styles.summary, { borderColor: t.hair, backgroundColor: t.surface, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.summaryHead}>
        <View style={[styles.summaryIcon, { backgroundColor: t.accentSoft }]}>
          <Icon name={ICONS.passport} size={17} color={t.accent} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.summaryTitle, { color: t.ink }]}>City Passport</Text>
          <Text style={[styles.summaryLine, { color: t.muted }]} numberOfLines={2}>
            {line}
          </Text>
        </View>
        <View style={[styles.summaryCount, { backgroundColor: t.surface2 }]}>
          <Text style={[styles.summaryCountText, { color: t.ink }]}>{`${collected}/${CATEGORIES.length}`}</Text>
        </View>
        <Icon name={ICONS.chevron} size={16} color={t.muted} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stamps} accessible={false}>
        {stamps.map((c) => (
          <Stamp key={c.id} emoji={c.emoji} tint={c.tint} on={tried.has(c.id)} size={36} />
        ))}
      </ScrollView>
    </Pressable>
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
  summary: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.md },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summaryIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  summaryTitle: { fontSize: fontSize.md + 1, fontWeight: '800' },
  summaryLine: { fontSize: fontSize.sm, lineHeight: 17 },
  summaryCount: { borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 4 },
  summaryCountText: { fontSize: fontSize.sm, fontWeight: '800', fontVariant: ['tabular-nums'] },
  grow: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  title: { fontWeight: '700' },
  loading: { marginVertical: space.sm },
  retry: { minHeight: touchTarget, justifyContent: 'center' },
  stamps: { gap: 6 },
  stamp: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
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
