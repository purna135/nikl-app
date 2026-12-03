import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventTime, formatEventWhen, parseTicketScan } from '@nikl/utils';
import { Button, EmptyState, T } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { useNow } from '@/lib/booking';
import {
  dismissDoorNotice,
  doorCounts,
  refreshDoor,
  savedCheckinDates,
  scanAtDoor,
  syncDoor,
  undoAtDoor,
  useDoor,
  type DoorState,
  type Guest,
  type ScanOutcome,
} from '@/lib/checkin';
import { showFlash } from '@/lib/flash';
import { formatSavedAt } from '@/lib/offline';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** The same QR code read again within this long (it's still in view) is ignored. */
const REPEAT_MS = 3000;
/** While scans wait to be sent, try again this often. */
const SYNC_MS = 15_000;
/** Keep the saved guest list fresh (other doors' scans) while the scanner is open. */
const LIST_MS = 2 * 60_000;

/** Result colours: they mean go, careful and stop, so they stay the same in light and dark mode. */
const TONES = {
  go: { bg: '#15803D', glyph: '✓' },
  wait: { bg: '#B45309', glyph: '!' },
  stop: { bg: '#B91C1C', glyph: '✕' },
} as const;
type Tone = keyof typeof TONES;

type Card = { tone: Tone; title: string; lines: string[]; undoTicketId: string | null };

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/checkin');
}

/** What to show the door for one scan. */
function describe(outcome: ScanOutcome): Card {
  if (outcome.kind === 'no_list') {
    return {
      tone: 'stop',
      title: 'Can’t check this ticket offline',
      lines: ['The guest list isn’t saved on this phone yet. Connect to the internet once to download it.'],
      undoTicketId: null,
    };
  }
  if (outcome.kind === 'error') return { tone: 'stop', title: 'Couldn’t check this ticket', lines: [outcome.message], undoTicketId: null };

  const s = outcome.scan;
  const name = s.guest_name ?? 'Guest';
  const kind = [s.tier_name, s.admits && s.admits > 1 ? `Admits ${s.admits}` : null].filter(Boolean).join(' · ');
  switch (s.result) {
    case 'ok':
      return {
        tone: 'go',
        title: 'Let them in',
        lines: [name, kind, outcome.offline ? 'Checked in (offline, will sync)' : ''].filter(Boolean),
        undoTicketId: outcome.offline ? null : s.ticket_id,
      };
    case 'already': {
      const when = s.checked_in_at ? ` at ${formatEventTime(s.checked_in_at)}` : '';
      const by = s.checked_in_by_name ? ` by ${s.checked_in_by_name}` : s.checked_in_at ? ' on this phone' : '';
      return { tone: 'wait', title: `Already checked in${when}${by}`, lines: [name, kind].filter(Boolean), undoTicketId: null };
    }
    case 'void':
      return { tone: 'stop', title: 'Refunded or cancelled ticket', lines: [name, kind].filter(Boolean), undoTicketId: null };
    case 'wrong_date':
      return {
        tone: 'stop',
        title: s.other_starts_at ? `Ticket for another date (${formatEventWhen(s.other_starts_at)})` : 'Ticket for another date',
        lines: [s.guest_name ?? ''].filter(Boolean),
        undoTicketId: null,
      };
    default:
      return { tone: 'stop', title: 'Not a ticket for this event', lines: [s.ticket_code ?? ''].filter(Boolean), undoTicketId: null };
  }
}

function feedback(card: Card) {
  const type =
    card.tone === 'go'
      ? Haptics.NotificationFeedbackType.Success
      : card.tone === 'wait'
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Error;
  Haptics.notificationAsync(type).catch(() => {});
  AccessibilityInfo.announceForAccessibility([card.title, ...card.lines].join('. '));
}

