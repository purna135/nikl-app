import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, BBSR_AREAS } from '@nikl/utils';
import { ComposerFrame, Section, Segmented, type DiscardCopy } from '@/components/composer';
import { ChoiceChips, Field, FieldError, Input, PrefixInput, SwitchRow, TextButton, formStyles } from '@/components/event-form/form-bits';
import { PinField } from '@/components/event-form/pin-field';
import { PosterField } from '@/components/event-form/poster-field';
import { DateSheet, PickerButton, shownDay, shownTime, TimeSheet } from '@/components/event-form/when-pickers';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { Button, EmptyState } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { useAuth } from '@/lib/auth';
import {
  addDays,
  checkDraft,
  dayLabel,
  digitsOnly,
  draftIsDirty,
  emptyDraft,
  manageEventHref,
  MAX_REPEAT_WEEKS,
  MAX_TIERS,
  MIN_REPEAT_WEEKS,
  newTier,
  rupeesOnly,
  todayIST,
  type EventDraft,
  type FieldErrors,
  type TierDraft,
} from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { createEvent, OrganizerError, type MyClub } from '@/lib/organizer';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const TITLE = 'New event';
const DISCARD: DiscardCopy = { title: 'Throw away this event?', body: 'Nothing you’ve added so far is saved.', confirm: 'Throw away' };
const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c.id as string, label: `${c.emoji} ${c.short}`, a11y: c.name }));
const AREA_OPTIONS = BBSR_AREAS.map((a) => ({ value: a as string, label: a }));

/** The order fields appear on screen, so the first problem mentioned is the highest one. */
const ERROR_ORDER = ['_', 'title', 'category', 'startsAt', 'endsAt', 'venueName', 'venueAddress', 'pin', 'tiers', 'capacity', 'description'];
function firstError(errors: FieldErrors, tiers: TierDraft[]): string | null {
  const keys = [...ERROR_ORDER.slice(0, 9), ...tiers.flatMap((t) => ['name', 'price', 'quantity'].map((f) => `tier:${t.key}:${f}`)), ...ERROR_ORDER.slice(9)];
  for (const k of keys) if (errors[k]) return errors[k]!;
  return Object.values(errors)[0] ?? null;
}

/** New event for one of your clubs (`?club=<id>`, else the club you're acting as). Mirrors the website's form. */
export default function NewEventScreen() {
  const t = useNiklTheme();
  const params = useLocalSearchParams<{ club?: string }>();
  const { loading, session } = useAuth();
  const { clubs, clubsLoading, club: actingClub } = useActingAs();
  const wanted = typeof params.club === 'string' && params.club ? params.club : (actingClub?.id ?? null);
  const club = clubs.find((c) => c.id === wanted) ?? null;

  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!loading && !session) {
    body = (
      <EmptyState
        emoji="👋"
        title="Log in first"
        body="Use your phone number. We'll text you a 6-digit code, no password needed."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (loading || (clubsLoading && !club)) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading" style={{ marginTop: space.xxl }} />;
  } else if (!club || !session) {
    body = <EmptyState emoji="🔒" title="Only the club’s organizers can add events" body="Switch to your club’s account and try again from its page." />;
  } else {
    return <EventForm userId={session.user.id} club={club} />;
  }
  return (
    <ComposerFrame title={TITLE} dirty={false} busy={false} footer={null}>
      {body}
    </ComposerFrame>
  );
}

type Open = 'date' | 'start' | 'end' | null;

