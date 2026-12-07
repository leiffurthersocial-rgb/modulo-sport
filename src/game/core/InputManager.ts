import { getSettings, type BindableAction } from "@/stores/settingsStore";

/**
 * InputManager — one place where keyboard, mouse and touch input are merged
 * into abstract game actions. Gameplay code never touches DOM events.
 *
 * - Held state: `isDown(action)`
 * - Edges: `wasPressed(action)` / `wasReleased(action)` (valid for one frame,
 *   cleared by `endFrame()` which the game loop calls after all systems ran)
 * - Analog: `getMove()` (x = strafe, y = forward) and `consumeLook()`
 */

export type GameAction =
  | "sprint"
  | "jump"
  | "primary"
  | "pass"
  | "dribble"
  | "interact"
  | "ability"
  | "pause";

type Listener = () => void;

const KEY_ACTIONS: Partial<Record<BindableAction, GameAction>> = {
  sprint: "sprint",
  jump: "jump",
  interact: "interact",
  shoot: "primary",
  ability: "ability",
  pass: "pass",
  dribble: "dribble",
  pause: "pause",
};

class InputManagerImpl {
  private keys = new Set<string>();
  private down = new Set<GameAction>();
  private virtualDown = new Set<GameAction>();
  private pressed = new Set<GameAction>();
  private released = new Set<GameAction>();
  private mouseDX = 0;
  private mouseDY = 0;
  private touchDX = 0;
  private touchDY = 0;
  private touchMove = { x: 0, y: 0 };
  private attached = false;
  private target: HTMLElement | null = null;
  private lockListeners = new Set<(locked: boolean) => void>();
  /** Set when the last input came from a touch screen. */
  touchMode = false;
  /** When false, gameplay input is ignored (menus); pause still works. */
  enabled = false;

  attach(target: HTMLElement) {
    if (typeof window === "undefined") return;
    this.target = target;
    if (this.attached) return;
    this.attached = true;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("touchstart", this.onAnyTouch, { passive: true });
    document.addEventListener("pointerlockchange", this.onLockChange);
    this.touchMode = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("touchstart", this.onAnyTouch);
    document.removeEventListener("pointerlockchange", this.onLockChange);
  }

  // ---------------------------------------------------------------- pointer lock
  get pointerLocked() {
    return typeof document !== "undefined" && !!document.pointerLockElement;
  }

