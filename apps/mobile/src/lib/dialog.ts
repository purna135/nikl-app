import { useEffect, useId, useSyncExternalStore } from 'react';

/**
 * Nikl's own dialogs (founder, 4 Dec 2026; D15), in place of the phone's plain white alerts:
 * `showDialog` takes the same arguments as React Native's `Alert.alert`, so every screen calls it
 * the same way. `DialogHost` (components/dialog.tsx) draws it: a card in the middle for one or two
 * buttons, a sheet from the bottom for a list of choices.
 *
 * The root layout has a host; so does every pop-up window (Sheet, the comments sheet), because a
 * pop-up window sits above the rest of the app. The most recently opened host draws the dialog.
 */

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type Dialog = { id: number; title: string; message?: string; buttons: DialogButton[] };

let current: Dialog | null = null;
let nextId = 1;
const hosts: string[] = [];
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Shows a dialog. Without buttons it gets a single "OK", like Alert.alert. */
export function showDialog(title: string, message?: string, buttons?: DialogButton[]): void {
  current = { id: nextId++, title, message, buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }] };
  emit();
}

/** Closes the dialog and runs the chosen button's action (after closing, so it can open another). */
export function chooseDialog(button: DialogButton | null): void {
  const shown = current;
  current = null;
  emit();
  if (!shown) return;
  const chosen = button ?? shown.buttons.find((b) => b.style === 'cancel') ?? null;
  chosen?.onPress?.();
}

/**
 * For a pop-up window's Back button: closes an open dialog (as Cancel) and returns true, or returns
 * false when there's none, so the window can close itself.
 */
export function closeOpenDialog(): boolean {
  if (!current) return false;
  chooseDialog(null);
  return true;
}

/** The dialog to draw, if this host is the topmost one. */
export function useDialogFor(): Dialog | null {
  const hostId = useId();
  useEffect(() => {
    hosts.push(hostId);
    emit();
    return () => {
      const at = hosts.lastIndexOf(hostId);
      if (at >= 0) hosts.splice(at, 1);
      emit();
    };
  }, [hostId]);
  useSyncExternalStore(subscribe, () => version);
  return hosts[hosts.length - 1] === hostId ? current : null;
}
