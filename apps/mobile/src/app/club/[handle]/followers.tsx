import { useLocalSearchParams } from 'expo-router';
import { FollowListScreen } from '@/components/follow-list';

/** People who follow this club. */
export default function ClubFollowersScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  return <FollowListScreen type="club" handle={handle ?? ''} kind="followers" />;
}
