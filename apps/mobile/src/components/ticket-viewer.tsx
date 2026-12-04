import { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatEventTime, formatEventWhen } from '@nikl/utils';
import { TicketQr } from '@/components/ticket-qr';
import { IconAction } from '@/components/ui';
import { ICONS } from '@/components/icon';
import type { MyBooking, Ticket } from '@/lib/booking';
import { placeLabel } from '@/lib/explore';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

/**
 * A booking's tickets, full screen (D17): the event at the top, then one big QR code per ticket on
 * a white card (scanners read black on white best), swipe sideways between tickets.
 */
export function TicketViewer({ booking, onClose }: { booking: MyBooking | null; onClose: () => void }) {
  // Keep showing the last booking while the window slides away.
  const [last, setLast] = useState<MyBooking | null>(booking);
  if (booking !== null && booking !== last) setLast(booking);
  const shown = booking ?? last;
  return (
    <Modal visible={booking !== null} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {shown && <ViewerBody key={shown.booking_id} booking={shown} onClose={onClose} />}
    </Modal>
  );
}

function ViewerBody({ booking: b, onClose }: { booking: MyBooking; onClose: () => void }) {
  const t = useNiklTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const cardWidth = width - space.lg * 2;
  const qrSize = Math.min(cardWidth - space.xl * 2, 300);
  const place = placeLabel(b.venue_name, b.area);

  return (
    <View style={[styles.screen, { backgroundColor: t.app, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, space.lg) }]}>
      <View style={styles.bar}>
        <IconAction icon={ICONS.close} size={26} label="Close tickets" onPress={onClose} />
      </View>
      <View style={styles.head}>
        <Text style={[styles.title, { color: t.ink }]} numberOfLines={2} accessibilityRole="header">
          {b.event_title}
        </Text>
        <Text style={[styles.meta, { color: t.muted }]}>{formatEventWhen(b.starts_at)}</Text>
        {place ? <Text style={[styles.meta, { color: t.muted }]}>{place}</Text> : null}
      </View>

      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={styles.pager}>
        {b.tickets.map((tk, i) => (
          <View key={tk.code} style={[styles.page, { width }]}>
            <TicketCard ticket={tk} occurrenceId={b.occurrence_id} position={i + 1} total={b.tickets.length} qrSize={qrSize} width={cardWidth} />
          </View>
        ))}
      </ScrollView>

      {b.tickets.length > 1 && (
        <View style={styles.dots} accessible accessibilityLabel={`Ticket ${index + 1} of ${b.tickets.length}. Swipe for the others.`}>
          {b.tickets.map((tk, i) => (
            <View key={tk.code} style={[styles.dot, { backgroundColor: i === index ? t.ink : t.line }, i === index && styles.dotOn]} />
          ))}
        </View>
      )}
      <Text style={[styles.tip, { color: t.muted }]}>Turn your screen brightness up at the door. If it won’t scan, the club can type the code.</Text>
    </View>
  );
}

/** One ticket: the QR while it can be used, or when it was checked in. Always black on white. */
function TicketCard({ ticket: tk, occurrenceId, position, total, qrSize, width }: { ticket: Ticket; occurrenceId: string; position: number; total: number; qrSize: number; width: number }) {
  const kind = [tk.tier, tk.admits > 1 ? `admits ${tk.admits}` : null].filter(Boolean).join(' · ');
  const spelled = tk.code.split('').join(' ');
  const done = tk.status !== 'valid';
  const status = tk.status === 'used' ? (tk.checked_in_at ? `Checked in at ${formatEventTime(tk.checked_in_at)}` : 'Checked in') : tk.status === 'void' ? 'No longer valid' : null;
  return (
    <View style={[styles.card, { width }]} accessible={done} accessibilityLabel={done ? [`Ticket ${spelled}`, kind, status].filter(Boolean).join(', ') : undefined}>
      <Text style={styles.cardTop}>{total > 1 ? `Ticket ${position} of ${total}` : 'Your ticket'}</Text>
      {done ? (
        <View style={[styles.doneBox, { width: qrSize, height: qrSize }]}>
          <Text style={styles.doneText}>{status}</Text>
        </View>
      ) : (
        <TicketQr occurrenceId={occurrenceId} code={tk.code} size={qrSize} />
      )}
      <Text style={[styles.code, done && styles.codeDone]} selectable accessibilityLabel={`Ticket code ${spelled}`}>
        {tk.code}
      </Text>
      {kind ? <Text style={styles.kind}>{kind}</Text> : null}
    </View>
  );
}

const INK = '#111114';
const MUTED = '#5C5C66';

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { paddingHorizontal: space.sm, flexDirection: 'row' },
  head: { paddingHorizontal: space.lg, gap: 2, marginBottom: space.lg },
  title: { fontSize: fontSize.xl, fontWeight: '800', letterSpacing: -0.3 },
  meta: { fontSize: fontSize.md },
  pager: { flexGrow: 0 },
  page: { alignItems: 'center' },
  // Black on white in light and dark mode alike, so every scanner can read it.
  card: { backgroundColor: '#FFFFFF', borderRadius: radius.xl, alignItems: 'center', paddingVertical: space.lg, gap: space.sm, boxShadow: '0 10px 30px rgba(0, 0, 0, 0.16)' },
  cardTop: { color: MUTED, fontSize: fontSize.sm, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  doneBox: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: '#F2F2F5' },
  doneText: { color: INK, fontSize: fontSize.lg, fontWeight: '700', textAlign: 'center', paddingHorizontal: space.lg },
  code: { color: INK, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 24, fontWeight: '700', letterSpacing: 4 },
  codeDone: { color: MUTED, fontSize: fontSize.lg },
  kind: { color: MUTED, fontSize: fontSize.md },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.lg },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOn: { width: 18 },
  tip: { fontSize: fontSize.sm, textAlign: 'center', paddingHorizontal: space.xl, marginTop: 'auto' },
});
