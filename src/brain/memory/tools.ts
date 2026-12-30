import type { WorldState } from "../../core/worldState";
import type { JournalEntry } from "../tasks/store";
import { recallText } from "./digest";
import { MemoryInputError, type MemoryStore } from "./store";
import type { Pack } from "../packs/library";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Runs save_place, save_note, save_helper or recall. Returns the text for the model; input
 * that does not fit comes back as an error text, never as an exception.
 */
export function runMemoryTool(name: string, args: unknown, memory: MemoryStore, world: () => WorldState, journal: readonly JournalEntry[] = [], onPack?: (pack: Pack, again: boolean) => void, alreadyHere?: (id: string) => boolean, closed?: (pack: Pack) => boolean): string {
  const a = isRecord(args) ? args : {};
  try {
    switch (name) {
      case "save_place": {
        const state = world();
        const position = a.position === null || a.position === undefined ? state.position : a.position;
        const { place, replaced } = memory.savePlace({ name: a.name, kind: a.kind, position, dimension: state.dimension, note: a.note });
        const p = place.position;
        return `${replaced ? "Replaced" : "Saved"} place "${place.name}" [${place.kind}] at (${p.x}, ${p.y}, ${p.z}) in ${place.dimension}.`;
      }
      case "save_note": {
        const note = memory.saveNote(a.topic, a.text);
        return `Saved note on "${note.topic}".`;
      }
      case "save_helper": {
        const { helper, replaced } = memory.saveHelper(a.name, a.description, a.code);
        return `${replaced ? "Replaced" : "Saved"} helper ${helper.name}; programs call it as helpers.${helper.name}(...).`;
      }
      case "recall": {
        const state = world();
        return recallText(memory, String(a.query ?? ""), { position: state.position, dimension: state.dimension }, memory.clockNow(), journal, onPack, alreadyHere, closed);
      }
      default:
        return `error: ${name} is not a memory tool`;
    }
  } catch (error) {
    if (error instanceof MemoryInputError) return `error: ${error.message}. Nothing was saved.`;
    throw error;
  }
}
