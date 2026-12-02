import { useLocalSearchParams } from 'expo-router';
import { FollowListScreen } from '@/components/follow-list';

/** The people and clubs this person follows. */
export default function PersonFollowingScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <FollowListScreen type="user" handle={username ?? ''} kind="following" />;
}
