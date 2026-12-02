import Constants from 'expo-constants';

/**
 * Addresses that only work on the developer's own network: this computer, the Android emulator's
 * alias for it, and private Wi-Fi ranges.
 */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

/**
 * The computer running the dev server, as this phone reached it (e.g. "192.168.29.228"). Null in
 * release builds and with `--tunnel` (the phone then can't reach the computer's other servers anyway).
 */
function devMachine(): string | null {
  if (!__DEV__) return null;
  const hostUri = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? null;
  const host = hostUri?.split(':')[0] ?? null;
  return host && LOCAL_HOST.test(host) ? host : null;
}

const DEV_MACHINE = devMachine();

/**
 * While developing, an address of a server on the developer's computer (local Supabase, the website,
 * a poster saved as http://127.0.0.1:54321/…) is pointed at the address the phone used to reach the
 * dev server. So switching Wi-Fi needs no change to apps/mobile/.env: restart the dev server and scan
 * its new QR code. Hosted addresses (https://….supabase.co) and release builds are left alone.
 */
export function onDevMachine<T extends string | null | undefined>(url: T): T {
  if (!url || !DEV_MACHINE) return url;
  const parts = /^(https?:\/\/)([^/:?#]+)(.*)$/i.exec(url);
  if (!parts || !LOCAL_HOST.test(parts[2]) || parts[2] === DEV_MACHINE) return url;
  return `${parts[1]}${DEV_MACHINE}${parts[3]}` as T;
}
