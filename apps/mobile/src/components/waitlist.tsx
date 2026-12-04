import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button, T } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { BookingError } from '@/lib/booking';
import { showFlash } from '@/lib/flash';
import { joinWaitlist, leaveWaitlist, waitingLabel, type WaitlistStatus } from '@/lib/waitlist';
import { radius, space, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

/** Asks before leaving, since your place in line is lost. Resolves true when you left. */
export function confirmLeaveWaitlist(occurrenceId: string): Promise<boolean> {
  return new Promise((resolve) => {
    showDialog('Leave the waitlist?', 'You’ll lose your place in line.', [
      { text: 'Stay', style: 'cancel', onPress: () => resolve(false) },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          try {
            await leaveWaitlist(occurrenceId);
            showFlash('You left the waitlist');
            resolve(true);
          } catch (e) {
            showDialog('Couldn’t leave the waitlist', e instanceof BookingError ? e.message : 'Try again.');
            resolve(false);
          }
        },
      },
      // Tapping outside or Back counts as "Stay".
    ]);
  });
}

/**
 * In place of Book / RSVP when a date is full: "Join the waitlist" (after logging in), then your
 * place in line with "Leave". `onChanged` reloads the status.
 */
export function WaitlistBox({
  occurrenceId,
  eventId,
  status,
  onChanged,
}: {
  occurrenceId: string;
  eventId: string;
  status: WaitlistStatus;
  onChanged: () => void;
}) {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const [busy, setBusy] = useState(false);
  const waiting = waitingLabel(status.waiting);

  const join = async () => {
    if (authLoading || busy) return;
    if (!session) {
      router.push('/login');
      return;
    }
    setBusy(true);
    try {
      const place = await joinWaitlist(occurrenceId);
      track('waitlist_joined', { event_id: eventId });
      showFlash(place > 0 ? `You’re #${place} on the waitlist` : 'You’re on the waitlist');
    } catch (e) {
      showDialog('Couldn’t join the waitlist', e instanceof BookingError ? e.message : 'Try again.');
    }
    setBusy(false);
    onChanged();
  };

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    await confirmLeaveWaitlist(occurrenceId);
    setBusy(false);
    onChanged();
  };

  if (status.my_position !== null) {
    return (
      <View style={styles.row} accessibilityLiveRegion="polite">
        <View style={styles.grow}>
          <T style={styles.strong}>You’re #{status.my_position} on the waitlist</T>
          <T variant="small">We’ll let you know if a spot opens up.</T>
        </View>
        <View style={styles.leave}>
          <Button label="Leave" kind="secondary" onPress={leave} busy={busy} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      <T variant="small" style={[styles.center, { color: t.ink }]}>
        This date is full.{waiting ? ` ${waiting}.` : ''} Join and we’ll let you know if a spot opens up.
      </T>
      <Button label="Join the waitlist" onPress={join} busy={busy} />
    </View>
  );
}

/** Shown above Book when a spot was offered to you from the waitlist. */
export function SpotOpenedNote() {
  const t = useNiklTheme();
  return (
    <View style={[styles.offer, { borderColor: t.accent, backgroundColor: t.accentSoft }]} accessible accessibilityRole="alert">
      <T style={styles.strong}>A spot opened up. Book it now</T>
      <T variant="small" style={{ color: t.ink }}>
        Spots go to whoever books first.
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1, gap: 2 },
  strong: { fontWeight: '700' },
  leave: { width: 110 },
  stack: { gap: space.sm },
  center: { textAlign: 'center' },
  offer: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 2 },
});
