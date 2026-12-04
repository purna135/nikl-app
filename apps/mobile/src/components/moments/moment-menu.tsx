import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ReportBody } from '@/components/comments/report';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { Sheet, SheetTitle } from '@/components/sheet';
import { Button } from '@/components/ui';
import { showFlash } from '@/lib/flash';
import { deleteMoment, type MomentItem } from '@/lib/moments';
import { setBlock } from '@/lib/safety';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

type Step = 'menu' | 'report' | 'block' | 'delete';

/**
 * The ⋯ menu for a video Moment: Delete for your own (or your club's), otherwise Report, and Block
 * for people. Photo posts use the post menu in safety.tsx.
 */
export function MomentMenu({ item, onClose }: { item: MomentItem | null; onClose: () => void }) {
  // Keep the last Moment while the sheet fades out; every opening starts at the menu.
  const [last, setLast] = useState<MomentItem | null>(item);
  const [opens, setOpens] = useState(0);
  if (item !== null && item !== last) {
    setLast(item);
    setOpens((n) => n + 1);
  }
  const shown = item ?? last;
  return (
    <Sheet visible={item !== null} onClose={onClose} label="More options">
      {shown && <MenuBody key={opens} item={shown} onClose={onClose} />}
    </Sheet>
  );
}

function MenuBody({ item, onClose }: { item: MomentItem; onClose: () => void }) {
  const t = useNiklTheme();
  const [step, setStep] = useState<Step>('menu');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const person = item.author_type === 'user' && !item.mine && item.author_handle ? { id: item.author_id, handle: item.author_handle } : null;

  async function run(action: () => Promise<string | null>, done: string) {
    setBusy(true);
    setProblem(null);
    const failed = await action();
    setBusy(false);
    if (failed) return setProblem(failed);
    showFlash(done);
    onClose();
  }

  const error = problem ? (
    <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
      {problem}
    </Text>
  ) : null;

  if (step === 'report') {
    return (
      <ReportBody
        type="moment"
        id={item.item_id}
        onClose={onClose}
        after={person ? <Button label={`Block @${person.handle}`} kind="secondary" onPress={() => setStep('block')} /> : undefined}
      />
    );
  }

  if (step === 'block' && person) {
    return (
      <>
        <SheetTitle body="They won’t see your posts, Moments, stories or profile, and you won’t see theirs. You’ll both stop following each other. Nikl won’t tell them.">
          {`Block @${person.handle}?`}
        </SheetTitle>
        {error}
        <View style={styles.actions}>
          <Button label="Block" kind="danger" busy={busy} onPress={() => run(() => setBlock(person.id, true), `Blocked @${person.handle}.`)} />
          <Button label="Cancel" kind="secondary" onPress={onClose} />
        </View>
      </>
    );
  }

  if (step === 'delete') {
    return (
      <>
        <SheetTitle body="It disappears from Moments for everyone, with its likes and comments. This can’t be undone.">Delete this Moment?</SheetTitle>
        {error}
        <View style={styles.actions}>
          <Button label="Delete" kind="danger" busy={busy} onPress={() => run(() => deleteMoment(item.item_id), 'Moment deleted.')} />
          <Button label="Cancel" kind="secondary" onPress={onClose} />
        </View>
      </>
    );
  }

  return (
    <>
      {item.mine ? (
        <MenuRow icon={ICONS.trash} label="Delete Moment" danger onPress={() => setStep('delete')} />
      ) : (
        <MenuRow icon={ICONS.flag} label="Report Moment" sub="Tell Nikl what’s wrong" onPress={() => setStep('report')} />
      )}
      {person && <MenuRow icon={ICONS.block} label={`Block @${person.handle}`} sub="They won’t see you, and you won’t see them" danger onPress={() => setStep('block')} />}
      {busy && <ActivityIndicator color={t.muted} />}
      {error}
      <MenuRow label="Cancel" onPress={onClose} />
    </>
  );
}

function MenuRow({ icon, label, sub, danger, onPress }: { icon?: IconName; label: string; sub?: string; danger?: boolean; onPress: () => void }) {
  const t = useNiklTheme();
  const color = danger ? t.like : t.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
      {icon ? (
        <View style={[styles.rowIcon, { borderColor: t.line }]}>
          <Icon name={icon} size={21} color={color} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color }, !icon && styles.center]}>{label}</Text>
        {sub ? <Text style={[styles.rowSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget + 8, paddingHorizontal: space.sm, borderRadius: radius.md },
  rowIcon: { width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, paddingVertical: space.sm },
  rowLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  rowSub: { fontSize: fontSize.sm, marginTop: 1 },
  center: { textAlign: 'center' },
  actions: { gap: space.sm, marginTop: space.md },
  error: { fontSize: fontSize.md, marginTop: space.sm },
});
