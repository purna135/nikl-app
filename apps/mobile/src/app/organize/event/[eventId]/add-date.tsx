import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { formatEventTime, formatPaise, IST } from '@nikl/utils';
import { ComposerFrame, ComposerGate, Section, type DiscardCopy } from '@/components/composer';
import { Field, FieldError, Input, Stepper, SwitchRow, formStyles } from '@/components/event-form/form-bits';
import { DateSheet, PickerButton, shownDay, shownTime, TimeSheet } from '@/components/event-form/when-pickers';
import { Button, EmptyState } from '@/components/ui';
import { addDays, dayLabel, digitsOnly, endsAtFor, istMoment, MAX_REPEAT_WEEKS, MIN_REPEAT_WEEKS, todayIST } from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { addEventDates, fetchEvent, OrganizerError, type ClubEvent, type ClubEventDate } from '@/lib/organizer';
import { fontSize, space, useNiklTheme } from '@/theme';

const TITLE = 'Add a date';
const DISCARD: DiscardCopy = { title: 'Stop adding a date?', body: 'Nothing is added.', confirm: 'Stop' };
const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';

/** "19:30" for a stored moment, in India time. */
const istHhmm = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

/** What the new date's tickets will be: the latest date's ticket types. */
function ticketsLine(date: ClubEventDate | null): string {
  if (!date || date.ticket_tiers.length === 0) return 'No tickets: people just turn up.';
  return date.ticket_tiers
    .map((t) => `${t.name} ${t.price_paise === 0 ? 'free' : formatPaise(t.price_paise)}${t.quantity !== null ? ` × ${t.quantity}` : ''}`)
    .join(' · ');
}

/**
 * Add a date to an event (founder, 5 Dec 2026; D22): a day, start and end time, how many spots,
 * and optionally every week for a few weeks. Each new date gets the same ticket types, prices and
 * quantities as the event's latest date; a published event's new dates can be booked straight away.
 */
export default function AddDateScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  return <ComposerGate title={TITLE}>{() => <AddDateLoader eventId={eventId} />}</ComposerGate>;
}

function AddDateLoader({ eventId }: { eventId: string }) {
  const t = useNiklTheme();
  const load = useCallback(() => fetchEvent(eventId), [eventId]);
  const event = useFocusData(`org-event:add-date:${eventId}`, load);
  if (event.loading) return <ActivityIndicator color={t.muted} style={{ marginTop: space.xxl }} accessibilityLabel="Loading the event" />;
  if (!event.data) {
    return (
      <View style={{ padding: space.lg }}>
        <EmptyState emoji="📡" title="Couldn’t load the event" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: event.refresh }} />
      </View>
    );
  }
  return <AddDateForm event={event.data} />;
}

function AddDateForm({ event }: { event: ClubEvent }) {
  const t = useNiklTheme();
  // The latest date is the template: its time, length, spots and tickets.
  const latest = [...event.event_occurrences].sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime())[0] ?? null;
  const today = todayIST();
  // A week after the latest date (or a week from today if that's already past).
  const latestDay = latest ? new Date(new Date(latest.starts_at).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10) : today;
  const suggested = addDays(latestDay > today ? latestDay : today, 7);
  const [date, setDate] = useState<string | null>(suggested);
  const [start, setStart] = useState<string | null>(latest ? istHhmm(latest.starts_at) : null);
  const [end, setEnd] = useState<string | null>(latest?.ends_at ? istHhmm(latest.ends_at) : null);
  const [spots, setSpots] = useState(latest?.capacity ? String(latest.capacity) : '');
  const [repeat, setRepeat] = useState(false);
  const [weeks, setWeeks] = useState(4);
  const [open, setOpen] = useState<'date' | 'start' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const count = repeat ? weeks : 1;
  const lastDay = date && repeat ? dayLabel(addDays(date, 7 * (weeks - 1))) : null;

  async function save() {
    if (busy) return;
    if (!date || !start) return setError('Pick a day and a start time.');
    const startsAt = istMoment(date, start);
    if (new Date(startsAt).getTime() <= Date.now()) return setError('Pick a date and time in the future.');
    const capacity = spots.trim() ? Number(spots) : null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) return setError('Spots must be at least 1, or leave it empty for no limit.');
    setBusy(true);
    setError(null);
    try {
      const added = await addEventDates(event.id, { startsAt, endsAt: end ? endsAtFor(date, start, end) : undefined, capacity, weeks: count });
      showFlash(added === 1 ? `Date added: ${dayLabel(date)}` : `${added} dates added`);
      router.back();
    } catch (e) {
      setBusy(false);
      setError(e instanceof OrganizerError ? e.message : OFFLINE);
    }
  }

  const footer = (
    <>
      <FieldError text={error} />
      <Button label={count === 1 ? 'Add date' : `Add ${count} dates`} onPress={save} busy={busy} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={!busy} busy={busy} footer={footer} discard={DISCARD}>
      <Text style={[styles.forEvent, { color: t.muted }]} numberOfLines={2}>
        {`For ${event.title}`}
      </Text>

      <Section title="When" hint="India time (IST). An end time before the start means it ends after midnight.">
        <View style={styles.pair}>
          <PickerButton label="Date" value={shownDay(date)} placeholder="Pick a day" onPress={() => setOpen('date')} />
          <PickerButton label="Starts" value={shownTime(start)} placeholder="Pick a time" onPress={() => setOpen('start')} />
        </View>
        <View style={styles.pair}>
          <PickerButton label="Ends (optional)" value={shownTime(end)} placeholder="No end time" onPress={() => setOpen('end')} />
        </View>
        <SwitchRow label="Every week" sub="Add the same time for a few weeks" value={repeat} onChange={setRepeat} />
        {repeat && (
          <View style={[formStyles.card, { borderColor: t.line }]}>
            <View style={formStyles.row}>
              <Text style={[styles.label, formStyles.grow, { color: t.ink }]}>How many weeks?</Text>
              <Stepper value={weeks} min={MIN_REPEAT_WEEKS} max={MAX_REPEAT_WEEKS} onChange={setWeeks} unit="weeks" />
            </View>
            {lastDay ? <Text style={[formStyles.hint, { color: t.muted }]}>{`The last one is ${lastDay}.`}</Text> : null}
          </View>
        )}
      </Section>

      <Section title="Spots and tickets">
        <Field label="Spots on each date" optional>
          <Input
            value={spots}
            onChangeText={(v) => setSpots(digitsOnly(v))}
            placeholder="No limit"
            keyboardType="number-pad"
            maxLength={5}
            accessibilityLabel="Spots on each date. Optional"
          />
        </Field>
        <View style={[formStyles.card, { borderColor: t.line }]}>
          <Text style={[styles.label, { color: t.ink }]}>Tickets</Text>
          <Text style={[formStyles.hint, { color: t.muted }]}>{ticketsLine(latest)}</Text>
          <Text style={[formStyles.hint, { color: t.muted }]}>The same ticket types and prices as your latest date. Sales start from zero.</Text>
        </View>
        {latest ? (
          <Text style={[formStyles.hint, { color: t.muted }]}>{`Your latest date: ${dayLabel(latestDay)}, ${formatEventTime(latest.starts_at)}.`}</Text>
        ) : null}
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
