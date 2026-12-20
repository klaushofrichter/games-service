// Test game for setting groups (D-435): nothing to play, it only keeps the settings it was started with.
import { defineGame } from "@game-table/sdk";

export default defineGame<{ settings: Record<string, unknown> }>({
  setup: (_ctx, settings) => ({ settings: { ...settings } }),
  onIntent: () => ({ reject: "nothing to do" }),
  view: (s) => s,
  boardView: (s) => s,
  isOver: () => null,
  ai: () => null,
});
