// Vibration on big moments. Inside the Android app the native Haptics plugin is on
// window.Capacitor.Plugins; in a browser we fall back to navigator.vibrate where supported.
type Strength = 'light' | 'medium' | 'heavy';

const native = () => (window as any).Capacitor?.isNativePlatform?.() ? (window as any).Capacitor?.Plugins?.Haptics : null;
let enabled = true;
export function setHaptics(on: boolean) { enabled = on; }

export function buzz(s: Strength) {
  if (!enabled) return;
  const h = native();
  try {
    if (h) { h.impact({ style: s === 'heavy' ? 'HEAVY' : s === 'medium' ? 'MEDIUM' : 'LIGHT' }); return; }
    navigator.vibrate?.(s === 'heavy' ? 40 : s === 'medium' ? 22 : 10);
  } catch { /* not supported */ }
}

/** A longer rumble for ELITE hits and cut-ins. */
export function rumble(ms = 120) {
  if (!enabled) return;
  const h = native();
  try {
    if (h) { h.vibrate({ duration: ms }); return; }
    navigator.vibrate?.(ms);
  } catch { /* not supported */ }
}