/** Door check-in for one date: scan QR codes, type codes or find guests by name; works offline. */
export default function DoorScreen() {
  const t = useNiklTheme();
  const { occurrenceId } = useLocalSearchParams<{ occurrenceId: string }>();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const info = useMemo(
    () => (userId ? (savedCheckinDates(userId)?.dates.find((d) => d.occurrence_id === occurrenceId) ?? null) : null),
    [userId, occurrenceId],
  );

  let body;
  if (userId && occurrenceId) {
    body = <Door userId={userId} occurrenceId={occurrenceId} />;
  } else if (authLoading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading" style={{ marginTop: space.xl }} />;
  } else {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔐" title="Log in first" body="Door check-in is for the club’s organizers." action={{ label: 'Log in', onPress: () => router.push('/login') }} />
      </View>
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
        <View style={{ flex: 1 }} accessible accessibilityRole="header">
          <T variant="heading" numberOfLines={1}>
            {info?.event_title ?? 'Door check-in'}
          </T>
          {info ? (
            <T variant="small" numberOfLines={1}>
              {[formatEventWhen(info.starts_at), info.venue_name].filter(Boolean).join(' · ')}
            </T>
          ) : null}
        </View>
      </View>
      {body}
    </SafeAreaView>
  );
}

function Door({ userId, occurrenceId }: { userId: string; occurrenceId: string }) {
  const t = useNiklTheme();
  const door = useDoor(userId, occurrenceId);
  const focused = useIsFocused();
  const now = useNow(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const lastRead = useRef<{ data: string; at: number } | null>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // Opening (or coming back to) the scanner sends offline scans and downloads the guest list.
  useFocusEffect(
    useCallback(() => {
      void refreshDoor(userId, occurrenceId);
    }, [userId, occurrenceId]),
  );

  const hasQueue = door.queue.length > 0;
  useEffect(() => {
    if (!focused || !hasQueue) return;
    const timer = setInterval(() => void syncDoor(userId, occurrenceId), SYNC_MS);
    return () => clearInterval(timer);
  }, [focused, hasQueue, userId, occurrenceId]);

  useEffect(() => {
    if (!focused) return;
    const timer = setInterval(() => void refreshDoor(userId, occurrenceId), LIST_MS);
    return () => clearInterval(timer);
  }, [focused, userId, occurrenceId]);

  /** `source` is "camera", "typed" or the ticket id of a guest-list row (for its spinner). */
  const check = async (text: string, source: string) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(source);
    if (source !== 'camera') {
      Keyboard.dismiss();
      scroll.current?.scrollTo({ y: 0, animated: true });
    }
    let outcome: ScanOutcome;
    try {
      outcome = await scanAtDoor(userId, occurrenceId, text);
    } catch {
      outcome = { kind: 'error', message: 'Something went wrong. Try again.' };
    }
    const next = describe(outcome);
    track('ticket_scanned', {
      result: outcome.kind === 'result' ? outcome.scan.result : outcome.kind,
      offline: outcome.kind === 'result' ? outcome.offline : outcome.kind === 'no_list',
      camera: source === 'camera',
    });
    busyRef.current = false;
    setBusy(null);
    setCard(next);
    feedback(next);
    return true;
  };

  const onBarcode = ({ data }: BarcodeScanningResult) => {
    const at = Date.now();
    const last = lastRead.current;
    if (last && last.data === data) {
      // Still in view: keep ignoring it until it has been out of view for a moment.
      const recent = at - last.at < REPEAT_MS;
      lastRead.current = { data, at };
      if (recent || busyRef.current) return;
    } else if (busyRef.current) {
      return;
    }
    lastRead.current = { data, at };
    void check(data, 'camera');
  };

  const submitTyped = () => {
    const text = typed.trim();
    if (!text) return;
    if (!parseTicketScan(text)) {
      setTypedError('That doesn’t look like a ticket code. Codes look like NKL-7K2QX9.');
      return;
    }
    void check(text, 'typed').then((done) => {
      if (done) setTyped('');
    });
  };

  const undo = async (ticketId: string) => {
    setUndoing(true);
    const problem = await undoAtDoor(userId, occurrenceId, ticketId);
    setUndoing(false);
    if (problem) {
      Alert.alert('Couldn’t undo', problem);
      return;
    }
    setCard(null);
    showFlash('Check-in undone');
  };

  const pull = async () => {
    setPulling(true);
    await refreshDoor(userId, occurrenceId);
    setPulling(false);
  };

  const counts = doorCounts(door.guests);
  const hasList = door.savedAt !== null;
  const q = query.trim().toLowerCase();
  const matches = q
    ? door.guests
        .filter((g) => [g.guest_name, g.guest_username, g.ticket_code].some((field) => field?.toLowerCase().includes(q)))
        .slice(0, 30)
    : [];

  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={t.muted} />}>
      <View style={styles.counts} accessible>
        {hasList ? (
          <>
            <T variant="heading">
              Checked in {counts.checkedIn} of {counts.tickets}
            </T>
            {counts.people !== counts.tickets && (
              <T variant="small">
                {counts.peopleIn} of {counts.people} people, as some tickets admit more than one
              </T>
            )}
          </>
        ) : door.online === false ? (
          <T variant="muted">The guest list isn’t saved on this phone yet.</T>
        ) : (
          <T variant="muted">Loading the guest list…</T>
        )}
      </View>

      <StatusBanner door={door} now={now} onDismiss={(id) => dismissDoorNotice(userId, occurrenceId, id)} />

      <Scanner active={focused} onRead={onBarcode} />

      {busy ? (
        <View style={[styles.result, styles.resultRow, { backgroundColor: t.surface2 }]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={t.ink} />
          <T style={{ fontWeight: '600' }}>Checking…</T>
        </View>
      ) : card ? (
        <ResultCard card={card} canUndo={door.online !== false} undoing={undoing} onUndo={undo} />
      ) : (
        <View style={[styles.result, { backgroundColor: t.surface2 }]}>
          <T variant="muted">Point the camera at a ticket’s QR code, or type a code below.</T>
        </View>
      )}

      <View style={styles.section}>
        <T variant="heading" accessibilityRole="header">
          Type a code
        </T>
        <View style={styles.inputRow}>
          <TextInput
            value={typed}
            onChangeText={(v) => {
              setTyped(v);
              setTypedError(null);
            }}
            onSubmitEditing={submitTyped}
            placeholder="NKL-7K2QX9"
            placeholderTextColor={t.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="go"
            accessibilityLabel="Ticket code"
            style={[styles.input, styles.codeInput, { color: t.ink, borderColor: t.line, backgroundColor: t.surface }]}
          />
          <Button label="Check in" onPress={submitTyped} busy={busy === 'typed'} disabled={!typed.trim() || (busy !== null && busy !== 'typed')} />
        </View>
        {typedError && (
          <T variant="small" style={{ color: t.warn }} accessibilityRole="alert">
            {typedError}
          </T>
        )}
      </View>

      <View style={styles.section}>
        <T variant="heading" accessibilityRole="header">
          Find a guest
        </T>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name"
          placeholderTextColor={t.muted}
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="Search the guest list by name"
          style={[styles.input, { color: t.ink, borderColor: t.line, backgroundColor: t.surface }]}
        />
        {q && !hasList ? (
          <T variant="muted">The guest list isn’t loaded yet.</T>
        ) : q && matches.length === 0 ? (
          <T variant="muted">No one on the guest list matches “{query.trim()}”.</T>
        ) : (
          matches.map((g) => (
            <GuestRow
              key={g.ticket_id}
              guest={g}
              busy={busy === g.ticket_id}
              disabled={busy !== null}
              onCheckIn={() => void check(g.ticket_code, g.ticket_id)}
            />
          ))
        )}
      </View>
    </ScrollView>
  );
}

