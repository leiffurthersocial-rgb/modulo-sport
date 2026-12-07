/**
 * Sports register test commands and live info lines here while their game is
 * mounted; the debug panel renders whatever is registered.
 */
export interface DebugCommand {
  group: string;
  label: string;
  run: () => void;
  /** Optional: highlighted when true (for selections). */
  active?: () => boolean;
}

type InfoProvider = () => Array<[string, string]>;

class DebugRegistryImpl {
  commands: DebugCommand[] = [];
  info: InfoProvider | null = null;
  private listeners = new Set<() => void>();

  register(commands: DebugCommand[], info: InfoProvider | null) {
    this.commands = commands;
    this.info = info;
    this.listeners.forEach((l) => l());
    return () => {
      if (this.commands === commands) {
        this.commands = [];
        this.info = null;
        this.listeners.forEach((l) => l());
      }
    };
  }

  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
}

export const DebugRegistry = new DebugRegistryImpl();