  requestPointerLock() {
    if (this.touchMode || !this.target || this.pointerLocked) return;
    try {
      const r = this.target.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === "function") r.catch(() => {});
    } catch {
      /* Safari may throw if not triggered by a gesture */
    }
  }

  exitPointerLock() {
    if (this.pointerLocked) document.exitPointerLock();
  }

  onPointerLockChange(fn: (locked: boolean) => void): () => void {
    this.lockListeners.add(fn);
    return () => this.lockListeners.delete(fn);
  }

  // ---------------------------------------------------------------- queries
  isDown(a: GameAction) {
    return this.enabled && (this.down.has(a) || this.virtualDown.has(a));
  }

  wasPressed(a: GameAction) {
    return (this.enabled || a === "pause") && this.pressed.has(a);
  }

  wasReleased(a: GameAction) {
    return this.enabled && this.released.has(a);
  }

  getMove(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    const b = getSettings().bindings;
    let x = 0;
    let y = 0;
    if (this.keys.has(b.forward) || this.keys.has("ArrowUp")) y += 1;
    if (this.keys.has(b.back) || this.keys.has("ArrowDown")) y -= 1;
    if (this.keys.has(b.right) || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has(b.left) || this.keys.has("ArrowLeft")) x -= 1;
    x += this.touchMove.x;
    y += this.touchMove.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  /** Magnitude of the touch stick (0..1), used for analog sprint. */
  getTouchMoveMagnitude() {
    return Math.hypot(this.touchMove.x, this.touchMove.y);
  }

  /** Returns accumulated look deltas in radians and clears them. */
  consumeLook(): { yaw: number; pitch: number } {
    const s = getSettings();
    const mouseScale = 0.0022 * s.mouseSensitivity * s.cameraSensitivity;
    const touchScale = 0.0055 * s.touchSensitivity * s.cameraSensitivity;
    const inv = s.invertY ? -1 : 1;
    const yaw = -(this.mouseDX * mouseScale + this.touchDX * touchScale);
    const pitch = -(this.mouseDY * mouseScale + this.touchDY * touchScale) * inv;
    this.mouseDX = this.mouseDY = this.touchDX = this.touchDY = 0;
    if (!this.enabled) return { yaw: 0, pitch: 0 };
    return { yaw, pitch };
  }

  // ---------------------------------------------------------------- touch API (used by TouchControls)
  setTouchMove(x: number, y: number) {
    this.touchMode = true;
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  addTouchLook(dx: number, dy: number) {
    this.touchMode = true;
    this.touchDX += dx;
    this.touchDY += dy;
  }

  setVirtual(a: GameAction, isDown: boolean) {
    this.touchMode = true;
    const was = this.virtualDown.has(a) || this.down.has(a);
    if (isDown) this.virtualDown.add(a);
    else this.virtualDown.delete(a);
    const now = this.virtualDown.has(a) || this.down.has(a);
    if (!was && now) this.pressed.add(a);
    if (was && !now) this.released.add(a);
  }

  /** Called once per frame after all game systems have read input. */
  endFrame() {
    this.pressed.clear();
    this.released.clear();
  }

  /** Clears everything (e.g. when pausing) so no key sticks. */
  reset() {
    this.keys.clear();
    for (const a of this.down) this.released.add(a);
    this.down.clear();
    this.virtualDown.clear();
    this.touchMove.x = this.touchMove.y = 0;
    this.mouseDX = this.mouseDY = this.touchDX = this.touchDY = 0;
  }

  // ---------------------------------------------------------------- DOM handlers
  private press(a: GameAction) {
    if (!this.down.has(a) && !this.virtualDown.has(a)) this.pressed.add(a);
    this.down.add(a);
  }

  private release(a: GameAction) {
    if (this.down.has(a) && !this.virtualDown.has(a)) this.released.add(a);
    this.down.delete(a);
  }

  private actionForCode(code: string): GameAction | null {
    const b = getSettings().bindings;
    for (const k of Object.keys(KEY_ACTIONS) as BindableAction[]) {
      if (b[k] === code) return KEY_ACTIONS[k]!;
    }
    if (code === "ShiftRight") return "sprint";
    if (code === "KeyP") return "pause";
    return null;
  }

  private isTypingTarget(e: Event) {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.isTypingTarget(e)) return;
    this.touchMode = false;
    this.keys.add(e.code);
    const a = this.actionForCode(e.code);
    if (a) {
      if (!e.repeat) this.press(a);
      if (this.enabled && (a === "jump" || e.code.startsWith("Arrow"))) e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    const a = this.actionForCode(e.code);
    if (a) this.release(a);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.pointerLocked) return;
    // Guard against the occasional huge spike some browsers emit on lock.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    this.mouseDX += e.movementX;
    this.mouseDY += e.movementY;
  };

  private onMouseDown = (e: MouseEvent) => {
    if (!this.pointerLocked) return;
    this.touchMode = false;
    if (e.button === 0) this.press("primary");
    if (e.button === 2) this.press("pass");
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.release("primary");
    if (e.button === 2) this.release("pass");
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.pointerLocked) e.preventDefault();
  };

  private onBlur = () => this.reset();

  private onAnyTouch = () => {
    this.touchMode = true;
  };

  private onLockChange = () => {
    const locked = this.pointerLocked;
    if (!locked) {
      this.release("primary");
      this.release("pass");
    }
    this.lockListeners.forEach((fn) => fn(locked));
  };
}

export const InputManager = new InputManagerImpl();