/** Camera viewfinder, or what to do when the camera can't be used. */
function Scanner({ active, onRead }: { active: boolean; onRead: (result: BarcodeScanningResult) => void }) {
  const t = useNiklTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [failed, setFailed] = useState(false);

  if (!permission) {
    return (
      <View style={[styles.camera, styles.cameraNote, { backgroundColor: t.surface2 }]}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Starting the camera" />
      </View>
    );
  }

  if (!permission.granted || failed) {
    const canAsk = !failed && permission.canAskAgain;
    return (
      <View style={[styles.cameraNote, { backgroundColor: t.surface2 }]}>
        <T style={{ fontWeight: '600', textAlign: 'center' }}>
          {failed ? 'Couldn’t start the camera' : canAsk ? 'Scan tickets with your camera' : 'Camera access is off'}
        </T>
        <T variant="muted" style={{ textAlign: 'center' }}>
          {failed
            ? 'Type codes or find guests by name below.'
            : canAsk
              ? 'Nikl uses the camera only here, to read ticket QR codes.'
              : 'Turn it on for Nikl in Settings to scan QR codes. Until then, type codes or find guests by name below.'}
        </T>
        {!failed && (
          <View style={{ alignSelf: 'stretch' }}>
            <Button
              label={canAsk ? 'Turn on the camera' : 'Open Settings'}
              kind="secondary"
              onPress={() => void (canAsk ? requestPermission() : Linking.openSettings())}
            />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.camera, { backgroundColor: '#000000' }]} accessible accessibilityLabel="Camera, scanning for ticket QR codes">
      {active && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onRead}
          onMountError={() => setFailed(true)}
        />
      )}
      <View style={styles.frame} />
    </View>
  );
}

