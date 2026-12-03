import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ComposerFrame } from '@/components/composer';
import { Button, EmptyState } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { space, useNiklTheme } from '@/theme';

/**
 * Composers wait until it's clear who you're posting as (DECISIONS.md P47). While you're using
 * Nikl as a club and your clubs are still loading, it shows a spinner; if they couldn't load, it
 * offers to try again or post as yourself, so a club post never goes out under your own name.
 */
export function ActingGate({ title, children }: { title: string; children: ReactNode }) {
  const t = useNiklTheme();
  const acting = useActingAs();
  if (acting.acting.kind !== 'club' || acting.club) return children;
  if (acting.clubsLoading) {
    return (
      <ComposerFrame title={title} dirty={false} busy={false} footer={null}>
        <ActivityIndicator color={t.muted} style={{ marginTop: space.xxl }} accessibilityLabel="Loading your club" />
      </ComposerFrame>
    );
  }
  return (
    <ComposerFrame title={title} dirty={false} busy={false} footer={null}>
      <EmptyState
        emoji="📶"
        title="Couldn’t load your club"
        body="Check your internet connection. Nothing is posted until we know who you’re posting as."
        action={{ label: 'Try again', onPress: () => void acting.refreshClubs() }}
      />
      <View style={{ marginTop: space.md }}>
        <Button label="Post as yourself instead" kind="secondary" onPress={() => acting.switchTo({ kind: 'me' })} />
      </View>
    </ComposerFrame>
  );
}
