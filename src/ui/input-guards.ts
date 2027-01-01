export interface RepeatedKeyLike {
  key: string;
  repeat: boolean;
}

export interface PointerEventLike {
  isPrimary: boolean;
  pointerId: number;
}

/**
 * Suppresses native repeat-triggered button activation while holding Enter or Space.
 * The first non-repeat press still fires the button's normal keyboard click.
 */
export function shouldSuppressRepeatedButtonKey(e: RepeatedKeyLike): boolean {
  return e.repeat && (e.key === "Enter" || e.key === " ");
}

// A primary pointer can still use a pen barrel button or eraser. Only
// the tip, a touch, or a left click on its own can act on the board.
export function boardPress(e: Pick<PointerEvent, "button" | "buttons">): "play" | "cancel" | "ignore" {
  if (e.button === 2) return "cancel";
  return e.button === 0 && e.buttons === 1 ? "play" : "ignore";
}

/**
 * Tracks a single active primary pointer so secondary touch points cannot
 * trigger duplicate board casts, move previews, or accidental turn advances.
 */
export class PointerLock {
  private activePointerId: number | null = null;

  public tryAcquire(e: PointerEventLike): boolean {
    if (!e.isPrimary) return false;
    if (this.activePointerId !== null) return false;
    this.activePointerId = e.pointerId;
    return true;
  }

  public allowsMove(e: PointerEventLike): boolean {
    if (this.activePointerId !== null) {
      return e.pointerId === this.activePointerId;
    }
    return e.isPrimary;
  }

  public isLocked(): boolean {
    return this.activePointerId !== null;
  }

  public release(pointerId: number): boolean {
    if (this.activePointerId !== pointerId) return false;
    this.activePointerId = null;
    return true;
  }

  public reset(): void {
    this.activePointerId = null;
  }
}
