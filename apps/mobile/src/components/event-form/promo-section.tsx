import { useState } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { addDays, checkPromo, digitsOnly, promoSummary, rupeesOnly, todayIST, type FieldErrors } from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { createPromo, OrganizerError, setPromoActive, type Promo } from '@/lib/organizer';
import { fontSize, radius, space, useNiklTheme } from '@/theme';
import { ChoiceChips, Field, FieldError, Input, SectionTitle, SwitchRow, TextButton, formStyles } from './form-bits';
import { DateSheet, PickerButton, shownDay } from './when-pickers';
import { showDialog } from '@/lib/dialog';

const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';
const KINDS = [
  { value: 'percent' as const, label: '% off' },
  { value: 'amount' as const, label: '₹ off' },
];

/**
 * Promo codes for one event (and the club's codes for all events): a list with an on/off switch
 * each, and a form to add one. People type the code on the booking page; the database checks it.
 */
export function PromoSection({ clubId, eventId, promos, onChanged }: { clubId: string; eventId: string; promos: Promo[]; onChanged: () => void }) {
  const t = useNiklTheme();
  // Switches flipped here, shown straight away while they save.
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});

  async function flip(p: Promo, active: boolean) {
    setFlipped((f) => ({ ...f, [p.id]: active }));
    try {
      await setPromoActive(p.id, active);
      showFlash(active ? `${p.code} is on.` : `${p.code} is off. People can’t use it now.`);
      onChanged();
      // Saved: from now on the loaded list is the truth (another organizer may change it later).
      setFlipped((f) => {
        const next = { ...f };
        delete next[p.id];
        return next;
      });
    } catch (e) {
      setFlipped((f) => {
        const next = { ...f };
        delete next[p.id];
        return next;
      });
      showDialog('Couldn’t change that code', e instanceof OrganizerError ? e.message : OFFLINE);
    }
  }

  return (
    <View style={styles.section}>
      <SectionTitle note="People type a code on the booking page to get money off.">Promo codes</SectionTitle>
      {promos.length > 0 && (
        <View style={styles.list}>
          {promos.map((p) => {
            const on = flipped[p.id] ?? p.active;
            return (
              <View key={p.id} style={[formStyles.card, formStyles.row, { borderColor: t.line }]}>
                <View style={formStyles.grow}>
                  <Text style={[styles.code, { color: on ? t.ink : t.muted }]} selectable>
                    {p.code}
                  </Text>
                  <Text style={[formStyles.hint, { color: t.muted }]}>
                    {promoSummary(p)}
                    {on ? '' : ' · off'}
                  </Text>
                </View>
                <Switch
                  value={on}
                  onValueChange={(v) => void flip(p, v)}
                  trackColor={{ true: t.accent }}
                  accessibilityLabel={`${p.code} on`}
                  accessibilityHint={on ? 'Switches the code off' : 'Switches the code on'}
                />
              </View>
            );
          })}
        </View>
      )}
      <PromoForm clubId={clubId} eventId={eventId} onAdded={onChanged} />
    </View>
  );
}

function PromoForm({ clubId, eventId, onAdded }: { clubId: string; eventId: string; onAdded: () => void }) {
  const t = useNiklTheme();
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [validUntil, setValidUntil] = useState<string | null>(null);
  const [allEvents, setAllEvents] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [today] = useState(todayIST);

  async function add() {
    if (busy) return;
    const found = checkPromo({ code, kind, value, maxUses });
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const clean = code.trim().toUpperCase();
    try {
      await createPromo({
        clubId,
        eventId: allEvents ? null : eventId,
        code: clean,
        kind,
        value: Number.parseFloat(value),
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        validUntil,
      });
    } catch (e) {
      setBusy(false);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    setBusy(false);
    setCode('');
    setValue('');
    setMaxUses('');
    setValidUntil(null);
    setAllEvents(false);
    showFlash(`${clean} is live.`);
    onAdded();
  }

  return (
    <View style={[formStyles.card, styles.form, { borderColor: t.line }]}>
      <Text style={[styles.formTitle, { color: t.ink }]} accessibilityRole="header">
        Add a code
      </Text>
      <Field label="Code" error={errors.code}>
        <Input
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase().replace(/\s/g, ''))}
          placeholder="EARLY10"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
          invalid={Boolean(errors.code)}
          accessibilityLabel="Code"
        />
      </Field>
      <Field label="Discount" error={errors.value}>
        <ChoiceChips label="Discount type" options={KINDS} value={kind} onChange={(v) => v && setKind(v)} />
        <Input
          value={value}
          onChangeText={(v) => setValue(kind === 'percent' ? digitsOnly(v) : rupeesOnly(v))}
          placeholder={kind === 'percent' ? '10 (% off)' : '100 (₹ off)'}
          keyboardType={kind === 'percent' ? 'number-pad' : 'decimal-pad'}
          maxLength={8}
          invalid={Boolean(errors.value)}
          accessibilityLabel={kind === 'percent' ? 'Percent off' : 'Rupees off'}
        />
      </Field>
      <Field label="Use limit" optional hint="Leave empty for no limit." error={errors.maxUses}>
        <Input
          value={maxUses}
          onChangeText={(v) => setMaxUses(digitsOnly(v))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="No limit"
          invalid={Boolean(errors.maxUses)}
          accessibilityLabel="Use limit, optional"
        />
      </Field>
      <Field label="Works until" optional hint="Last day it works (India time).">
        <View style={formStyles.row}>
          <PickerButton label="Last day" value={shownDay(validUntil)} placeholder="No end date" onPress={() => setPicking(true)} />
          {validUntil && <TextButton label="Clear" a11y="Clear the last day" onPress={() => setValidUntil(null)} />}
        </View>
      </Field>
      <SwitchRow label="Works for all of the club’s events" value={allEvents} onChange={setAllEvents} />
      <FieldError text={problem} />
      <Button label="Add code" kind="secondary" onPress={add} busy={busy} />
      {picking && (
        <DateSheet
          visible
          title="Last day it works"
          value={validUntil}
          min={today}
          max={addDays(today, 730)}
          onPick={setValidUntil}
          onClose={() => setPicking(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  list: { gap: space.sm },
  code: { fontSize: fontSize.lg, fontWeight: '700', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), letterSpacing: 0.5 },
  form: { gap: space.md, borderRadius: radius.lg },
  formTitle: { fontSize: fontSize.md + 1, fontWeight: '700' },
});
