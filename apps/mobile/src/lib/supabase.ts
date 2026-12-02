import 'expo-sqlite/localStorage/install';
import { AppState } from 'react-native';
import { createNiklClient, isConfigured, type NiklClient } from '@nikl/supabase';
import { onDevMachine } from './dev-host';

// Expo inlines EXPO_PUBLIC_* values at build time. They must be read with dot notation.
// A local Supabase address follows the dev server's address, so a new Wi-Fi needs no .env change.
const env = {
  url: onDevMachine(process.env.EXPO_PUBLIC_SUPABASE_URL),
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

export const supabaseConfigured = isConfigured(env);

/**
 * The app's Supabase client, or null until apps/mobile/.env is filled in.
 * The session is stored with expo-sqlite's localStorage (Expo's recommended setup).
 */
export const supabase: NiklClient | null = isConfigured(env)
  ? createNiklClient(env, {
      auth: {
        storage: localStorage,
        // A fixed name for the saved login: the default depends on the server address, which changes
        // with the Wi-Fi while developing (and would log you out on a new network).
        storageKey: 'nikl-auth',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Only refresh the session while the app is in the foreground.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
