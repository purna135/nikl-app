import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { IST } from '@nikl/utils';
import { ComposerFrame, ComposerGate, Section, type DiscardCopy } from '@/components/composer';
import { Field, FieldError, Input, PrefixInput, TextButton, formStyles } from '@/components/event-form/form-bits';
import { DateSheet, PickerButton, shownDay, shownTime, TimeSheet } from '@/components/event-form/when-pickers';
import { Button, EmptyState } from '@/components/ui';
import { addDays, digitsOnly, endsAtFor, istMoment, MAX_TIERS, rupeesOnly, todayIST } from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { fetchDateForEdit, OrganizerError, updateEventDate, type DateForEdit } from '@/lib/organizer';
import { fontSize, space, useNiklTheme } from '@/theme';

const TITLE = 'Edit date';
const DISCARD: DiscardCopy = { title: 'Discard your changes?', body: 'The date stays as it was.', confirm: 'Discard' };
const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';

/** "2026-12-06" and "19:30" for a stored moment, in India time. */
const istParts = (iso: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}` };
};

type TierForm = { key: string; id?: string; name: string; price: string; quantity: string; sold: number };
let tierKey = 0;

/**
 * Change one date (founder, 8 Dec 2026; D23): its time, spots and ticket types and prices. Everyone
 * booked hears when the time moves, and their reminders are sent again. Spots and amounts can't go
 * below what's booked, and a ticket type with sales can't be removed. New prices apply to new
 * bookings; people who already booked keep what they paid.
 */
export default function EditDateScreen() {
  const { occurrenceId } = useLocalSearchParams<{ occurrenceId: string }>();
  return <ComposerGate title={TITLE}>{() => <EditDateLoader occurrenceId={occurrenceId} />}</ComposerGate>;
}

function EditDateLoader({ occurrenceId }: { occurrenceId: string }) {
  const t = useNiklTheme();
  const load = useCallback(() => fetchDateForEdit(occurrenceId), [occurrenceId]);
  const date = useFocusData(`org-date:edit:${occurrenceId}`, load);
  if (date.loading) return <ActivityIndicator color={t.muted} style={{ marginTop: space.xxl }} accessibilityLabel="Loading the date" />;
  if (!date.data) {
    return (
      <View style={{ padding: space.lg }}>
        {date.failed ? (
          <EmptyState emoji="📡" title="Couldn’t load the date" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: date.refresh }} />
        ) : (
          <EmptyState emoji="🔍" title="Date not found" body="It may have been deleted, or it belongs to a club you don’t organize." />
        )}
      </View>
    );
  }
  // The form keeps what was typed even if the date reloads in the background.
  return <EditDateForm date={date.data} />;
}

function EditDateForm({ date: occ }: { date: DateForEdit }) {
  const t = useNiklTheme();
  const today = todayIST();
  const start0 = istParts(occ.starts_at);
  const end0 = occ.ends_at ? istParts(occ.ends_at).time : null;
  const [date, setDate] = useState<string | null>(start0.day);
  const [start, setStart] = useState<string | null>(start0.time);
  const [end, setEnd] = useState<string | null>(end0);
  const [spots, setSpots] = useState(occ.capacity ? String(occ.capacity) : '');
  const free = occ.ticket_tiers.length === 0;
  const [tiers, setTiers] = useState<TierForm[]>(() =>
    occ.ticket_tiers.map((x) => ({
      key: `t${++tierKey}`,
      id: x.id,
      name: x.name,
      price: String(x.price_paise / 100),
      quantity: x.quantity !== null ? String(x.quantity) : '',
      sold: x.sold,
    })),
  );
  const [initialTiers] = useState(() => JSON.stringify(tiers));
  const [open, setOpen] = useState<'date' | 'start' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const moved = date !== start0.day || start !== start0.time || end !== end0;
  const dirty = moved || spots !== (occ.capacity ? String(occ.capacity) : '') || JSON.stringify(tiers) !== initialTiers;
  const booked = occ.seats_taken;

  const setTier = (key: string, patch: Partial<TierForm>) => {
    setTiers((list) => list.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    setError(null);
  };

  async function save() {
    if (busy) return;
    if (!date || !start) return setError('Pick a day and a start time.');
    const startsAt = istMoment(date, start);
    if (new Date(startsAt).getTime() <= Date.now()) return setError('Pick a date and time in the future.');
    const capacity = spots.trim() ? Number(spots) : null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < Math.max(booked, 1))) {
      return setError(booked > 0 ? `Spots can’t go below the ${booked} already booked.` : 'Spots must be at least 1, or leave it empty for no limit.');
    }
    for (const x of tiers) {
      const price = Math.round(Number.parseFloat(x.price || '0') * 100);
      const quantity = x.quantity.trim() ? Number(x.quantity) : null;
      if (!x.name.trim()) return setError('Name every ticket type.');
      if (!(price >= 100 && price <= 10_000_000)) return setError('Ticket prices go from ₹1 to ₹1,00,000.');
      if (quantity !== null && (quantity < 1 || quantity < x.sold)) return setError(`${x.name.trim()} has ${x.sold} sold, so it can’t be fewer than that.`);
    }
    setBusy(true);
    setError(null);
    try {
      await updateEventDate(occ.id, {
        startsAt,
        endsAt: end ? endsAtFor(date, start, end) : null,
        capacity,
        tiers: free
          ? null
          : tiers.map((x) => ({ id: x.id, name: x.name, pricePaise: Math.round(Number.parseFloat(x.price) * 100), quantity: x.quantity.trim() ? Number(x.quantity) : null })),
      });
      showFlash(moved && booked > 0 ? 'Saved. Everyone booked was told about the new time.' : 'Saved.');
      router.back();
    } catch (e) {
      setBusy(false);
      setError(e instanceof OrganizerError ? e.message : OFFLINE);
    }
  }

  const footer = (
    <>
      <FieldError text={error} />
      <Button label="Save changes" onPress={save} busy={busy} disabled={!dirty} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={dirty && !busy} busy={busy} footer={footer} discard={DISCARD}>
      <Text style={[styles.forEvent, { color: t.muted }]} numberOfLines={2}>
        {occ.events?.title ?? 'Event'}
      </Text>

      <Section title="When" hint="India time (IST). An end time before the start means it ends after midnight.">
        <View style={styles.pair}>
          <PickerButton label="Date" value={shownDay(date)} placeholder="Pick a day" onPress={() => setOpen('date')} />
          <PickerButton label="Starts" value={shownTime(start)} placeholder="Pick a time" onPress={() => setOpen('start')} />
        </View>
        <View style={styles.pair}>
          <PickerButton label="Ends (optional)" value={shownTime(end)} placeholder="No end time" onPress={() => setOpen('end')} />
        </View>
        {moved && booked > 0 ? (
          <Text style={[formStyles.hint, { color: t.warn }]}>{`Everyone booked (${booked === 1 ? '1 person' : `${booked} people`}) gets a message about the new time, and their reminders are sent again.`}</Text>
        ) : null}
      </Section>

      <Section title="Spots">
        <Field label="Spots on this date" optional hint={booked > 0 ? `${booked} booked so far.` : undefined}>
          <Input
            value={spots}
            onChangeText={(v) => {
              setSpots(digitsOnly(v));
              setError(null);
            }}
            placeholder="No limit"
            keyboardType="number-pad"
            maxLength={5}
            accessibilityLabel="Spots on this date. Optional"
          />
        </Field>
      </Section>

      <Section title="Tickets" hint={free ? undefined : 'New prices apply to new bookings. People who already booked keep what they paid.'}>
        {free ? (
          <Text style={[formStyles.hint, { color: t.muted }]}>A free RSVP: people book a spot without paying.</Text>
        ) : (
          <>
            {tiers.map((x, i) => (
              <View key={x.key} style={[formStyles.card, { borderColor: t.line }]}>
                <View style={formStyles.row}>
                  <Text style={[styles.label, formStyles.grow, { color: t.ink }]}>{x.sold > 0 ? `Ticket type ${i + 1} · ${x.sold} sold` : `Ticket type ${i + 1}`}</Text>
                  {x.sold === 0 && tiers.length > 1 && (
                    <TextButton label="Remove" danger a11y={`Remove ticket type ${i + 1}`} onPress={() => setTiers((list) => list.filter((y) => y.key !== x.key))} />
                  )}
                </View>
                <Input value={x.name} onChangeText={(v) => setTier(x.key, { name: v })} placeholder="Regular" maxLength={40} accessibilityLabel={`Ticket type ${i + 1} name`} />
                <View style={styles.pair}>
                  <View style={formStyles.grow}>
                    <PrefixInput
                      prefix="₹"
                      value={x.price}
                      onChangeText={(v) => setTier(x.key, { price: rupeesOnly(v) })}
                      placeholder="199"
                      keyboardType="decimal-pad"
                      maxLength={9}
                      accessibilityLabel={`Ticket type ${i + 1} price in rupees`}
                    />
                  </View>
                  <View style={formStyles.grow}>
                    <Input
                      value={x.quantity}
                      onChangeText={(v) => setTier(x.key, { quantity: digitsOnly(v) })}
                      placeholder="Qty (optional)"
                      keyboardType="number-pad"
                      maxLength={6}
                      accessibilityLabel={`Ticket type ${i + 1} quantity, optional`}
                    />
                  </View>
                </View>
              </View>
            ))}
            {tiers.length < MAX_TIERS && (
              <TextButton label="+ Add ticket type" onPress={() => setTiers((list) => [...list, { key: `t${++tierKey}`, name: '', price: '', quantity: '', sold: 0 }])} />
            )}
          </>
        )}
      </Section>

      {open === 'date' && <DateSheet visible title="Which day?" value={date} min={today} max={addDays(today, 365)} onPick={setDate} onClose={() => setOpen(null)} />}
      {open === 'start' && <TimeSheet visible title="Starts at" body="India time (IST)" value={start} onPick={setStart} onClose={() => setOpen(null)} />}
      {open === 'end' && (
        <TimeSheet
          visible
          title="Ends at"
          body="Optional. A time before the start means it ends after midnight."
          value={end}
          onPick={setEnd}
          onClear={() => setEnd(null)}
          clearLabel="No end time"
          onClose={() => setOpen(null)}
        />
      )}
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  forEvent: { fontSize: fontSize.md, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: space.sm },
  label: { fontSize: fontSize.md, fontWeight: '600' },
});
