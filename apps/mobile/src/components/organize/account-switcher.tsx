import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '@/components/sheet';
import { ClubAvatar, PersonAvatar } from '@/components/social';
import type { ActingAs } from '@/lib/acting';
import { useMyProfile } from '@/lib/profile';
import type { MyClub } from '@/lib/organizer';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** What the switcher needs from useActingAs(). */
export type ActingState = {
  userId: string | null;
  acting: ActingAs;
  club: MyClub | null;
  clubs: MyClub[];
  switchTo: (next: ActingAs) => void;
};

export type Me = { name: string | null; username: string | null };

/** "Waiting for approval" / "Changes needed" / "Suspended" for a club that isn't live yet. */
export function clubStatusShort(club: MyClub): string | null {
  if (club.review_status === 'pending') return 'Waiting for approval';
  if (club.review_status === 'rejected') return 'Changes needed';
  if (club.review_status === 'suspended') return 'Suspended';
  return null;
}

/**
 * Switch between yourself and the clubs you organize, like switching accounts on Instagram,
 * plus "Create a club". `confirmSwitch` lets a screen with unsaved work ask first.
 */
export function AccountSheet({
  visible,
  onClose,
  state,
  me,
  confirmSwitch,
  allowCreate = true,
}: {
  visible: boolean;
  onClose: () => void;
  state: ActingState;
  me: Me | null;
  /** Called with what to do on "yes" and on "no" (the sheet stays open while it asks). */
  confirmSwitch?: (go: () => void, stay: () => void) => void;
  allowCreate?: boolean;
}) {
  const t = useNiklTheme();
  const { acting, clubs, switchTo } = state;
  const current = acting.kind === 'club' ? acting.clubId : null;

  const choose = (next: ActingAs) => {
    const same = next.kind === 'me' ? current === null : current === next.clubId;
    if (same) return onClose();
    const go = () => {
      onClose();
      switchTo(next);
    };
    if (confirmSwitch) confirmSwitch(go, onClose);
    else go();
  };

  const myName = me?.name?.trim() || (me?.username ? `@${me.username}` : 'You');

  return (
    <Sheet visible={visible} onClose={onClose} label="Switch account">
      <SheetTitle body="Use Nikl as yourself or as one of your clubs.">Switch account</SheetTitle>
      <AccountRow
        avatar={<PersonAvatar name={myName} avatarUrl={null} seed={state.userId ?? 'me'} size={40} />}
        title={myName}
        sub={me?.username ? `@${me.username} · You` : 'Your own profile'}
        selected={current === null}
        onPress={() => choose({ kind: 'me' })}
      />
      {clubs.map((c) => {
        const status = clubStatusShort(c);
        return (
          <AccountRow
            key={c.id}
            avatar={<ClubAvatar name={c.name} logoUrl={c.logo_url} category={c.category} size={40} />}
            title={c.name}
            sub={status ? `@${c.handle} · ${status}` : `@${c.handle}`}
            warn={status !== null}
            selected={current === c.id}
            onPress={() => choose({ kind: 'club', clubId: c.id })}
          />
        );
      })}
      {allowCreate && (
        <AccountRow
          avatar={
            <View style={[styles.plus, { backgroundColor: t.surface2 }]}>
              <Text style={[styles.plusGlyph, { color: t.ink }]}>+</Text>
            </View>
          }
          title="Create a club"
          sub="Host events, sell tickets and post as your club"
          selected={false}
          onPress={() => {
            onClose();
            router.push('/organize/new-club');
          }}
        />
      )}
    </Sheet>
  );
}

function AccountRow({
  avatar,
  title,
  sub,
  selected,
  warn,
  onPress,
}: {
  avatar: ReactNode;
  title: string;
  sub: string;
  selected: boolean;
  warn?: boolean;
  onPress: () => void;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
      {avatar}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: t.ink }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.rowSub, { color: warn ? t.warn : t.muted }]} numberOfLines={2}>
          {sub}
        </Text>
      </View>
      {selected ? <Text style={[styles.check, { color: t.accent }]}>✓</Text> : null}
    </Pressable>
  );
}

/**
 * The You tab's title: your username (or the club's handle) with ▾, which opens the switcher.
 * Instagram does the same with the username at the top of the profile.
 */
export function AccountTitle({ label, spoken, onPress }: { label: string; spoken: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${spoken}. Switch account`}
      accessibilityHint="Choose yourself or one of your clubs, or create a club"
      style={({ pressed }) => [styles.title, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.titleText, { color: t.ink }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.caret, { color: t.ink }]}>▾</Text>
    </Pressable>
  );
}

/**
 * "Posting as …" at the top of a composer, with "Switch" when you organize a club. Switching
 * with unsaved work asks first (`dirty`).
 */
export function PostingAs({ state, dirty, verb = 'Posting' }: { state: ActingState; dirty: boolean; verb?: string }) {
  const t = useNiklTheme();
  const { profile } = useMyProfile(state.userId ?? undefined);
  const [open, setOpen] = useState(false);
  if (state.clubs.length === 0) return null;

  const club = state.club;
  const name = club ? club.name : 'you';
  const confirmSwitch = (go: () => void, stay: () => void) => {
    if (!dirty) return go();
    Alert.alert('Switch and start again?', 'What you’ve added so far won’t be kept.', [
      { text: 'Keep editing', style: 'cancel', onPress: stay },
      { text: 'Switch', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <>
      <View style={[styles.asRow, { backgroundColor: club ? t.accentSoft : t.surface2 }]}>
        {club ? (
          <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={32} />
        ) : (
          <PersonAvatar name={profile?.name || profile?.username || 'You'} avatarUrl={null} seed={state.userId ?? 'me'} size={32} />
        )}
        <Text style={[styles.asText, { color: t.ink }]} numberOfLines={2}>
          {verb} as <Text style={styles.asName}>{name}</Text>
        </Text>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${verb} as ${name}. Switch`}
          accessibilityHint="Choose yourself or one of your clubs"
          style={styles.asSwitch}>
          <Text style={[styles.asSwitchText, { color: t.accent }]}>Switch</Text>
        </Pressable>
      </View>
      <AccountSheet visible={open} onClose={() => setOpen(false)} state={state} me={profile} confirmSwitch={confirmSwitch} allowCreate={false} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget + 12, paddingHorizontal: space.sm, borderRadius: radius.md },
  rowText: { flex: 1, minWidth: 0, paddingVertical: space.sm },
  rowTitle: { fontSize: fontSize.md + 1, fontWeight: '600' },
  rowSub: { fontSize: fontSize.sm, marginTop: 1 },
  check: { fontSize: 20, fontWeight: '700', paddingHorizontal: space.xs },
  plus: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  plusGlyph: { fontSize: 24, fontWeight: '500' },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touchTarget, alignSelf: 'flex-start', maxWidth: '100%' },
  titleText: { fontSize: fontSize.xxl, fontWeight: '700', letterSpacing: -0.4, flexShrink: 1 },
  caret: { fontSize: fontSize.lg, marginTop: 2 },
  asRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingLeft: space.sm, minHeight: touchTarget + 8 },
  asText: { flex: 1, fontSize: fontSize.md },
  asName: { fontWeight: '700' },
  asSwitch: { minHeight: touchTarget, minWidth: touchTarget, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
  asSwitchText: { fontSize: fontSize.md, fontWeight: '700' },
});
