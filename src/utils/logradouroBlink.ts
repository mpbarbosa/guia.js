/**
 * When the Logradouro highlight card blinks.
 *
 * Ported back from the Android app (ondeestou `ui/home/LogradouroBlink.kt`),
 * which itself ported guia.js `HTMLHighlightCardsDisplayer._blinkLogradouroCard`
 * — code the Vue home never instantiated, so the web app stopped blinking.
 *
 * - The card blinks when the street it shows differs from the one it showed
 *   before, placeholder "—" included (leaving a named street for an unnamed
 *   road blinks too).
 * - Nothing blinks on the first address: the baseline is the first value
 *   shown once an address exists. The "—" shown while waiting is no baseline.
 * - It follows what the card shows, not the confirmed change speech announces.
 *
 * @module utils/logradouroBlink
 */

/** Whole blink, as the `card-blink` animation (0.6 s). */
export const LOGRADOURO_BLINK_MS = 600;

/**
 * @param previous street shown for the last address, or null before the first one
 * @param current  street shown now ("—" when there is none)
 */
export function shouldBlinkLogradouro(previous: string | null, current: string): boolean {
  return previous !== null && previous !== current;
}
