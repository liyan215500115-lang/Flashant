import { captionSpecText, isInfoShot, isStyleBoilerplateCaption } from "@/lib/generate/info-shots";
import { isSceneShot, matchSelectedStyle } from "@/lib/generate/scene-style";

export interface PackShotRequest {
  key: string;
  prompt: string;
  specText?: string;
}

/**
 * Spec text is sent beside the prompt, never inside it.
 * Info shots use the server template for the picture and overlay only copy
 * the user typed as spec text. Style boilerplate is not a caption.
 */
export function packShotRequest(input: {
  key: string;
  label: string;
  basePrompt: string;
  note: string;
  info: boolean;
}): PackShotRequest {
  const note = input.note.trim();
  if (input.info) {
    const spec = captionSpecText(note);
    return spec
      ? { key: input.key, prompt: "", specText: spec }
      : { key: input.key, prompt: "" };
  }
  const visualNote = isStyleBoilerplateCaption(note) ? "" : note;
  // Scene shots may carry the left prompt so the server can match a style.
  // Non-scene shots must not inherit that scene essay. The server injects a short
  // setting only for in_use, lifestyle, and scene_atmosphere.
  if (!isSceneShot(input.key)) {
    return {
      key: input.key,
      prompt: [input.label, visualNote].filter(Boolean).join(" — "),
    };
  }
  return {
    key: input.key,
    prompt: [input.label, input.basePrompt, visualNote].filter(Boolean).join(" — "),
  };
}

/**
 * Non-info shots can inherit the left-side prompt as a visual note.
 * Info shots stay blank until the user types the words that should be drawn.
 * Scene shots do not inherit `Product in {style} style`; that sentence is the
 * empty-prompt fallback, and the selected style still reaches them through sceneStyle.
 */
export function noteFilledOnSelect(input: {
  info: boolean;
  scene?: boolean;
  existingNote?: string;
  basePrompt: string;
}): string | null {
  if (input.existingNote?.trim()) return null;
  if (input.info) return null;
  // Detail, angles, spec, flat lay, and brand notes stay empty until the user types one.
  if (!input.scene) return null;
  if (isStyleBoilerplateCaption(input.basePrompt)) return null;
  if (matchSelectedStyle(input.basePrompt)) return null;
  return input.basePrompt;
}

/**
 * Drop saved notes that are only the style fallback sentence.
 * Info shots must not overlay it, and scene-shot visual descriptions must not show it.
 * Any other text, including spec copy the user typed, is kept.
 */
export function persistedShotNotes(notes: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(notes)) {
    if (typeof value !== "string") continue;
    if ((isInfoShot(key) || isSceneShot(key)) && isStyleBoilerplateCaption(value)) continue;
    next[key] = value;
  }
  return next;
}
