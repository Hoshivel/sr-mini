import "./styles.css";
import {
  STAGES,
  canCastAt,
  canStepTo,
  castElement,
  createEndlessStage,
  createStateFromStage,
  endPlayerTurn,
  stepPlayer,
} from "./engine/index.ts";
import type { ElementAction, GameEvent, GameState, Pos } from "./engine/index.ts";
import {
  LOCALES,
  LOCALE_LABELS,
  MESSAGES,
  detectInitialLocale,
} from "./i18n/messages.ts";
import type { Locale, Messages } from "./i18n/messages.ts";
import { SoundEngine } from "./render/audio.ts";
import { BoardRenderer } from "./render/renderer.ts";
import { boardPress, PointerLock, shouldSuppressRepeatedButtonKey } from "./ui/input-guards.ts";
import { ECOSYSTEM_LINKS, buildDemoUrl, buildOfficialPlayUrl } from "./ui/links.ts";
import { loadSave, persistSave } from "./ui/storage.ts";
import type { SaveData } from "./ui/storage.ts";

declare const __ENABLE_SW__: boolean;

const ELEMENTS: readonly ElementAction[] = ["flame", "frost", "wall", "vine"];

function createSvgIcon(paths: string[], viewBox = "0 0 24 24"): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(ns, "path");
    const [attr, val] = d.split("|");
    p.setAttribute("d", val);
    if (attr === "fill-flame") {
      p.setAttribute("fill", "#fb923c");
      p.setAttribute("stroke", "#050811");
      p.setAttribute("stroke-width", "1.4");
    } else if (attr === "fill-frost") {
      p.setAttribute("stroke", "#38bdf8");
      p.setAttribute("stroke-width", "2.4");
      p.setAttribute("stroke-linecap", "round");
    } else if (attr === "fill-wall") {
      p.setAttribute("fill", "#cbd5e1");
      p.setAttribute("stroke", "#050811");
      p.setAttribute("stroke-width", "1.5");
    } else if (attr === "fill-vine") {
      p.setAttribute("stroke", "#4ade80");
      p.setAttribute("stroke-width", "2.4");
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
    } else if (attr === "fill-vine-leaf") {
      p.setAttribute("fill", "#4ade80");
      p.setAttribute("stroke", "#050811");
      p.setAttribute("stroke-width", "1.2");
    } else if (attr === "logo-stick") {
      p.setAttribute("stroke", "#f8fafc");
      p.setAttribute("stroke-width", "2.4");
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
    } else if (attr === "logo-scarf") {
      p.setAttribute("stroke", "#fb923c");
      p.setAttribute("stroke-width", "2.4");
      p.setAttribute("stroke-linecap", "round");
    }
    svg.appendChild(p);
  }
  return svg;
}

function elementIcon(el: ElementAction): SVGSVGElement {
  switch (el) {
    case "flame":
      return createSvgIcon(["fill-flame|M12 2.5c2.2 3.1 6.5 6.2 6.5 11.2a6.5 6.5 0 1 1-13 0c0-2.6 1.4-4.8 3.1-6.5.1 1.8 1.2 2.9 2.3 3.1-.4-2.8.1-5.4 1.1-7.8Z"]);
    case "frost":
      return createSvgIcon([
        "fill-frost|M12 2.5v19",
        "fill-frost|M3.8 7.2l16.4 9.6",
        "fill-frost|M20.2 7.2L3.8 16.8",
        "fill-frost|M9.5 4.8L12 7.2l2.5-2.4",
      ]);
    case "wall":
      return createSvgIcon([
        "fill-wall|M4 6h16v5H4z",
        "fill-wall|M4 13h7v5H4z",
        "fill-wall|M13 13h7v5h-7z",
      ]);
    case "vine":
      return createSvgIcon([
        "fill-vine|M5 19c2-7 8-7 14-14",
        "fill-vine-leaf|M8 10c-2.5-.5-4-2.2-3.5-4.5 2.5-.4 4.2 1 3.5 4.5Z",
        "fill-vine-leaf|M14.5 13c2.5-.2 4.3 1.2 4.5 3.6-2.4.7-4.3-.4-4.5-3.6Z",
      ]);
  }
}

