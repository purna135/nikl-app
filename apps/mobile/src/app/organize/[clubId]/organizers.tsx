import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { OrganizeScreen, organizeStyles } from '@/components/organize/frame';
import { PersonAvatar } from '@/components/social';
import { Button, EmptyState, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { addOrganizer, fetchOrganizers, OrganizerError, removeOrganizer, type Organizer } from '@/lib/organizer';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

const problemText = (e: unknown) => (e instanceof OrganizerError ? e.message : 'Couldn’t reach Nikl. Check your internet connection and try again.');

/**
 * A club's organizers (DECISIONS.md P45): everyone here can do everything for the club. Add
 * someone by their Nikl username, remove someone, or leave. The person who created the club
 * can't be removed (the only difference), like on the website.
 */
export default function OrganizersScreen() {
  const t = useNiklTheme();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const { userId, clubs, acting, switchTo } = useActingAs();
  const club = clubs.find((c) => c.id === clubId) ?? null;
  const load = useCallback(() => fetchOrganizers(clubId ?? ''), [clubId]);
  const list = useFocusData(clubId ? `club-home:organizers:${clubId}` : null, load);
  const [username, setUsername] = useState('');
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function add() {
    const name = username.trim().replace(/^@+/, '');
    if (!clubId || adding) return;
    if (!name) {
      setMessage({ ok: false, text: 'Type their Nikl username.' });
      return;
    }
    setAdding(true);
    setMessage(null);
    try {
      await addOrganizer(clubId, name);
      setUsername('');
      setMessage({ ok: true, text: 'Added. They can now run this club’s events, money and check-in too.' });
      void list.refresh();
    } catch (e) {
      setMessage({ ok: false, text: problemText(e) });
    } finally {
      setAdding(false);
    }
  }

  function remove(person: Organizer) {
    if (!clubId) return;
    const me = person.user_id === userId;
    const who = person.name ?? (person.username ? `@${person.username}` : 'them');
    showDialog(
      me ? 'Stop being an organizer of this club?' : `Remove ${who} as an organizer?`,
      me ? 'You won’t be able to run its events, money or check-in any more.' : 'They won’t be able to run this club’s events, money or check-in any more.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: me ? 'Leave' : 'Remove',
          style: 'destructive',
          onPress: async () => {
            setRemoving(person.user_id);
            setMessage(null);
            try {
              await removeOrganizer(clubId, person.user_id);
              if (me) {
                if (acting.kind === 'club' && acting.clubId === clubId) switchTo({ kind: 'me' });
                showFlash(`You left ${club?.name ?? 'the club'}.`);
                router.dismissTo('/profile');
                return;
              }
              showFlash(`${who} is no longer an organizer.`);
              void list.refresh();
            } catch (e) {
              setMessage({ ok: false, text: problemText(e) });
            } finally {
              setRemoving(null);
            }
          },
        },
      ],
    );
  }

  let body;
  if (list.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading organizers" style={{ marginVertical: space.lg }} />;
  } else if (!list.data) {
    body = <EmptyState emoji="📡" title="Couldn’t load the organizers" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: list.refresh }} />;
  } else {
    body = (
      <View>
        {list.data.map((person) => {
          const me = person.user_id === userId;
          const name = person.name ?? (person.username ? `@${person.username}` : 'Organizer');
          return (
            <View key={person.user_id} style={[organizeStyles.row, styles.person, { borderBottomColor: t.hair }]}>
              <PersonAvatar name={name} avatarUrl={person.avatar_url} seed={person.user_id} size={40} />
              <View style={organizeStyles.rowMain}>
                <Text style={[organizeStyles.rowTitle, { color: t.ink }]} numberOfLines={1}>
                  {name}
                  {me ? ' (you)' : ''}
                </Text>
                <Text style={[organizeStyles.rowSub, { color: t.muted }]} numberOfLines={1}>
                  {[person.username ? `@${person.username}` : null, person.created_it ? 'Created the club' : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {!person.created_it &&
                (removing === person.user_id ? (
                  <ActivityIndicator color={t.muted} style={styles.action} accessibilityLabel={me ? 'Leaving' : 'Removing'} />
                ) : (
                  <Pressable
                    onPress={() => remove(person)}
                    disabled={removing !== null}
                    accessibilityRole="button"
                    accessibilityLabel={me ? 'Leave this club' : `Remove ${name}`}
                    style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}>
                    <Text style={[styles.actionText, { color: t.like }]}>{me ? 'Leave' : 'Remove'}</Text>
                  </Pressable>
                ))}
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <OrganizeScreen
      title="Organizers"
      sub={club?.name}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={t.muted} colors={[t.accent]} />}>
      <T variant="muted">Everyone here can do everything for this club: events, tickets, money, refunds, posts and check-in at the door.</T>
      {body}

      <View style={organizeStyles.section}>
        <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
          Add an organizer
        </Text>
        <T variant="small">They need a Nikl account. Ask them for their username (it’s at the top of their You tab).</T>
        <View style={[styles.prefixRow, { borderColor: t.line, backgroundColor: t.surface }]}>
          <Text style={[styles.prefix, { color: t.muted }]}>@</Text>
          <TextInput
            style={[styles.prefixInput, { color: t.ink }]}
            value={username}
            onChangeText={(v) => setUsername(v.toLowerCase())}
            placeholder="ankit"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            maxLength={40}
            editable={!adding}
            returnKeyType="done"
            onSubmitEditing={add}
            accessibilityLabel="Their Nikl username"
          />
        </View>
        {message && (
          <Text style={[organizeStyles.error, { color: message.ok ? t.good : t.like }]} accessibilityLiveRegion="polite">
            {message.text}
          </Text>
        )}
        <Button label="Add organizer" kind="secondary" onPress={add} busy={adding} />
      </View>
    </OrganizeScreen>
  );
}

const styles = StyleSheet.create({
  person: { borderBottomWidth: StyleSheet.hairlineWidth },
  action: { minHeight: touchTarget, minWidth: touchTarget, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: fontSize.md, fontWeight: '700' },
  prefixRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md },
  prefix: { paddingLeft: space.md, fontSize: 16, fontWeight: '600' },
  prefixInput: { flex: 1, minHeight: 50, paddingHorizontal: space.sm, fontSize: 16 },
});
