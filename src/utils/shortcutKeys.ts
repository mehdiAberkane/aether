const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "ShiftLeft",
  "ShiftRight",
  "MetaLeft",
  "MetaRight",
]);

const SPECIAL_CODE_MAP: Record<string, string> = {
  Space: "Space",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Minus: "Minus",
  Equal: "Equal",
  BracketLeft: "BracketLeft",
  BracketRight: "BracketRight",
  Backslash: "Backslash",
  Semicolon: "Semicolon",
  Quote: "Quote",
  Comma: "Comma",
  Period: "Period",
  Slash: "Slash",
  Backquote: "Backquote",
  NumpadAdd: "NumAdd",
  NumpadSubtract: "NumSubtract",
  NumpadMultiply: "NumMultiply",
  NumpadDivide: "NumDivide",
  NumpadDecimal: "NumDecimal",
  NumpadEnter: "Enter",
};

function mapKeyCodeToTauriKey(code: string): string | null {
  if (/^Key([A-Z])$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit([0-9])$/.test(code)) {
    return code.slice(5);
  }
  if (/^Numpad([0-9])$/.test(code)) {
    return `Num${code.slice(6)}`;
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    return code;
  }
  return SPECIAL_CODE_MAP[code] ?? null;
}

export interface CapturedShortcutResult {
  accelerator: string | null;
  error: string | null;
  cancelled?: boolean;
}

/**
 * Convertit un événement clavier en combinaison compatible `tauri-plugin-global-shortcut`
 * (ex. `Ctrl+Alt+L`, `Ctrl+Shift+1`, `F9`).
 */
export function captureAcceleratorFromEvent(
  event: KeyboardEvent,
): CapturedShortcutResult {
  if (
    event.code === "Escape" &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.metaKey
  ) {
    return { accelerator: null, error: null, cancelled: true };
  }

  if (MODIFIER_CODES.has(event.code)) {
    return {
      accelerator: null,
      error: "Maintenez le modificateur puis appuyez sur une touche principale.",
    };
  }

  const key = mapKeyCodeToTauriKey(event.code);
  if (!key) {
    return {
      accelerator: null,
      error: `Touche non prise en charge (${event.code}). Essayez une lettre, un chiffre ou une touche F1–F12.`,
    };
  }

  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push("Ctrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (event.metaKey) modifiers.push("Super");

  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key);
  if (modifiers.length === 0 && !isFunctionKey) {
    return {
      accelerator: null,
      error:
        "Utilisez au moins un modificateur (Ctrl, Alt, Shift ou Win) avec cette touche.",
    };
  }

  return {
    accelerator: [...modifiers, key].join("+"),
    error: null,
  };
}

/**
 * Normalise une combinaison pour comparer les doublons indépendamment de la casse
 * et de l'ordre des modificateurs (ex. `Alt+Ctrl+l` === `Ctrl+Alt+L`).
 */
export function normalizeAcceleratorForCompare(accelerator: string): string {
  const parts = accelerator
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  const key = parts[parts.length - 1];
  const mods = parts
    .slice(0, -1)
    .map((m) => (m === "control" ? "ctrl" : m === "cmdorctrl" ? "ctrl" : m))
    .sort();
  return [...mods, key].join("+");
}

export function generateShortcutId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `sc-${Date.now().toString(36)}-${randomPart}`;
}

export function splitAcceleratorKeys(accelerator: string): string[] {
  return accelerator
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
}