function EventForm({ userId, club }: { userId: string; club: MyClub }) {
  const t = useNiklTheme();
  const [draft, setDraft] = useState<EventDraft>(emptyDraft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<'draft' | 'publish' | null>(null);
  const [posterBusy, setPosterBusy] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [today] = useState(todayIST);

  const clearErrors = (...keys: string[]) =>
    setErrors((e) => {
      if (!keys.some((k) => e[k])) return e;
      const next = { ...e };
      keys.forEach((k) => delete next[k]);
      return next;
    });
  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K], ...errorKeys: string[]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errorKeys.length) clearErrors(...errorKeys);
  };
  const setTier = (key: string, patch: Partial<TierDraft>, field: 'name' | 'price' | 'quantity') => {
    setDraft((d) => ({ ...d, tiers: d.tiers.map((x) => (x.key === key ? { ...x, ...patch } : x)) }));
    clearErrors(`tier:${key}:${field}`, 'tiers');
  };

  async function save(publish: boolean) {
    if (busy || posterBusy) return;
    const check = checkDraft(draft, club.id, publish);
    if (!check.ok) {
      setErrors(check.errors);
      setMessage(firstError(check.errors, draft.tiers) ?? check.message);
      return;
    }
    setErrors({});
    setMessage(null);
    setBusy(publish ? 'publish' : 'draft');
    let eventId: string;
    let problem: string | null;
    try {
      ({ id: eventId, problem } = await createEvent({ ...check.input, pin: check.pin ?? null }));
    } catch (e) {
      setBusy(null);
      setMessage(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    const live = club.review_status === 'approved';
    if (problem) {
      // Saved, but a follow-up step didn't finish: say so plainly on the event's page.
      showFlash(problem);
      router.replace(manageEventHref(eventId));
      return;
    }
    showFlash(
      (publish
        ? live
          ? 'Your event is live.'
          : 'Event published. It goes live as soon as your club page is approved.'
        : 'Draft saved. Publish it when you’re ready.'),
    );
    router.replace(manageEventHref(eventId));
  }

  const lastDate = draft.repeat && draft.date ? dayLabel(addDays(draft.date, 7 * (draft.repeatWeeks - 1))) : null;
  const waiting = club.review_status !== 'approved';

  const footer = (
    <>
      {waiting && <Text style={[styles.note, { color: t.warn }]}>Your club page is waiting for approval. Published events go live as soon as it’s approved.</Text>}
      <FieldError text={message} />
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button label="Save as draft" kind="secondary" onPress={() => save(false)} busy={busy === 'draft'} disabled={busy !== null || posterBusy} />
        </View>
        <View style={styles.grow}>
          <Button label="Publish" onPress={() => save(true)} busy={busy === 'publish'} disabled={busy !== null || posterBusy} />
        </View>
      </View>
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={draftIsDirty(draft)} busy={busy !== null} footer={footer} discard={DISCARD}>
      <Text style={[styles.forClub, { color: t.muted }]}>For {club.name}</Text>

      <Section title="Poster">
        <PosterField userId={userId} value={draft.posterUrl} category={draft.category} onChange={(url) => set('posterUrl', url)} onBusy={setPosterBusy} />
      </Section>

      <Section title="Details">
        <Field label="Event name" error={errors.title}>
          <Input
            value={draft.title}
            onChangeText={(v) => set('title', v, 'title')}
            placeholder="Sunday Long Run"
            maxLength={120}
            invalid={Boolean(errors.title)}
            accessibilityLabel="Event name"
          />
        </Field>
        <Field label="Category" error={errors.category}>
          <ChoiceChips label="Category" options={CATEGORY_OPTIONS} value={draft.category} onChange={(v) => set('category', v, 'category')} />
        </Field>
      </Section>

      <Section title="When" hint="Times are India time (IST). An end time before the start means it ends after midnight.">
        <View style={styles.pair}>
          <PickerButton label="Date" value={shownDay(draft.date)} placeholder="Pick a day" onPress={() => setOpen('date')} invalid={Boolean(errors.startsAt)} />
          <PickerButton label="Starts" value={shownTime(draft.startTime)} placeholder="Pick a time" onPress={() => setOpen('start')} invalid={Boolean(errors.startsAt)} />
        </View>
        <FieldError text={errors.startsAt} />
        <View style={styles.pair}>
          <PickerButton label="Ends (optional)" value={shownTime(draft.endTime)} placeholder="No end time" onPress={() => setOpen('end')} invalid={Boolean(errors.endsAt)} />
        </View>
        <FieldError text={errors.endsAt} />
        <SwitchRow label="Repeats every week" value={draft.repeat} onChange={(v) => set('repeat', v)} />
        {draft.repeat && (
          <View style={[formStyles.card, { borderColor: t.line }]}>
            <View style={formStyles.row}>
              <Text style={[styles.label, formStyles.grow, { color: t.ink }]}>How many weeks?</Text>
              <Stepper
                value={draft.repeatWeeks}
                min={MIN_REPEAT_WEEKS}
                max={MAX_REPEAT_WEEKS}
                onChange={(n) => set('repeatWeeks', n)}
                unit="weeks"
              />
            </View>
            <Text style={[formStyles.hint, { color: t.muted }]}>
              Each week becomes its own date with its own tickets. You can cancel single dates later.
              {lastDate ? ` The last one is ${lastDate}.` : ''}
            </Text>
          </View>
        )}
      </Section>

      <Section title="Where">
        <Field label="Venue" error={errors.venueName}>
          <Input
            value={draft.venueName}
            onChangeText={(v) => set('venueName', v, 'venueName')}
            placeholder="Infocity Square"
            maxLength={120}
            invalid={Boolean(errors.venueName)}
            accessibilityLabel="Venue"
          />
        </Field>
        <Field label="Area" optional>
          <ChoiceChips label="Area" options={AREA_OPTIONS} value={draft.venueArea} onChange={(v) => set('venueArea', v)} clearable />
        </Field>
        <Field label="Address or landmark" optional error={errors.venueAddress}>
          <Input value={draft.venueAddress} onChangeText={(v) => set('venueAddress', v, 'venueAddress')} maxLength={200} accessibilityLabel="Address or landmark" />
        </Field>
        <PinField
          value={draft.pin}
          area={draft.venueArea}
          venueName={draft.venueName}
          onChange={(pin) => set('pin', pin, 'pin')}
          error={errors.pin}
          laterNote="Map pins work in Nikl’s test build. You can add one later from the event’s page there; until then, people see the area."
        />
      </Section>

      <Section title="Tickets">
        <Segmented
          options={[
            { value: 'free', label: 'Free RSVP', sub: 'People book a free spot' },
            { value: 'paid', label: 'Paid tickets', sub: 'People pay to book' },
          ]}
          value={draft.paid ? 'paid' : 'free'}
          onChange={(v) => set('paid', v === 'paid', 'tiers')}
        />
        {draft.paid && (
          <View style={styles.tiers}>
            {draft.tiers.map((tier, i) => (
              <TierRow
                key={tier.key}
                tier={tier}
                index={i}
                removable={draft.tiers.length > 1}
                errors={errors}
                onChange={(patch, field) => setTier(tier.key, patch, field)}
                onRemove={() => set('tiers', draft.tiers.filter((x) => x.key !== tier.key), 'tiers')}
              />
            ))}
            <FieldError text={errors.tiers} />
            {draft.tiers.length < MAX_TIERS && (
              <TextButton label="+ Add ticket type (e.g. Early bird)" onPress={() => set('tiers', [...draft.tiers, newTier()], 'tiers')} />
            )}
            <Text style={[formStyles.hint, { color: t.muted }]}>Attendees pay a 4% booking fee on top. You receive the full ticket price.</Text>
          </View>
        )}
        <Field label="Total spots" optional hint="Leave empty for no limit." error={errors.capacity}>
          <Input
            value={draft.capacity}
            onChangeText={(v) => set('capacity', digitsOnly(v), 'capacity')}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="No limit"
            invalid={Boolean(errors.capacity)}
            accessibilityLabel="Total spots, optional"
            style={styles.narrow}
          />
        </Field>
        <SwitchRow
          label="Women only"
          sub="Only women can book. They confirm it when booking, and you may check at the entry."
          value={draft.womenOnly}
          onChange={(v) => set('womenOnly', v)}
        />
      </Section>

      <Section title="Description">
        <Field label="What happens" optional error={errors.description}>
          <Input
            value={draft.description}
            onChangeText={(v) => set('description', v, 'description')}
            placeholder="What happens, who it’s for, what to bring."
            multiline
            maxLength={5000}
            accessibilityLabel="Description, optional"
          />
        </Field>
      </Section>

      {open === 'date' && (
        <DateSheet
          visible
          title="Which day?"
          value={draft.date}
          min={today}
          max={addDays(today, 365)}
          onPick={(d) => set('date', d, 'startsAt')}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'start' && (
        <TimeSheet visible title="Starts at" body="India time (IST)" value={draft.startTime} onPick={(v) => set('startTime', v, 'startsAt', 'endsAt')} onClose={() => setOpen(null)} />
      )}
      {open === 'end' && (
        <TimeSheet
          visible
          title="Ends at"
          body="Optional. A time before the start means it ends after midnight."
          value={draft.endTime}
          onPick={(v) => set('endTime', v, 'endsAt')}
          onClear={() => set('endTime', null, 'endsAt')}
          clearLabel="No end time"
          onClose={() => setOpen(null)}
        />
      )}
    </ComposerFrame>
  );
}

function TierRow({
  tier,
  index,
  removable,
  errors,
  onChange,
  onRemove,
}: {
  tier: TierDraft;
  index: number;
  removable: boolean;
  errors: FieldErrors;
  onChange: (patch: Partial<TierDraft>, field: 'name' | 'price' | 'quantity') => void;
  onRemove: () => void;
}) {
  const t = useNiklTheme();
  const n = index + 1;
  const err = (f: string) => errors[`tier:${tier.key}:${f}`];
  return (
    <View style={[formStyles.card, { borderColor: t.line }]}>
      <View style={formStyles.row}>
        <Text style={[styles.label, formStyles.grow, { color: t.ink }]}>Ticket type {n}</Text>
        {removable && <TextButton label="Remove" danger a11y={`Remove ticket type ${n}`} onPress={onRemove} />}
      </View>
      <Input
        value={tier.name}
        onChangeText={(v) => onChange({ name: v }, 'name')}
        placeholder="Regular"
        maxLength={40}
        invalid={Boolean(err('name'))}
        accessibilityLabel={`Ticket type ${n} name`}
      />
      <FieldError text={err('name')} />
      <View style={styles.pair}>
        <View style={styles.grow}>
          <PrefixInput
            prefix="₹"
            value={tier.price}
            onChangeText={(v) => onChange({ price: rupeesOnly(v) }, 'price')}
            placeholder="199"
            keyboardType="decimal-pad"
            maxLength={9}
            invalid={Boolean(err('price'))}
            accessibilityLabel={`Ticket type ${n} price in rupees`}
          />
        </View>
        <View style={styles.grow}>
          <Input
            value={tier.quantity}
            onChangeText={(v) => onChange({ quantity: digitsOnly(v) }, 'quantity')}
            placeholder="Qty (optional)"
            keyboardType="number-pad"
            maxLength={6}
            invalid={Boolean(err('quantity'))}
            accessibilityLabel={`Ticket type ${n} quantity, optional`}
          />
        </View>
      </View>
      <FieldError text={err('price') ?? err('quantity')} />
    </View>
  );
}

/** [-] 4 weeks [+] */
function Stepper({ value, min, max, onChange, unit }: { value: number; min: number; max: number; onChange: (n: number) => void; unit: string }) {
  const t = useNiklTheme();
  const button = (icon: IconName, label: string, next: number, disabled: boolean) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.step, { backgroundColor: t.surface2, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={20} color={t.ink} />
    </Pressable>
  );
  return (
    <View
      style={styles.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="How many weeks"
      accessibilityValue={{ text: `${value} ${unit}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && value < max) onChange(value + 1);
        if (e.nativeEvent.actionName === 'decrement' && value > min) onChange(value - 1);
      }}>
      {button('remove', 'Fewer weeks', value - 1, value <= min)}
      <Text style={[styles.stepValue, { color: t.ink }]}>
        {value} {unit}
      </Text>
      {button(ICONS.add, 'More weeks', value + 1, value >= max)}
    </View>
  );
}

const styles = StyleSheet.create({
  forClub: { fontSize: fontSize.md, marginBottom: -space.md },
  pair: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  label: { fontSize: fontSize.md + 1, fontWeight: '600' },
  tiers: { gap: space.sm },
  narrow: { maxWidth: 180 },
  note: { fontSize: fontSize.md, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: { minWidth: touchTarget, minHeight: touchTarget, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 16, fontWeight: '700', minWidth: 72, textAlign: 'center' },
});