function logoIcon(): SVGSVGElement {
  const svg = createSvgIcon([
    "logo-scarf|M6 10l12-2",
    "logo-stick|M12 9v7",
    "logo-stick|M7.5 13l4.5-2 5-1",
    "logo-stick|M8.5 21L12 16l3.5 5",
  ]);
  const head = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  head.setAttribute("cx", "12");
  head.setAttribute("cy", "6");
  head.setAttribute("r", "2.6");
  head.setAttribute("fill", "#f8fafc");
  svg.appendChild(head);
  return svg;
}

class SrMiniApp {
  private root: HTMLElement;
  private save: SaveData;
  private locale: Locale;
  private msgs: Messages;
  private sound: SoundEngine;
  private renderer: BoardRenderer;
  private canvas!: HTMLCanvasElement;

  private state: GameState;
  private selectedElement: ElementAction | null = "flame";
  private hoverTile: Pos | null = null;
  private pointerLock = new PointerLock();
  private overlayMode: "title" | "stages" | "victory" | "defeat" | "none" = "title";
  private endlessSeed = 20261229;
  private lastFrame = 0;

  // Cached DOM references.
  private stageBadgeEl!: HTMLElement;
  private stageLayerEl!: HTMLElement;
  private stageNameEl!: HTMLElement;
  private stageClueEl!: HTMLElement;
  private muteBtnEl!: HTMLButtonElement;
  private endTurnBtnEl!: HTMLButtonElement;
  private elemHintEl!: HTMLElement;
  private turnStatEl!: HTMLElement;
  private apDotsEl!: HTMLElement;
  private elemButtons = new Map<ElementAction, HTMLButtonElement>();
  private stagesBtnEl!: HTMLButtonElement;
  private restartBtnEl!: HTMLButtonElement;
  private overlayEl!: HTMLElement;
  private overlayCardEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    this.locale = this.save.locale ?? detectInitialLocale(window.location.search, navigator.language);
    this.msgs = MESSAGES[this.locale];
    this.sound = new SoundEngine(this.save.muted);
    this.state = createStateFromStage(STAGES[0], { mode: "puzzle" });

    this.buildShell();
    this.renderer = new BoardRenderer(this.canvas);
    this.syncDocumentLang();
    this.updateHud();
    this.renderOverlay();
    this.bindEvents();

