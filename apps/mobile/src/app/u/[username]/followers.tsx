import { useLocalSearchParams } from 'expo-router';
import { FollowListScreen } from '@/components/follow-list';

/** People who follow this person. */
export default function PersonFollowersScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <FollowListScreen type="user" handle={username ?? ''} kind="followers" />;
}
