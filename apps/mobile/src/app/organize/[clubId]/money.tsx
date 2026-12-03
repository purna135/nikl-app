import { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { formatEventWhen, formatPaise } from '@nikl/utils';
import { openOrganize, OrganizeScreen, organizeStyles, Pill, type PillTone } from '@/components/organize/frame';
import { EmptyState, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { fetchPayoutAccount, type PayoutAccount } from '@/lib/club-home';
import { useFocusData } from '@/lib/focus-data';
import { fetchMoney, type MoneyRow } from '@/lib/organizer';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

type PayoutState = 'cancelled' | 'upcoming' | 'holding' | 'ready';

const STATE: Record<PayoutState, { label: string; tone: PillTone }> = {
  upcoming: { label: 'Upcoming', tone: 'muted' },
  holding: { label: 'Paid out after 24 h', tone: 'warn' },
  ready: { label: 'Ready to pay out', tone: 'good' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
};

const stateOf = (row: MoneyRow) => STATE[row.payout_state as PayoutState] ?? STATE.upcoming;
const rupees = (paise: number) => formatPaise(Number(paise), { zeroAsFree: false });

type MoneyData = { rows: MoneyRow[]; payout: PayoutAccount | null };

/**
 * What the club earned per date (DECISIONS.md P31), like the website's Money panel. Sales are
 * ticket prices after promo codes; the 4% booking fee is paid by guests and goes to Nikl. Each
 * date's money is paid out 24 hours after it ends. Amounts are whole paise.
 */
export default function MoneyScreen() {
  const t = useNiklTheme();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const { clubs } = useActingAs();
  const club = clubs.find((c) => c.id === clubId) ?? null;
  const load = useCallback(async (): Promise<MoneyData> => {
    const [rows, payout] = await Promise.all([fetchMoney(clubId ?? ''), fetchPayoutAccount(clubId ?? '')]);
    return { rows, payout };
  }, [clubId]);
  const money = useFocusData(clubId ? `club-home:money:${clubId}` : null, load);

  let body;
  if (money.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your money" style={{ marginVertical: space.lg }} />;
  } else if (!money.data) {
    body = <EmptyState emoji="📡" title="Couldn’t load your money" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: money.refresh }} />;
  } else {
    const { rows, payout } = money.data;
    const sum = (state: PayoutState) => rows.filter((r) => r.payout_state === state).reduce((s, r) => s + Number(r.sales_paise), 0);
    const refunded = rows.reduce((s, r) => s + Number(r.refunded_paise), 0);
    const fees = rows.reduce((s, r) => s + Number(r.fees_paise), 0);
    const shown = rows.filter((r) => r.bookings > 0 || Number(r.refunded_paise) > 0);
    body = (
      <>
        {money.failed && (
          <Text style={[organizeStyles.hint, { color: t.warn }]} accessibilityLiveRegion="polite">
            Couldn’t refresh. Showing the last numbers.
          </Text>
        )}
        <T variant="small">
          {payout === null
            ? 'Payout account: couldn’t check right now.'
            : payout.connected
              ? `Payouts go to the bank account ending ${payout.bankLast4 ?? '····'}.`
              : 'Payout account: not set up yet. Nikl sets it up with you.'}
        </T>
        <View style={styles.totals}>
          <Total label="Upcoming dates" value={rupees(sum('upcoming'))} />
          <Total label="Paid out after 24 h" value={rupees(sum('holding'))} />
          <Total label="Ready to pay out" value={rupees(sum('ready'))} />
          <Total label="Refunded" value={rupees(refunded)} />
        </View>
        {fees > 0 && <T variant="small">Booking fees paid by guests (they go to Nikl, not counted in your sales): {rupees(fees)}</T>}

        <View style={organizeStyles.section}>
          <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
            By date
          </Text>
          {shown.length === 0 ? (
            <T variant="muted">No paid bookings yet. Sales show here per date as people book.</T>
          ) : (
            shown.map((r) => <MoneyDate key={r.occurrence_id} row={r} />)
          )}
        </View>
      </>
    );
  }

  return (
    <OrganizeScreen
      title="Money"
      sub={club?.name}
      refreshControl={<RefreshControl refreshing={money.refreshing} onRefresh={money.refresh} tintColor={t.muted} colors={[t.accent]} />}>
      {body}
      <T variant="small">
        Sales are ticket prices after promo codes. The 4% booking fee is paid by guests and goes to Nikl. Each date’s money is paid to your bank 24 hours
        after it ends, through Razorpay, once your payout account is set up (Nikl does this with you).
      </T>
    </OrganizeScreen>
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

function MoneyDate({ row: r }: { row: MoneyRow }) {
  const t = useNiklTheme();
  const s = stateOf(r);
  const details = [
    formatEventWhen(r.starts_at),
    `${r.tickets} ticket${r.tickets === 1 ? '' : 's'}`,
    r.checked_in > 0 ? `${r.checked_in} checked in` : null,
    Number(r.refunded_paise) > 0 ? `${rupees(r.refunded_paise)} refunded` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const sales = rupees(r.sales_paise);
  return (
    <Pressable
      onPress={() => openOrganize(`/organize/date/${r.occurrence_id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${r.event_title}. ${details}. Sales ${sales}. ${s.label}`}
      accessibilityHint="Opens this date’s guest list"
      style={({ pressed }) => [organizeStyles.row, styles.date, { borderBottomColor: t.hair, backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
      <View style={organizeStyles.rowMain}>
        <Text style={[organizeStyles.rowTitle, { color: t.ink }]} numberOfLines={2}>
          {r.event_title}
        </Text>
        <Text style={[organizeStyles.rowSub, { color: t.muted }]}>{details}</Text>
      </View>
      <View style={organizeStyles.rowSide}>
        <Text style={[styles.sales, { color: t.ink }]}>{sales}</Text>
        <Pill tone={s.tone}>{s.label}</Pill>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { flexBasis: '47%', flexGrow: 1, borderRadius: radius.md, padding: space.md, gap: 2 },
  totalLabel: { fontSize: fontSize.sm },
  totalValue: { fontSize: fontSize.xl, fontWeight: '700' },
  date: { borderBottomWidth: StyleSheet.hairlineWidth },
  sales: { fontSize: fontSize.md + 1, fontWeight: '700' },
});