function ResultCard({ card, canUndo, undoing, onUndo }: { card: Card; canUndo: boolean; undoing: boolean; onUndo: (ticketId: string) => void }) {
  const tone = TONES[card.tone];
  // Undo needs the server, so it only shows while the phone is online.
  const undoId = canUndo ? card.undoTicketId : null;
  return (
    <View style={[styles.result, { backgroundColor: tone.bg }]} accessibilityLiveRegion="assertive">
      <View style={styles.resultRow} accessible accessibilityLabel={[card.title, ...card.lines].join('. ')}>
        <View style={styles.glyphCircle}>
          <Text style={[styles.glyph, { color: tone.bg }]}>{tone.glyph}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.resultTitle}>{card.title}</Text>
          {card.lines.map((line, i) => (
            <Text key={`${i}-${line}`} style={i === 0 ? styles.resultName : styles.resultLine}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      {undoId && (
        <Pressable
          onPress={() => onUndo(undoId)}
          disabled={undoing}
          accessibilityRole="button"
          accessibilityLabel="Undo this check-in"
          accessibilityState={{ disabled: undoing, busy: undoing }}
          style={({ pressed }) => [styles.undo, { opacity: pressed ? 0.8 : 1 }]}>
          {undoing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.undoText}>Undo</Text>}
        </Pressable>
      )}
    </View>
  );
}

/** Offline, scans waiting to sync, and anything the sync found out. */
function StatusBanner({ door, now, onDismiss }: { door: DoorState; now: Date; onDismiss: (id: number) => void }) {
  const t = useNiklTheme();
  const waiting = door.queue.length;
  const parts: string[] = [];
  if (door.online === false) {
    parts.push(door.savedAt ? `Offline: using the guest list saved at ${formatSavedAt(door.savedAt, now)}` : 'Offline');
  }
  if (waiting > 0) parts.push(`${waiting} ${waiting === 1 ? 'scan' : 'scans'} ${door.syncing ? 'syncing…' : 'waiting to sync'}`);

  if (parts.length === 0 && !door.error && door.notices.length === 0) return null;
  return (
    <View style={styles.banners}>
      {parts.length > 0 && (
        <View style={[styles.banner, { backgroundColor: t.surface2 }]} accessibilityRole="alert">
          <T variant="small" style={{ color: t.ink, fontWeight: '600' }}>
            {parts.join(' · ')}
          </T>
        </View>
      )}
      {door.error && (
        <View style={[styles.banner, { backgroundColor: t.surface2 }]} accessibilityRole="alert">
          <T variant="small" style={{ color: t.warn }}>
            {door.error}
          </T>
        </View>
      )}
      {door.notices.map((n) => (
        <View key={n.id} style={[styles.banner, styles.notice, { backgroundColor: t.surface2 }]}>
          <T variant="small" style={{ color: t.ink, flex: 1 }} accessibilityRole="alert">
            {n.text}
          </T>
          <Pressable
            onPress={() => onDismiss(n.id)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            hitSlop={8}
            style={({ pressed }) => [styles.dismiss, { opacity: pressed ? 0.6 : 1 }]}>
            <Text style={{ color: t.muted, fontSize: fontSize.lg }}>✕</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function GuestRow({ guest: g, busy, disabled, onCheckIn }: { guest: Guest; busy: boolean; disabled: boolean; onCheckIn: () => void }) {
  const t = useNiklTheme();
  const name = g.guest_name ?? 'Guest';
  const meta = [g.guest_username ? `@${g.guest_username}` : null, g.tier_name, g.admits > 1 ? `admits ${g.admits}` : null, g.ticket_code]
    .filter(Boolean)
    .join(' · ');
  const status =
    g.ticket_status === 'used'
      ? g.checked_in_at
        ? `In at ${formatEventTime(g.checked_in_at)}`
        : 'Checked in'
      : g.ticket_status === 'void'
        ? 'Refunded or cancelled'
        : null;

  return (
    <View style={[styles.guest, { borderColor: t.hair }]}>
      <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={[name, meta, status].filter(Boolean).join(', ')}>
        <T style={{ fontWeight: '600' }} numberOfLines={1}>
          {name}
        </T>
        <T variant="small" numberOfLines={1}>
          {meta}
        </T>
      </View>
      {status ? (
        <T variant="small" style={styles.guestStatus}>
          {status}
        </T>
      ) : (
        <Pressable
          onPress={onCheckIn}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Check in ${name}`}
          accessibilityState={{ disabled, busy }}
          style={({ pressed }) => [styles.rowButton, { backgroundColor: t.accent, opacity: disabled && !busy ? 0.5 : pressed ? 0.85 : 1 }]}>
          {busy ? <ActivityIndicator color={t.onAccent} /> : <Text style={[styles.rowButtonText, { color: t.onAccent }]}>Check in</Text>}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.lg, paddingBottom: space.xxl },
  counts: { gap: 2 },
  banners: { gap: space.sm },
  banner: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dismiss: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  camera: { height: 260, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cameraNote: { borderRadius: radius.lg, padding: space.lg, gap: space.sm, alignItems: 'center', justifyContent: 'center', minHeight: 160 },
  frame: { width: 180, height: 180, borderRadius: radius.lg, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)', pointerEvents: 'none' },
  result: { borderRadius: radius.lg, padding: space.lg, gap: space.md, minHeight: 88, justifyContent: 'center' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  glyphCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 24, fontWeight: '800' },
  resultTitle: { color: '#FFFFFF', fontSize: fontSize.xxl, fontWeight: '800', letterSpacing: -0.4 },
  resultName: { color: '#FFFFFF', fontSize: fontSize.xl, fontWeight: '700' },
  resultLine: { color: '#FFFFFF', fontSize: fontSize.lg, fontWeight: '500' },
  undo: {
    alignSelf: 'flex-start',
    minHeight: touchTarget,
    minWidth: 96,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoText: { color: '#FFFFFF', fontSize: fontSize.lg, fontWeight: '700' },
  section: { gap: space.sm },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { minHeight: touchTarget + 4, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: fontSize.lg },
  codeInput: { flex: 1, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), letterSpacing: 1 },
  guest: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm, minHeight: touchTarget },
  guestStatus: { textAlign: 'right', maxWidth: 120 },
  rowButton: { minHeight: touchTarget - 4, minWidth: 92, borderRadius: radius.md, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
  rowButtonText: { fontSize: fontSize.md, fontWeight: '700' },
});