    this.lastFrame = performance.now();
    requestAnimationFrame(this.loop);
  }

  private buildShell(): void {
    const shell = document.createElement("div");
    shell.className = "sr-shell";

    this.stageLayerEl = document.createElement("div");
    this.stageLayerEl.className = "sr-stage-layer";

    this.canvas = document.createElement("canvas");
    this.canvas.className = "sr-canvas";
    this.stageLayerEl.appendChild(this.canvas);

    // Top HUD.
    const topbar = document.createElement("header");
    topbar.className = "sr-topbar";

    const pill = document.createElement("div");
    pill.className = "sr-stage-pill";
    this.stageBadgeEl = document.createElement("span");
    this.stageBadgeEl.className = "sr-badge";
    const textWrap = document.createElement("div");
    textWrap.className = "sr-stage-text";
    this.stageNameEl = document.createElement("div");
    this.stageNameEl.className = "sr-stage-name";
    this.stageClueEl = document.createElement("div");
    this.stageClueEl.className = "sr-stage-clue";
    textWrap.append(this.stageNameEl, this.stageClueEl);
    pill.append(this.stageBadgeEl, textWrap);

    const actions = document.createElement("div");
    actions.className = "sr-top-actions";
    this.stagesBtnEl = document.createElement("button");
    this.stagesBtnEl.className = "sr-icon-btn";
    this.stagesBtnEl.addEventListener("click", () => {
      this.sound.play("select");
      this.overlayMode = this.overlayMode === "stages" ? "none" : "stages";
      this.renderOverlay();
    });

    this.restartBtnEl = document.createElement("button");
    this.restartBtnEl.className = "sr-icon-btn";
    this.restartBtnEl.addEventListener("click", () => {
      this.sound.play("select");
      this.restartCurrent();
    });

    this.muteBtnEl = document.createElement("button");
    this.muteBtnEl.className = "sr-icon-btn";
    this.muteBtnEl.addEventListener("click", () => {
      this.sound.muted = !this.sound.muted;
      this.save.muted = this.sound.muted;
      persistSave(this.save);
      if (!this.sound.muted) this.sound.play("select");
      this.updateHud();
    });

    actions.append(this.stagesBtnEl, this.restartBtnEl, this.muteBtnEl);
    topbar.append(pill, actions);
    this.stageLayerEl.appendChild(topbar);

    // Bottom Dock.
    const dock = document.createElement("footer");
    dock.className = "sr-dock";

    this.elemHintEl = document.createElement("div");
    this.elemHintEl.className = "sr-element-hint";
    dock.appendChild(this.elemHintEl);

    const row = document.createElement("div");
    row.className = "sr-dock-row";

    const elemGroup = document.createElement("div");
    elemGroup.className = "sr-elem-group";

    ELEMENTS.forEach((el, idx) => {
      const btn = document.createElement("button");
      btn.className = "sr-elem-btn";
      btn.dataset.element = el;
      const key = document.createElement("span");
      key.className = "sr-elem-key";
      key.textContent = String(idx + 1);
      const label = document.createElement("span");
      label.dataset.role = "label";
      btn.append(key, elementIcon(el), label);
      btn.addEventListener("click", () => {
        this.sound.unlock();
        this.sound.play("select");
        this.selectedElement = this.selectedElement === el ? null : el;
        this.updateHud();
      });
      this.elemButtons.set(el, btn);
      elemGroup.appendChild(btn);
    });

    const cluster = document.createElement("div");
    cluster.className = "sr-turn-cluster";
    const stats = document.createElement("div");
    stats.className = "sr-stats-line";
    this.turnStatEl = document.createElement("span");
    this.apDotsEl = document.createElement("span");
    this.apDotsEl.className = "sr-ap-dots";
    stats.append(this.turnStatEl, this.apDotsEl);

    this.endTurnBtnEl = document.createElement("button");
    this.endTurnBtnEl.className = "sr-end-btn";
    this.endTurnBtnEl.addEventListener("keydown", (e) => {
      if (shouldSuppressRepeatedButtonKey(e)) {
        e.preventDefault();
      }
    });
    this.endTurnBtnEl.addEventListener("click", () => {
      if (this.overlayMode !== "none" || this.state.phase !== "player") return;
      this.sound.unlock();
      this.applyNextState(endPlayerTurn(this.state));
    });

    cluster.append(stats, this.endTurnBtnEl);
    row.append(elemGroup, cluster);
    dock.appendChild(row);
    this.stageLayerEl.appendChild(dock);
    shell.appendChild(this.stageLayerEl);

    // Overlay modal layer.
    this.overlayEl = document.createElement("div");
    this.overlayEl.className = "sr-overlay";
    this.overlayCardEl = document.createElement("div");
    this.overlayCardEl.className = "sr-card";
    this.overlayEl.appendChild(this.overlayCardEl);
    shell.appendChild(this.overlayEl);

    this.root.replaceChildren(shell);
  }

  private bindEvents(): void {
    window.addEventListener("resize", () => this.renderer.resize());

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.overlayMode !== "none") {
        this.hoverTile = null;
        return;
      }
      if (!this.pointerLock.allowsMove(e)) return;
      this.hoverTile = this.renderer.screenToTile(e.clientX, e.clientY, this.state);
    });

    this.canvas.addEventListener("pointerleave", (e) => {
      if (!this.pointerLock.allowsMove(e)) return;
      this.hoverTile = null;
    });

    const releasePointer = (e: PointerEvent): void => {
      const released = this.pointerLock.release(e.pointerId);
      if (released && e.type === "pointercancel") {
        this.hoverTile = null;
      }
    };
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
    this.canvas.addEventListener("lostpointercapture", releasePointer);
    window.addEventListener("blur", () => {
      this.pointerLock.reset();
    });

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.overlayMode !== "none" || this.state.phase !== "player") return;
      if (!e.isPrimary) return;
      const press = boardPress(e);
      if (press !== "play") {
        if (!this.pointerLock.isLocked() && press === "cancel" && this.selectedElement) {
          this.selectedElement = null;
          this.sound.play("select");
          this.updateHud();
        }
        return;
      }
      if (!this.pointerLock.tryAcquire(e)) return;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic PointerEvents or browsers without capture support still rely on window pointerup/pointercancel.
      }
      this.sound.unlock();
      const tile = this.renderer.screenToTile(e.clientX, e.clientY, this.state);
      if (!tile) return;
      this.hoverTile = tile;

      if (this.selectedElement) {
        if (canCastAt(this.state, this.selectedElement, tile.x, tile.y)) {
          this.applyNextState(castElement(this.state, this.selectedElement, tile.x, tile.y));
          return;
        }
        const player = this.state.units.find((u) => u.kind === "player" && u.hp > 0);
        if (player && player.x === tile.x && player.y === tile.y) {
          this.selectedElement = null;
          this.sound.play("select");
          this.updateHud();
          return;
        }
        // Fallback: clicking adjacent walkable tile directly moves if cast wasn't legal there.
        if (canStepTo(this.state, tile.x, tile.y)) {
          this.applyNextState(stepPlayer(this.state, tile.x, tile.y));
        }
        return;
      }

      if (canStepTo(this.state, tile.x, tile.y)) {
        this.applyNextState(stepPlayer(this.state, tile.x, tile.y));
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Tab" && this.overlayMode !== "none") {
        this.trapOverlayTab(e);
        return;
      }
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      if (key === "1") {
        if (this.overlayMode === "none") this.selectElementHotkey("flame");
      } else if (key === "2") {
        if (this.overlayMode === "none") this.selectElementHotkey("frost");
      } else if (key === "3") {
        if (this.overlayMode === "none") this.selectElementHotkey("wall");
      } else if (key === "4") {
        if (this.overlayMode === "none") this.selectElementHotkey("vine");
      } else if (key === "escape") {
        if (this.overlayMode === "stages") {
          this.overlayMode = "none";
          this.renderOverlay();
        } else {
          this.selectedElement = null;
          this.updateHud();
        }
      } else if (key === "r") {
        if (this.overlayMode === "none" || this.overlayMode === "victory" || this.overlayMode === "defeat") {
          this.restartCurrent();
        }
      } else if (key === "m") {
        this.sound.muted = !this.sound.muted;
        this.save.muted = this.sound.muted;
        persistSave(this.save);
        this.updateHud();
      } else if (key === "e" && this.overlayMode === "none" && this.state.phase === "player") {
        this.applyNextState(endPlayerTurn(this.state));
      }
    });
  }

  private getOverlayFocusables(): HTMLElement[] {
    const selector =
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const nodes = Array.from(this.overlayCardEl.querySelectorAll<HTMLElement>(selector));
    return nodes.filter((el) => {
      if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
      if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") return false;
      return true;
    });
  }

  private trapOverlayTab(e: KeyboardEvent): void {
    const focusables = this.getOverlayFocusables();
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const currentIndex = active ? focusables.indexOf(active) : -1;
    if (e.shiftKey) {
      if (currentIndex <= 0) {
        e.preventDefault();
        focusables[focusables.length - 1].focus();
      }
    } else if (currentIndex === -1 || currentIndex === focusables.length - 1) {
      e.preventDefault();
      focusables[0].focus();
    }
  }

  private focusOverlayIfNeeded(): void {
    const active = document.activeElement;
    if (active && this.overlayEl.contains(active)) return;
    const focusables = this.getOverlayFocusables();
    focusables[0]?.focus();
  }

  private selectElementHotkey(el: ElementAction): void {
    this.sound.unlock();
    this.sound.play("select");
    this.selectedElement = el;
    this.updateHud();
  }

  private startPuzzleStage(index: number): void {
    const safeIdx = Math.max(0, Math.min(STAGES.length - 1, index));
    this.renderer.reset();
    this.state = createStateFromStage(STAGES[safeIdx], { mode: "puzzle" });
    this.selectedElement = safeIdx === 1 || safeIdx === 6 ? "frost" : safeIdx === 2 ? "vine" : safeIdx === 4 ? "wall" : "flame";
    this.overlayMode = "none";
    this.updateHud();
    this.renderOverlay();
  }

  private startEndless(wave = 1, reseed = true): void {
    if (wave === 1 && reseed) {
      this.endlessSeed = (this.endlessSeed + 7919) >>> 0;
    }
    this.renderer.reset();
    const def = createEndlessStage(wave, this.endlessSeed);
    this.state = createStateFromStage(def, { mode: "endless", wave, seed: this.endlessSeed });
    this.selectedElement = "flame";
    this.overlayMode = "none";
    this.updateHud();
    this.renderOverlay();
  }

  private restartCurrent(): void {
    if (this.state.mode === "endless") {
      this.startEndless(this.state.wave, false);
    } else {
      this.startPuzzleStage(this.state.stageIndex);
    }
  }

  private applyNextState(next: GameState): void {
    if (next === this.state) return;
    this.state = next;
    this.renderer.ingestEvents(next.lastEvents, next, this.msgs);
    this.playSfxForEvents(next.lastEvents);

    if (next.phase === "victory") {
      if (next.mode === "puzzle") {
        this.save.clearedStages[next.stageId] = true;
        if (next.turn <= next.parTurns) {
          this.save.parStages[next.stageId] = true;
        }
        persistSave(this.save);
      } else if (next.wave > this.save.bestWave) {
        this.save.bestWave = next.wave;
        persistSave(this.save);
      }
      this.sound.play("victory");
      this.overlayMode = "victory";
      this.renderOverlay();
    } else if (next.phase === "defeat") {
      this.sound.play("defeat");
      this.overlayMode = "defeat";
      this.renderOverlay();
    }

    this.updateHud();
  }

  private playSfxForEvents(events: readonly GameEvent[]): void {
    let played = false;
    for (const ev of events) {
      if (ev.type === "terrain" && ev.reason === "burst") {
        this.sound.play("burst");
        played = true;
      } else if (ev.type === "push" && ev.voidKo) {
        this.sound.play("void");
        played = true;
      } else if (ev.type === "damage" && ev.source === "slam") {
        this.sound.play("slam");
        played = true;
      } else if (ev.type === "damage" && ev.source === "shatter") {
        this.sound.play("shatter");
        played = true;
      } else if (ev.type === "damage" && ev.source === "splash") {
        this.sound.play("splash");
        played = true;
      } else if (ev.type === "status" && ev.status === "freeze") {
        this.sound.play("freeze");
        played = true;
      } else if (ev.type === "terrain" && ev.reason === "steam") {
        this.sound.play("steam");
        played = true;
      } else if (ev.type === "blocked") {
        this.sound.play("blocked");
        played = true;
      }
    }
    if (played) return;
    for (const ev of events) {
      if (ev.type === "cast") {
        this.sound.play(ev.element);
        return;
      }
      if (ev.type === "move") {
        this.sound.play("step");
        return;
      }
    }
  }

  private setLocale(locale: Locale): void {
    this.locale = locale;
    this.msgs = MESSAGES[locale];
    this.save.locale = locale;
    persistSave(this.save);
    this.syncDocumentLang();
    this.updateHud();
    this.renderOverlay();
  }

  private syncDocumentLang(): void {
    document.documentElement.lang = this.msgs.htmlLang;
    document.title = `${this.msgs.title} ｜ Shattered Realms Mini`;
  }

  private updateHud(): void {
    const m = this.msgs;
    if (this.state.mode === "endless") {
      this.stageBadgeEl.textContent = `${m.waveLabel} ${this.state.wave}`;
      this.stageNameEl.textContent = m.endlessName;
      this.stageClueEl.textContent = this.save.bestWave > 0 ? `${m.bestLabel} ${this.save.bestWave} · ${m.endlessClue}` : m.endlessClue;
    } else {
      const key = this.state.stageId as keyof Messages["stages"];
      const copy = m.stages[key];
      this.stageBadgeEl.textContent = `${this.state.stageIndex + 1}/${STAGES.length}`;
      this.stageNameEl.textContent = copy.name;
      this.stageClueEl.textContent = copy.clue;
    }

    this.stagesBtnEl.textContent = m.stagesBtn;
    this.restartBtnEl.textContent = m.restartBtn;
    this.muteBtnEl.textContent = this.sound.muted ? m.unmuteBtn : m.muteBtn;
    this.endTurnBtnEl.textContent = m.endTurnBtn;

    for (const el of ELEMENTS) {
      const btn = this.elemButtons.get(el)!;
      btn.classList.toggle("active", this.selectedElement === el);
      const label = btn.querySelector('[data-role="label"]');
      if (label) label.textContent = m.elements[el];
    }

    this.elemHintEl.textContent = this.selectedElement ? m.elementHints[this.selectedElement] : m.tagline;
    this.turnStatEl.textContent = `${m.turnLabel} ${this.state.turn}/${this.state.turnBudget}`;

    this.apDotsEl.replaceChildren();
    for (let i = 0; i < this.state.maxActions; i += 1) {
      const dot = document.createElement("span");
      dot.className = i < this.state.actionsLeft ? "sr-ap-dot on" : "sr-ap-dot";
      this.apDotsEl.appendChild(dot);
    }
  }

  private createCtaLinks(): HTMLElement {
    const container = document.createElement("div");
    container.className = "sr-cta-wrap";

    const wrap = document.createElement("div");
    wrap.className = "sr-cta-links";
    const links = [
      { label: this.msgs.ctaDemo, href: buildDemoUrl(this.locale) },
      { label: this.msgs.ctaFull, href: buildOfficialPlayUrl(this.locale) },
      { label: this.msgs.ctaGithub, href: "https://github.com/Hoshivel/sr-mini" },
    ];
    for (const l of links) {
      const a = document.createElement("a");
      a.href = l.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = l.label;
      wrap.appendChild(a);
    }

    const eco = document.createElement("div");
    eco.className = "sr-eco-links";
    const ecoLabel = document.createElement("span");
    ecoLabel.className = "sr-eco-label";
    ecoLabel.textContent = this.msgs.ctaEcoLabel;
    eco.appendChild(ecoLabel);
    for (const item of ECOSYSTEM_LINKS) {
      const a = document.createElement("a");
      a.href = item.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = this.msgs.ctaEco[item.id];
      eco.appendChild(a);
    }

    container.append(wrap, eco);
    return container;
  }

  private createLocaleRow(): HTMLElement {
    const row = document.createElement("div");
    row.className = "sr-locale-row";
    for (const loc of LOCALES) {
      const b = document.createElement("button");
      b.className = loc === this.locale ? "sr-lang-btn active" : "sr-lang-btn";
      b.textContent = LOCALE_LABELS[loc];
      b.addEventListener("click", () => {
        this.sound.play("select");
        this.setLocale(loc);
      });
      row.appendChild(b);
    }
    return row;
  }

  private createStageGrid(): HTMLElement {
    const grid = document.createElement("div");
    grid.className = "sr-stage-grid";
    for (const st of STAGES) {
      const btn = document.createElement("button");
      const cleared = Boolean(this.save.clearedStages[st.id]);
      const par = Boolean(this.save.parStages[st.id]);
      btn.className = cleared ? "sr-stage-chip cleared" : "sr-stage-chip";
      const num = document.createElement("span");
      num.textContent = String(st.index + 1);
      btn.appendChild(num);
      if (par) {
        const star = document.createElement("span");
        star.className = "star";
        star.textContent = "★";
        btn.appendChild(star);
      }
      btn.addEventListener("click", () => {
        this.sound.unlock();
        this.sound.play("select");
        this.startPuzzleStage(st.index);
      });
      grid.appendChild(btn);
    }
    return grid;
  }

  private renderOverlay(): void {
    const card = this.overlayCardEl;
    const m = this.msgs;

    if (this.overlayMode === "none") {
      this.overlayEl.classList.add("hidden");
      this.stageLayerEl.inert = false;
      this.stageLayerEl.removeAttribute("aria-hidden");
      return;
    }
    this.overlayEl.classList.remove("hidden");
    this.overlayEl.setAttribute("role", "dialog");
    this.overlayEl.setAttribute("aria-modal", "true");
    this.pointerLock.reset();
    this.hoverTile = null;
    this.stageLayerEl.inert = true;
    this.stageLayerEl.setAttribute("aria-hidden", "true");
    card.replaceChildren();

    if (this.overlayMode === "title") {
      const mark = document.createElement("div");
      mark.className = "sr-logo-mark";
      mark.appendChild(logoIcon());
      const title = document.createElement("h1");
      title.className = "sr-title";
      title.textContent = m.title;
      const sub = document.createElement("p");
      sub.className = "sr-subtitle";
      sub.textContent = m.subtitle;
      const tag = document.createElement("p");
      tag.className = "sr-tagline";
      tag.textContent = m.tagline;

      const btnRow = document.createElement("div");
      btnRow.className = "sr-btn-row";
      const play = document.createElement("button");
      play.className = "sr-primary-btn";
      play.textContent = m.playBtn;
      play.addEventListener("click", () => {
        this.sound.unlock();
        this.sound.play("select");
        this.startPuzzleStage(0);
      });
      const endless = document.createElement("button");
      endless.className = "sr-secondary-btn";
      endless.textContent = this.save.bestWave > 0 ? `${m.endlessBtn} (${m.bestLabel} ${this.save.bestWave})` : m.endlessBtn;
      endless.addEventListener("click", () => {
        this.sound.unlock();
        this.sound.play("select");
        this.startEndless(1);
      });
      btnRow.append(play, endless);

      card.append(mark, title, sub, tag, btnRow, this.createStageGrid(), this.createLocaleRow(), this.createCtaLinks());
      this.focusOverlayIfNeeded();
      return;
    }

    if (this.overlayMode === "stages") {
      const title = document.createElement("h2");
      title.className = "sr-title";
      title.textContent = m.stagesBtn;
      const btnRow = document.createElement("div");
      btnRow.className = "sr-btn-row";
      btnRow.style.marginTop = "16px";
      const endless = document.createElement("button");
      endless.className = "sr-secondary-btn";
      endless.textContent = m.endlessBtn;
      endless.addEventListener("click", () => {
        this.sound.play("select");
        this.startEndless(1);
      });
      const close = document.createElement("button");
      close.className = "sr-primary-btn";
      close.textContent = m.closeBtn;
      close.addEventListener("click", () => {
        this.sound.play("select");
        this.overlayMode = "none";
        this.renderOverlay();
      });
      btnRow.append(endless, close);
      card.append(title, this.createStageGrid(), btnRow, this.createLocaleRow(), this.createCtaLinks());
      this.focusOverlayIfNeeded();
      return;
    }

    if (this.overlayMode === "victory") {
      const isFinalPuzzle = this.state.mode === "puzzle" && this.state.stageIndex >= STAGES.length - 1;
      const title = document.createElement("h2");
      title.className = "sr-title";
      title.textContent = isFinalPuzzle ? m.victoryAllTitle : m.victoryTitle;

      const stats = document.createElement("div");
      stats.className = "sr-result-stats";
      const sTurn = document.createElement("span");
      sTurn.className = "sr-stat-chip";
      sTurn.textContent = `${m.turnLabel} ${this.state.turn}/${this.state.turnBudget}`;
      stats.appendChild(sTurn);
      if (this.state.turn <= this.state.parTurns) {
        const sPar = document.createElement("span");
        sPar.className = "sr-stat-chip par";
        sPar.textContent = m.parBadge;
        stats.appendChild(sPar);
      }
      const sKo = document.createElement("span");
      sKo.className = "sr-stat-chip";
      sKo.textContent = `${m.killsLabel} ${this.state.totalKills}`;
      const sCombo = document.createElement("span");
      sCombo.className = "sr-stat-chip";
      sCombo.textContent = `${m.combosLabel} ${this.state.combosTriggered}`;
      stats.append(sKo, sCombo);

      const btnRow = document.createElement("div");
      btnRow.className = "sr-btn-row";
      const nextBtn = document.createElement("button");
      nextBtn.className = "sr-primary-btn";
      if (this.state.mode === "endless") {
        nextBtn.textContent = m.nextWaveBtn;
        nextBtn.addEventListener("click", () => {
          this.sound.play("select");
          this.startEndless(this.state.wave + 1);
        });
      } else if (!isFinalPuzzle) {
        nextBtn.textContent = m.nextStageBtn;
        nextBtn.addEventListener("click", () => {
          this.sound.play("select");
          this.startPuzzleStage(this.state.stageIndex + 1);
        });
      } else {
        nextBtn.textContent = m.endlessBtn;
        nextBtn.addEventListener("click", () => {
          this.sound.play("select");
          this.startEndless(1);
        });
      }

      const retryBtn = document.createElement("button");
      retryBtn.className = "sr-secondary-btn";
      retryBtn.textContent = m.retryBtn;
      retryBtn.addEventListener("click", () => {
        this.sound.play("select");
        this.restartCurrent();
      });

      btnRow.append(nextBtn, retryBtn);
      card.append(title, stats, btnRow, this.createCtaLinks());
      this.focusOverlayIfNeeded();
      return;
    }

    // Defeat overlay.
    const title = document.createElement("h2");
    title.className = "sr-title";
    title.textContent = m.defeatTitle;
    const hint = document.createElement("p");
    hint.className = "sr-tagline";
    hint.textContent = m.defeatHint;
    const btnRow = document.createElement("div");
    btnRow.className = "sr-btn-row";
    const retryBtn = document.createElement("button");
    retryBtn.className = "sr-primary-btn";
    retryBtn.textContent = m.retryBtn;
    retryBtn.addEventListener("click", () => {
      this.sound.play("select");
      this.restartCurrent();
    });
    const menuBtn = document.createElement("button");
    menuBtn.className = "sr-secondary-btn";
    menuBtn.textContent = m.backMenuBtn;
    menuBtn.addEventListener("click", () => {
      this.sound.play("select");
      this.overlayMode = "title";
      this.renderOverlay();
    });
    btnRow.append(retryBtn, menuBtn);
    card.append(title, hint, btnRow, this.createCtaLinks());
    this.focusOverlayIfNeeded();
  }

  private loop = (now: number): void => {
    const dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.renderer.tick(dt);
    this.renderer.render(this.state, this.overlayMode === "none" ? this.selectedElement : null, this.hoverTile, this.msgs);
    requestAnimationFrame(this.loop);
  };
}

const appRoot = document.getElementById("app");
if (appRoot) {
  new SrMiniApp(appRoot);
}

if (__ENABLE_SW__ && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const isSecure = window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (!isSecure) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
