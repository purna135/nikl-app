import { Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { onDevMachine } from './dev-host';

/** Nikl's website (pay page, privacy notice, terms). Empty on copies of the app without its address. */
export const WEB_URL = onDevMachine(process.env.EXPO_PUBLIC_WEB_URL)?.replace(/\/+$/, '') || undefined;

/** Pages of the website the app links to. */
export type WebPage = '/privacy' | '/terms' | '/refund-policy' | '/account/delete' | '/organizer' | '/organizer?welcome=host';

/** Opens a page of Nikl's website in an in-app browser. */
export async function openWebPage(page: WebPage): Promise<void> {
  if (!WEB_URL) {
    Alert.alert('Not available yet', 'This copy of the app isn’t linked to Nikl’s website yet.');
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(`${WEB_URL}${page}`);
  } catch {
    Alert.alert('Couldn’t open the page', 'Check your internet connection and try again.');
  }
}
