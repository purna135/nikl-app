import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '@/components/sheet';
import { Button } from '@/components/ui';
import { dayLabel, TIME_GROUPS, timeLabel } from '@/lib/event-form';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/**
 * Calm date and time pickers that work in Expo Go (no extra native code): a month calendar and a
 * list of quarter hours. Dates and times are India time, as plain "YYYY-MM-DD" and "HH:MM".
 */

/** A tappable box that shows the chosen value (or a placeholder) and opens a picker. */
export function PickerButton({
  label,
  value,
  placeholder,
  onPress,
  invalid,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  onPress: () => void;
  invalid?: boolean;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'not set'}`}
      accessibilityHint="Opens a picker"
      style={({ pressed }) => [styles.pickerButton, { borderColor: invalid ? t.like : t.line, backgroundColor: pressed ? t.surface2 : t.surface }]}>
      <Text style={[styles.pickerLabel, { color: t.muted }]}>{label}</Text>
      <Text style={[styles.pickerValue, { color: value ? t.ink : t.muted }]}>{value ?? placeholder}</Text>
    </Pressable>
  );
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ymdOf = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const monthOf = (ymd: string) => ({ y: Number(ymd.slice(0, 4)), m: Number(ymd.slice(5, 7)) - 1 });

/** A month calendar in a sheet. Days before `min` (and after `max`) can't be picked. */
export function DateSheet({
  visible,
  title,
  value,
  min,
  max,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: string | null;
  min: string;
  max: string;
  onPick: (ymd: string) => void;
  onClose: () => void;
}) {
  const t = useNiklTheme();
  const [shown, setShown] = useState(() => monthOf(value ?? min));
  const first = monthOf(min);
  const last = monthOf(max);
  const canBack = shown.y > first.y || (shown.y === first.y && shown.m > first.m);
  const canForward = shown.y < last.y || (shown.y === last.y && shown.m < last.m);
  const move = (delta: number) =>
    setShown(({ y, m }) => {
      const n = y * 12 + m + delta;
      return { y: Math.floor(n / 12), m: n % 12 };
    });

  const startWeekday = new Date(Date.UTC(shown.y, shown.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(shown.y, shown.m + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array<null>(startWeekday).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <Sheet visible={visible} onClose={onClose} label={title}>
      <SheetTitle>{title}</SheetTitle>
      <View style={styles.monthRow}>
        <ArrowButton glyph="‹" label="Previous month" disabled={!canBack} onPress={() => move(-1)} />
        <Text style={[styles.month, { color: t.ink }]} accessibilityRole="header" accessibilityLiveRegion="polite">
          {MONTHS[shown.m]} {shown.y}
        </Text>
        <ArrowButton glyph="›" label="Next month" disabled={!canForward} onPress={() => move(1)} />
      </View>
      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={[styles.weekday, { color: t.muted }]}>
            {d}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={`e${i}`} style={styles.cell} />;
          const ymd = ymdOf(shown.y, shown.m, d);
          const off = ymd < min || ymd > max;
          const on = ymd === value;
          const weekday = WEEKDAY_NAMES[(startWeekday + d - 1) % 7];
          return (
            <View key={ymd} style={styles.cell}>
              <Pressable
                onPress={() => {
                  onPick(ymd);
                  onClose();
                }}
                disabled={off}
                accessibilityRole="button"
                accessibilityLabel={`${weekday}, ${d} ${MONTHS[shown.m]}`}
                accessibilityState={{ selected: on, disabled: off }}
                style={({ pressed }) => [
                  styles.day,
                  { backgroundColor: on ? t.accent : pressed ? t.surface2 : 'transparent', opacity: off ? 0.3 : 1 },
                ]}>
                <Text style={[styles.dayText, { color: on ? t.onAccent : t.ink }]}>{d}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <View style={styles.close}>
        <Button label="Cancel" kind="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}

function ArrowButton({ glyph, label, disabled, onPress }: { glyph: string; label: string; disabled: boolean; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.arrow, { backgroundColor: t.surface2, opacity: disabled ? 0.3 : pressed ? 0.7 : 1 }]}>
      <Text style={[styles.arrowGlyph, { color: t.ink }]}>{glyph}</Text>
    </Pressable>
  );
}

/** Quarter hours grouped into morning, afternoon, evening and night. `onClear` adds a "No end time" choice. */
export function TimeSheet({
  visible,
  title,
  body,
  value,
  onPick,
  onClear,
  clearLabel,
  onClose,
}: {
  visible: boolean;
  title: string;
  body?: string;
  value: string | null;
  onPick: (hhmm: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  onClose: () => void;
}) {
  const t = useNiklTheme();
  const pick = (v: string) => {
    onPick(v);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} label={title}>
      <SheetTitle body={body}>{title}</SheetTitle>
      {onClear && (
        <Pressable
          onPress={() => {
            onClear();
            onClose();
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: value === null }}
          style={({ pressed }) => [styles.clear, { borderColor: value === null ? t.accent : t.line, backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
          <Text style={[styles.dayText, { color: t.ink }]}>{clearLabel ?? 'None'}</Text>
        </Pressable>
      )}
      {TIME_GROUPS.map((g) => (
        <View key={g.label} style={styles.group}>
          <Text style={[styles.groupLabel, { color: t.muted }]} accessibilityRole="header">
            {g.label}
          </Text>
          <View style={styles.times}>
            {g.times.map((time) => {
              const on = time === value;
              const label = timeLabel(time);
              return (
                <Pressable
                  key={time}
                  onPress={() => pick(time)}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [styles.time, { backgroundColor: on ? t.accent : pressed ? t.line : t.surface2 }]}>
                  <Text style={[styles.timeText, { color: on ? t.onAccent : t.ink }]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <View style={styles.close}>
        <Button label="Cancel" kind="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** "Sat, 21 Nov" or null. */
export const shownDay = (ymd: string | null) => (ymd ? dayLabel(ymd) : null);
/** "7:30 PM" or null. */
export const shownTime = (hhmm: string | null) => (hhmm ? timeLabel(hhmm) : null);

const styles = StyleSheet.create({
  pickerButton: { flex: 1, minHeight: 56, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm, justifyContent: 'center' },
  pickerLabel: { fontSize: fontSize.sm },
  pickerValue: { fontSize: 16, fontWeight: '600', marginTop: 1 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.xs },
  month: { fontSize: fontSize.lg, fontWeight: '700' },
  arrow: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  arrowGlyph: { fontSize: 26, fontWeight: '500', marginTop: -3 },
  week: { flexDirection: 'row', marginTop: space.sm },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', fontSize: fontSize.sm, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  day: { minWidth: touchTarget, minHeight: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 16, fontWeight: '600' },
  close: { marginTop: space.md },
  clear: { minHeight: touchTarget, borderWidth: 1.5, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  group: { gap: space.sm, marginBottom: space.md },
  groupLabel: { fontSize: fontSize.sm, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: { minHeight: touchTarget, minWidth: 84, paddingHorizontal: space.sm, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  timeText: { fontSize: 15, fontWeight: '600' },
});
