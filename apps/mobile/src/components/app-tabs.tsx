import { NativeTabs } from 'expo-router/native-tabs';
import { useNiklTheme } from '@/theme';

/**
 * Tab bar: Home (events) · Explore · Moments (photos and short videos) · Tickets · You.
 * Icons only (founder, 4 Dec 2026): the labels are hidden on screen but still read out by screen
 * readers. Explore opens on the map by default (week 3). Android allows at most 5 tabs.
 */
export default function AppTabs() {
  const t = useNiklTheme();
  return (
    <NativeTabs backgroundColor={t.app} indicatorColor={t.surface2} labelVisibilityMode="unlabeled" iconColor={{ default: t.muted, selected: t.ink }}>
      <NativeTabs.Trigger name="index" accessibilityLabel="Home">
        <NativeTabs.Trigger.Label hidden>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="explore" accessibilityLabel="Explore">
        <NativeTabs.Trigger.Label hidden>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="moments" accessibilityLabel="Moments">
        <NativeTabs.Trigger.Label hidden>Moments</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'play.rectangle', selected: 'play.rectangle.fill' }} md="smart_display" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tickets" accessibilityLabel="Tickets">
        <NativeTabs.Trigger.Label hidden>Tickets</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'ticket', selected: 'ticket.fill' }} md="confirmation_number" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" accessibilityLabel="You">
        <NativeTabs.Trigger.Label hidden>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
