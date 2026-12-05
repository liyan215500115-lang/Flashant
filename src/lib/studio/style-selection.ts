/**
 * Clearing a style drops the key only. Enhanced or edited prompt text stays.
 * Selecting a style replaces the prompt with that style's template (or the
 * text the caller already chose to write).
 */
export function styleSelectionPatch(
  currentPrompt: string,
  key: string,
  nextPrompt: string,
): { activeStyle: string | null; prompt: string } {
  if (!key) return { activeStyle: null, prompt: currentPrompt };
  return { activeStyle: key, prompt: nextPrompt };
}
