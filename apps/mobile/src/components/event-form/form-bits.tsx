import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Icon, ICONS, type IconName } from '@/components/icon';
import type { Tone } from '@/lib/event-form';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Small building blocks shared by the organizer's event screens. */

/** A labelled form field with an optional hint and an error under it. */
export function Field({
  label,
  optional,
  hint,
  error,
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const t = useNiklTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: t.ink }]}>
        {label}
        {optional ? <Text style={[styles.optional, { color: t.muted }]}> (optional)</Text> : null}
      </Text>
      {children}
      {hint ? <Text style={[styles.hint, { color: t.muted }]}>{hint}</Text> : null}
      <FieldError text={error} />
    </View>
  );
}

export function FieldError({ text }: { text?: string | null }) {
  const t = useNiklTheme();
  if (!text) return null;
  return (
    <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {text}
    </Text>
  );
}

/** A plain text box in Nikl's style. Grows with large text (no fixed height). */
export function Input({ invalid, multiline, style, ...props }: TextInputProps & { invalid?: boolean }) {
  const t = useNiklTheme();
  return (
    <TextInput
      placeholderTextColor={t.muted}
      multiline={multiline}
      textAlignVertical={multiline ? 'top' : 'center'}
      {...props}
      style={[
        styles.input,
        multiline && styles.multiline,
        { borderColor: invalid ? t.like : t.line, color: t.ink, backgroundColor: t.surface },
        style,
      ]}
    />
  );
}

/** A text box with something fixed in front of it ("₹", "@"). */
export function PrefixInput({ prefix, invalid, ...props }: TextInputProps & { prefix: string; invalid?: boolean }) {
  const t = useNiklTheme();
  return (
    <View style={[styles.prefixRow, { borderColor: invalid ? t.like : t.line, backgroundColor: t.surface }]}>
      <Text style={[styles.prefix, { color: t.muted }]} importantForAccessibility="no" accessibilityElementsHidden>
        {prefix}
      </Text>
      <TextInput placeholderTextColor={t.muted} {...props} style={[styles.prefixInput, { color: t.ink }]} />
    </View>
  );
}

/** Pick one from a few (categories, areas). Tapping the chosen one again clears it when `clearable`. */
export function ChoiceChips<V extends string>({
  options,
  value,
  onChange,
  clearable,
  label,
}: {
  options: readonly { value: V; label: string; a11y?: string }[];
  value: V | null;
  onChange: (v: V | null) => void;
  clearable?: boolean;
  label: string;
}) {
  const t = useNiklTheme();
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(on && clearable ? null : o.value)}
            hitSlop={3}
            accessibilityRole="radio"
            accessibilityLabel={o.a11y ?? o.label}
            accessibilityState={{ checked: on }}
            style={({ pressed }) => [styles.chip, { backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[styles.chipText, { color: on ? t.app : t.ink }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row with a label, an optional line under it and a switch. The whole row is one switch for screen readers. */
export function SwitchRow({ label, sub, value, onChange, disabled }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      accessibilityState={{ checked: value, disabled }}
      style={[styles.switchRow, { borderColor: t.line, opacity: disabled ? 0.5 : 1 }]}>
      <View style={styles.grow}>
        <Text style={[styles.switchLabel, { color: t.ink }]}>{label}</Text>
        {sub ? <Text style={[styles.hint, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: t.accent }} />
      </View>
    </Pressable>
  );
}

/** A small coloured label ("Live", "Draft", "Cancelled"). */
export function Pill({ tone, children }: { tone: Tone; children: string }) {
  const t = useNiklTheme();
  const color = tone === 'good' ? t.good : tone === 'warn' ? t.warn : tone === 'bad' ? t.like : t.muted;
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={[styles.pillText, { color }]}>{children}</Text>
    </View>
  );
}

/** A text-only button ("Remove", "Cancel this date"). At least 44 points tall. */
export function TextButton({ label, onPress, danger, disabled, a11y }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean; a11y?: string }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.textButton, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}>
      <Text style={[styles.textButtonLabel, { color: danger ? t.like : t.accent }]}>{label}</Text>
    </Pressable>
  );
}

/** A section heading inside a long screen. */
export function SectionTitle({ children, note }: { children: string; note?: string }) {
  const t = useNiklTheme();
  return (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionTitle, { color: t.ink }]} accessibilityRole="header">
        {children}
      </Text>
      {note ? <Text style={[styles.hint, { color: t.muted }]}>{note}</Text> : null}
    </View>
  );
}


export const formStyles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1, minWidth: 0 },
  hint: { fontSize: fontSize.sm, lineHeight: 18 },
});

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { fontSize: fontSize.md + 1, fontWeight: '600' },
  optional: { fontSize: fontSize.sm, fontWeight: '400' },
  hint: { fontSize: fontSize.sm, lineHeight: 18 },
  error: { fontSize: fontSize.md },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 16 },
  multiline: { minHeight: 110, paddingTop: space.md, paddingBottom: space.md },
  prefixRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md },
  prefix: { paddingLeft: space.md, fontSize: 16, fontWeight: '600' },
  prefixInput: { flex: 1, minHeight: 50, paddingHorizontal: space.sm, paddingVertical: space.sm, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: touchTarget - 6, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touchTarget + 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  switchLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  grow: { flex: 1, gap: 2 },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: fontSize.sm, fontWeight: '700' },
  textButton: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.xs },
  textButtonLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  sectionHead: { gap: space.xs },
  sectionTitle: { fontSize: fontSize.lg + 1, fontWeight: '700', letterSpacing: -0.2 },
});

/** − 3 weeks + : a small number picker (weekly repeats). */
export function Stepper({ value, min, max, onChange, unit }: { value: number; min: number; max: number; onChange: (n: number) => void; unit: string }) {
  const t = useNiklTheme();
  const button = (icon: IconName, label: string, next: number, disabled: boolean) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [stepStyles.step, { backgroundColor: t.surface2, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={20} color={t.ink} />
    </Pressable>
  );
  return (
    <View
      style={stepStyles.stepper}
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
      <Text style={[stepStyles.stepValue, { color: t.ink }]}>
        {value} {unit}
      </Text>
      {button(ICONS.add, 'More weeks', value + 1, value >= max)}
    </View>
  );
}

const stepStyles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: { minWidth: touchTarget, minHeight: touchTarget, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 16, fontWeight: '700', minWidth: 72, textAlign: 'center' },
});
