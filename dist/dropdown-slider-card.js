/**
 * Dropdown Slider Card for Home Assistant
 *
 * Picks one option of an input_select / select entity. The options sit in a row as one
 * element, like the iOS 26 tab bar, with a highlight ("lens") on the active option that
 * looks like the active icon chip on tiles. Tap an option to choose it (the lens glides
 * over), or press and slide the lens across the row; it snaps to the nearest option and
 * the choice is made on release.
 *
 *   type: custom:dropdown-slider-card
 *   entity: input_select.living_room_scene
 *   color: amber              # optional: theme color name or any CSS color (default: theme's slider color)
 *   orientation: horizontal   # optional: horizontal | vertical | auto (default horizontal)
 *   show_labels: true         # optional (default true)
 *   options:                  # optional, default: the entity's options (the first 6)
 *     - option: Bright        # the entity's option this segment stands for
 *       label: Bright         # optional, default: the option
 *       icon: mdi:lamps       # optional (with a scene action: the scene's icon)
 *       color: amber          # optional, overrides the card's color for this option
 *       tap_action: ...       # optional, default: select_option on the entity
 *     - "Off"                 # a plain string works too
 *
 * Hold an option (without sliding) to open the entity's more-info dialog.
 * Keyboard: arrow keys move and choose, Home/End jump to the ends.
 *
 * No build step: plain web component, no dependencies.
 */

const VERSION = "1.0.0";

const PENDING_TIMEOUT = 4000; // ms we keep showing the chosen option while HA catches up
const HOLD_TIME = 500; // ms without sliding that opens more-info
const MOVE_SLOP = 6; // px before a press counts as a slide

const DEFAULT_MAX = 6; // without `options:`, the entity's first 6 options are shown
const DISABLED_STATES = ["unavailable", "unknown"];
const DOMAINS = ["input_select", "select"];

// Color names HA's ui_color selector returns; they map to theme variables.
const THEME_COLORS = new Set([
  "primary", "accent", "disabled", "red", "pink", "purple", "deep-purple", "indigo",
  "blue", "light-blue", "cyan", "teal", "green", "light-green", "lime", "yellow",
  "amber", "orange", "deep-orange", "brown", "light-grey", "grey", "dark-grey",
  "blue-grey", "black", "white",
]);

// Theme color name → its variable; [r, g, b] → rgb(); anything else (e.g. #e07a5f) as is.
// The options a card shows, in order:
// - no `options:` → the entity's first DEFAULT_MAX options;
// - otherwise the listed ones (minus `hidden: true` and ones the entity no longer has),
//   then every option of the entity the list doesn't mention yet (e.g. added later).
const shownOptions = (configured, entityOptions) => {
  if (!configured) return entityOptions.slice(0, DEFAULT_MAX).map((option) => ({ option }));
  const known = new Set(entityOptions);
  const mentioned = new Set(configured.map((o) => o.option));
  return configured
    .filter((o) => !o.hidden && (!entityOptions.length || known.has(o.option)))
    .concat(entityOptions.filter((o) => !mentioned.has(o)).map((option) => ({ option })));
};

const cssColor = (color) => {
  if (Array.isArray(color)) return `rgb(${color.slice(0, 3).join(", ")})`;
  return THEME_COLORS.has(color) ? `var(--${color}-color)` : String(color);
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STYLE = `
  :host {
    display: block;
    height: 100%;
    /* Theme hooks: a theme can set these, the card's defaults apply otherwise. */
    --ds-ease: var(--dropdown-slider-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
    --ds-dur: var(--dropdown-slider-duration, 260ms);
    /* The lens glides with a little overshoot, like iOS. */
    --ds-spring: cubic-bezier(0.34, 1.36, 0.64, 1);
    --ds-pad: 4px;
    /* Shape follows the theme's cards; set --dropdown-slider-radius: 999px for a pill. */
    --ds-radius: var(--dropdown-slider-radius, var(--ha-card-border-radius, 12px));
  }
  ha-card {
    display: block;
    position: relative;
    height: 100%;
    /* Outside a grid cell (card picker preview, masonry view) nothing gives the card a height. */
    min-height: var(--row-height, 56px);
    box-sizing: border-box;
    /* Background, border and shadow stay the theme's; only the shape is set here. */
    border-radius: var(--ds-radius);
    overflow: visible;
  }
  ha-card.vertical {
    min-height: 240px;
  }

  .track {
    --ds-active-color: var(--slider-color, var(--ha-slider-indicator-color, var(--primary-color)));
    --ds-color: var(--ds-active-color);
    position: absolute;
    inset: 0;
    border-radius: inherit;
    display: flex;
    padding: var(--ds-pad);
    box-sizing: border-box;
    cursor: pointer;
    outline: none;
    touch-action: pan-y;
    -webkit-tap-highlight-color: transparent;
    user-select: none;
    -webkit-user-select: none;
  }
  .vertical .track {
    flex-direction: column;
    touch-action: none;
  }
  :host([edit-mode]) .track {
    pointer-events: none;
    touch-action: auto;
  }
  .track:focus-visible {
    box-shadow: inset 0 0 0 2px var(--ds-color);
  }
  .track.disabled { cursor: not-allowed; opacity: 0.5; }

  /* ---------- The lens: highlight on the active option, styled as a tile's active icon chip ---------- */
  .lens {
    position: absolute;
    top: var(--ds-pad);
    left: var(--ds-pad);
    width: calc((100% - 2 * var(--ds-pad)) / var(--ds-n));
    height: calc(100% - 2 * var(--ds-pad));
    /* Shaped like the theme's tile icon chip (HA default: round, i.e. a pill here). */
    border-radius: var(--dropdown-slider-lens-radius, var(--ha-tile-icon-border-radius, 999px));
    transform: translateX(calc(100% * var(--ds-pos, 0))) scale(1);
    /* Looks like the active icon chip on tiles: the color at 20 % (HA default), or filled
       filled where the theme sets --dropdown-slider-lens-icon-color (see .filled). */
    background-color: color-mix(in srgb, var(--ds-color) var(--ds-chip-fill, 20%), transparent);
    transition:
      transform 420ms var(--ds-spring),
      background-color var(--ds-dur) var(--ds-ease),
      opacity var(--ds-dur) var(--ds-ease);
    pointer-events: none;
    will-change: transform;
  }
  .vertical .lens {
    width: calc(100% - 2 * var(--ds-pad));
    height: calc((100% - 2 * var(--ds-pad)) / var(--ds-n));
    transform: translateY(calc(100% * var(--ds-pos, 0))) scale(1);
  }
  .none .lens {
    opacity: 0;
    transform: translateX(calc(100% * var(--ds-pos, 0))) scale(0.6);
  }
  .vertical.none .lens {
    transform: translateY(calc(100% * var(--ds-pos, 0))) scale(0.6);
  }
  /* Pressed: the lens swells a little past the bar and follows the finger exactly. */
  .pressed .lens {
    opacity: 1;
    transform: translateX(calc(100% * var(--ds-pos, 0))) scale(1.08, 1.14);
    transition:
      transform 160ms var(--ds-ease),
      background-color var(--ds-dur) var(--ds-ease);
  }
  .vertical.pressed .lens {
    transform: translateY(calc(100% * var(--ds-pos, 0))) scale(1.06, 1.08);
  }
  .sliding .lens {
    transition: background-color var(--ds-dur) var(--ds-ease);
  }

  /* ---------- Options ---------- */
  .opt {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    color: var(--primary-text-color);
    transition: color var(--ds-dur) var(--ds-ease), transform var(--ds-dur) var(--ds-ease);
    pointer-events: none;
  }
  /* Pressed option (tap feedback before the lens moves over). */
  .opt.pressing {
    transform: scale(0.9);
    transition: transform 120ms var(--ds-ease);
  }
  /* Active: icon and label in the option's color, as the glyph in a tile's active chip. */
  .opt.active {
    color: var(--ds-opt-color, var(--ds-color));
  }
  /* Themes with filled active chips: full color behind, the theme's icon color on top. */
  .filled {
    --ds-chip-fill: 100%;
  }
  .filled .opt.active {
    color: var(--dropdown-slider-lens-icon-color, #fff);
  }
  .opt ha-icon {
    --mdc-icon-size: 22px;
    display: flex;
  }
  .label {
    max-width: 100%;
    padding: 0 4px;
    box-sizing: border-box;
    font-size: var(--ha-font-size-xs, 11px);
    line-height: 14px;
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: 0.1px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: inherit;
  }
  .opt.active .label {
    font-weight: var(--ha-font-weight-bold, 600);
  }
  /* Label only (no icon): a bit larger. */
  .opt.no-icon .label {
    font-size: var(--ha-font-size-m, 14px);
    line-height: 20px;
  }
`;

class DropdownSliderCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = null;
    this._hass = null;
    this._options = [];
    this._pending = null; // option chosen here, shown until HA reports it
    this._pendingTimer = null;
    this._press = null; // state of the current press
    this._orientation = "horizontal";
    this._builtKey = null;
  }

  // ---------- Lovelace API ----------

  // Card picker preview: pick the entity that makes the nicest card: an input_select with a
  // handful of short options whose current option is among the shown ones.
  static getStubConfig(hass) {
    let best = null;
    for (const [id, st] of Object.entries(hass?.states ?? {})) {
      if (!DOMAINS.includes(id.split(".")[0]) || DISABLED_STATES.includes(st.state)) continue;
      const options = (st.attributes?.options ?? []).map(String);
      if (options.length < 2) continue;
      const shown = options.slice(0, DEFAULT_MAX);
      const avgLen = shown.reduce((n, o) => n + o.length, 0) / shown.length;
      const score =
        (id.startsWith("input_select.") ? 0 : 2) + // helpers are usually the user's own scenes/modes
        Math.abs(Math.min(shown.length, 6) - 4) * 0.5 +
        Math.max(0, avgLen - 4) * 0.4 + // long labels get cut off in a narrow preview
        (shown.includes(st.state) ? 0 : 6); // no highlight otherwise
      if (!best || score < best.score) best = { id, score };
    }
    return { entity: best?.id ?? "input_select.example" };
  }

  static getConfigElement() {
    return document.createElement("dropdown-slider-card-editor");
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Please set an entity (an input_select or select).");
    }
    if (!DOMAINS.includes(config.entity.split(".")[0])) {
      throw new Error("The entity must be an input_select or a select.");
    }
    const orientation = config.orientation ?? "horizontal";
    if (!["auto", "vertical", "horizontal"].includes(orientation)) {
      throw new Error("orientation must be horizontal, vertical or auto.");
    }
    let options = config.options ?? null;
    if (options !== null) {
      if (!Array.isArray(options)) throw new Error("options must be a list.");
      options = options
        .map((o) => (typeof o === "string" || typeof o === "number" ? { option: String(o) } : o))
        // An entry without an option (e.g. half-typed in an editor) is skipped, not an error.
        .filter((o) => o && o.option !== undefined && o.option !== null && o.option !== "")
        .map((o) => ({ ...o, option: String(o.option) }));
      if (!options.length) options = null;
    }
    this._config = { ...config, orientation, options, show_labels: config.show_labels !== false };
    this._builtKey = null;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  get hass() {
    return this._hass;
  }

  // HA sets this while the dashboard is in edit mode: taps and drags then belong to the
  // dashboard (open the editor, move the card), not to the card.
  set editMode(value) {
    this._editMode = !!value;
    this.toggleAttribute("edit-mode", this._editMode);
  }

  get editMode() {
    return !!this._editMode;
  }

  // Sections view: one row across the whole section by default, resizable.
  getGridOptions() {
    if (this._config?.orientation === "vertical") {
      return { rows: 6, columns: 3, min_rows: 3, min_columns: 2 };
    }
    return { rows: 1, columns: 12, min_rows: 1, min_columns: 4 };
  }

  // Masonry view.
  getCardSize() {
    return this._config?.orientation === "vertical" ? 6 : 1;
  }

  connectedCallback() {
    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver(() => {
        this._applyOrientation();
        this._applyThemeStyle();
      });
    }
    this._resizeObserver.observe(this);
    this._applyOrientation();
    // On a cold start the theme can arrive after the card's first render. Check again when
    // HA applies a theme (it sets variables on <html>) and a few times shortly after.
    if (!this._themeObserver) {
      this._themeObserver = new MutationObserver(() => this._applyThemeStyle());
    }
    this._themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    this._themeTimers = [0, 300, 1000, 3000].map((t) => setTimeout(() => this._applyThemeStyle(), t));
  }

  disconnectedCallback() {
    this._resizeObserver?.disconnect();
    this._themeObserver?.disconnect();
    (this._themeTimers ?? []).forEach(clearTimeout);
    clearTimeout(this._press?.holdTimer);
    this._press = null;
  }

  // ---------- Model ----------

  _stateObj() {
    return this._hass && this._config ? this._hass.states[this._config.entity] : undefined;
  }

  // The segments to show: the configured list, or every option of the entity.
  _resolveOptions(stateObj) {
    const list = shownOptions(this._config.options, (stateObj?.attributes?.options ?? []).map(String));
    return list.map((o) => {
      const target = o.tap_action?.target?.entity_id ?? o.tap_action?.service_data?.entity_id;
      const targetId = Array.isArray(target) ? (target.length === 1 ? target[0] : null) : target;
      const icon = o.icon ?? (targetId ? this._hass?.states[targetId]?.attributes?.icon : undefined);
      return {
        option: o.option,
        label: o.label ?? o.option,
        icon: icon || null,
        color: o.color ? cssColor(o.color) : null,
        tap_action: o.tap_action ?? null,
      };
    });
  }

  _isDisabled() {
    const stateObj = this._stateObj();
    return !stateObj || DISABLED_STATES.includes(stateObj.state);
  }

  // ---------- DOM ----------

  _build() {
    const opts = this._options;
    const showLabels = this._config.show_labels;
    const key = JSON.stringify([opts.map((o) => [o.option, o.label, o.icon, o.color]), showLabels]);
    if (key === this._builtKey) return;
    this._builtKey = key;

    const segments = opts
      .map(
        (o, i) => `
          <div class="opt${o.icon ? "" : " no-icon"}" data-i="${i}" role="radio" aria-checked="false"
               aria-label="${escapeHtml(o.label)}"${o.color ? ` style="--ds-opt-color:${escapeHtml(o.color)}"` : ""}>
            ${o.icon ? `<ha-icon icon="${escapeHtml(o.icon)}"></ha-icon>` : ""}
            ${showLabels || !o.icon ? `<div class="label">${escapeHtml(o.label)}</div>` : ""}
          </div>`
      )
      .join("");

    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <ha-card>
        <div class="track" role="radiogroup" tabindex="0">
          <div class="lens"></div>
          ${segments}
        </div>
      </ha-card>
    `;
    const root = this.shadowRoot;
    this._els = {
      card: root.querySelector("ha-card"),
      track: root.querySelector(".track"),
      lens: root.querySelector(".lens"),
      opts: [...root.querySelectorAll(".opt")],
    };
    // ha-icon's property is what HA reads; the attribute alone isn't always enough.
    root.querySelectorAll("ha-icon").forEach((el) => (el.icon = el.getAttribute("icon")));

    const { track } = this._els;
    track.style.setProperty("--ds-n", Math.max(1, opts.length));
    track.addEventListener("pointerdown", (e) => this._onPointerDown(e));
    track.addEventListener("pointermove", (e) => this._onPointerMove(e));
    track.addEventListener("pointerup", (e) => this._onPointerUp(e));
    track.addEventListener("pointercancel", (e) => this._onPointerUp(e));
    track.addEventListener("contextmenu", (e) => e.preventDefault());
    track.addEventListener("keydown", (e) => this._onKeyDown(e));
    this._applyOrientation();
  }

  _applyOrientation() {
    if (!this._els || !this._config) return;
    let o = this._config.orientation;
    if (o === "auto") {
      const { width, height } = this.getBoundingClientRect();
      // Before layout (0×0) keep the previous choice.
      if (width && height) o = height > width * 0.9 ? "vertical" : "horizontal";
      else o = this._orientation;
    }
    this._orientation = o;
    this._els.card.classList.toggle("vertical", o === "vertical");
    this._els.track.classList.toggle("vertical", o === "vertical");
    this._els.track.setAttribute("aria-orientation", o);
  }

  _update() {
    if (!this._hass || !this._config) return;
    const stateObj = this._stateObj();
    this._options = this._resolveOptions(stateObj);
    this._build();

    const { track } = this._els;
    this._applyThemeStyle();
    if (this._config.color) track.style.setProperty("--ds-active-color", cssColor(this._config.color));
    else track.style.removeProperty("--ds-active-color");

    const name = this._config.name || stateObj?.attributes?.friendly_name || this._config.entity;
    track.setAttribute("aria-label", name);
    track.classList.toggle("disabled", this._isDisabled());
    if (this._isDisabled()) track.setAttribute("aria-disabled", "true");
    else track.removeAttribute("aria-disabled");

    // Drop the locally held choice once HA reports it.
    if (this._pending !== null && stateObj?.state === this._pending) this._clearPending();

    if (!this._press) this._render();
  }

  // A theme that fills active icon chips sets --dropdown-slider-lens-icon-color: the lens is
  // then filled with the active color and the icon and label on it take that color.
  // Read from the computed style, so it follows theme and light/dark changes.
  _applyThemeStyle() {
    if (!this._els || !this.isConnected) return;
    const filled = !!getComputedStyle(this).getPropertyValue("--dropdown-slider-lens-icon-color").trim();
    this._els.track.classList.toggle("filled", filled);
  }

  _currentIndex() {
    const value = this._pending ?? this._stateObj()?.state;
    return this._options.findIndex((o) => o.option === value);
  }

  // Shows option `index` as active, with the lens at `pos` (a float while sliding).
  _render(index = this._currentIndex(), pos = index) {
    if (!this._els) return;
    const { track, opts } = this._els;
    const none = index < 0;
    track.classList.toggle("none", none);
    if (!none) track.style.setProperty("--ds-pos", pos);
    const color = none ? null : this._options[index]?.color;
    if (color) track.style.setProperty("--ds-color", color);
    else track.style.removeProperty("--ds-color");
    opts.forEach((el, i) => {
      el.classList.toggle("active", i === index);
      el.setAttribute("aria-checked", String(i === index));
    });
  }

  // ---------- Interaction ----------

  _posFromEvent(e) {
    const rect = this._els.track.getBoundingClientRect();
    const n = this._options.length;
    const vertical = this._orientation === "vertical";
    const size = (vertical ? rect.height : rect.width) - 8;
    const offset = (vertical ? e.clientY - rect.top : e.clientX - rect.left) - 4;
    // Lens centered under the finger, as a float index.
    return clamp(offset / (size / n) - 0.5, 0, n - 1);
  }

  _onPointerDown(e) {
    if (this._editMode || this._isDisabled() || e.button > 0 || !this._options.length) return;
    const index = Math.round(this._posFromEvent(e));
    const current = this._currentIndex();
    this._els.track.setPointerCapture?.(e.pointerId);
    this._press = {
      x: e.clientX,
      y: e.clientY,
      index,
      sliding: false,
      held: false,
      holdTimer: setTimeout(() => this._onHold(), HOLD_TIME),
    };
    // A press only gives feedback; the lens glides over on release (or follows a slide).
    this._els.opts[index]?.classList.add("pressing");
    if (index === current) this._els.track.classList.add("pressed");
  }

  _onPointerMove(e) {
    const p = this._press;
    if (!p || p.held) return;
    if (!p.sliding && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_SLOP) {
      p.sliding = true;
      clearTimeout(p.holdTimer);
      this._els.opts.forEach((el) => el.classList.remove("pressing"));
      // The lens swells and catches up with the finger, then follows it exactly.
      this._els.track.classList.add("pressed");
      p.catchUp = setTimeout(() => this._press === p && this._els.track.classList.add("sliding"), 160);
    }
    if (!p.sliding) return;
    const pos = this._posFromEvent(e);
    const index = Math.round(pos);
    if (index !== p.index) {
      p.index = index;
      this._fireHaptic("selection"); // a tick per option passed
    }
    this._render(index, pos);
  }

  _onPointerUp(e) {
    const p = this._press;
    if (!p) return;
    clearTimeout(p.holdTimer);
    clearTimeout(p.catchUp);
    this._press = null;
    this._els.track.releasePointerCapture?.(e.pointerId);
    this._els.track.classList.remove("pressed", "sliding");
    this._els.opts.forEach((el) => el.classList.remove("pressing"));
    if (p.held || e.type !== "pointerup") {
      // Held for more-info, or the browser took the gesture over (page scroll): change nothing.
      this._render();
      return;
    }
    const index = p.sliding ? Math.round(this._posFromEvent(e)) : p.index;
    this._choose(index);
  }

  _onHold() {
    const p = this._press;
    if (!p || p.sliding) return;
    p.held = true;
    this._els.track.classList.remove("pressed");
    this._els.opts.forEach((el) => el.classList.remove("pressing"));
    this._render();
    this._fireHaptic("medium");
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: this._config.entity } })
    );
  }

  _onKeyDown(e) {
    if (this._editMode || this._isDisabled() || !this._options.length) return;
    const n = this._options.length;
    const cur = this._currentIndex();
    const next = {
      ArrowRight: cur + 1,
      ArrowDown: cur + 1,
      ArrowLeft: cur - 1,
      ArrowUp: cur - 1,
      Home: 0,
      End: n - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    this._choose(clamp(next < 0 && cur < 0 ? 0 : next, 0, n - 1));
  }

  _choose(index) {
    const opt = this._options[index];
    if (!opt || !this._hass) return;
    this._render(index, index);
    const current = this._stateObj()?.state;
    // Choosing the active option again runs its action again (e.g. re-applies the scene),
    // but doesn't re-select a plain option.
    if (opt.option === current && !opt.tap_action) {
      this._clearPending();
      return;
    }
    this._pending = opt.option;
    clearTimeout(this._pendingTimer);
    this._pendingTimer = setTimeout(() => {
      this._clearPending();
      if (!this._press) this._render();
    }, PENDING_TIMEOUT);
    this._fireHaptic("selection");
    this._run(opt).catch((err) => {
      console.error("dropdown-slider-card: action failed", err);
      this._clearPending();
      if (!this._press) this._render();
    });
  }

  async _run(opt) {
    const a = opt.tap_action;
    if (!a || a.action === "none" || a.action === undefined) {
      const domain = this._config.entity.split(".")[0];
      return this._hass.callService(domain, "select_option", { entity_id: this._config.entity, option: opt.option });
    }
    if (["perform-action", "call-service"].includes(a.action)) {
      const action = a.perform_action ?? a.service;
      if (!action || !action.includes(".")) throw new Error(`Invalid action: ${action}`);
      const [domain, service] = action.split(".", 2);
      return this._hass.callService(domain, service, a.data ?? a.service_data ?? {}, a.target);
    }
    if (a.action === "more-info") {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId: a.entity ?? this._config.entity },
        })
      );
      this._clearPending();
      return;
    }
    if (a.action === "navigate" && a.navigation_path) {
      history.pushState(null, "", a.navigation_path);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      this._clearPending();
      return;
    }
    throw new Error(`Unsupported action: ${a.action}`);
  }

  _clearPending() {
    this._pending = null;
    clearTimeout(this._pendingTimer);
    this._pendingTimer = null;
  }

  _fireHaptic(type) {
    if (this._hass?.vibrate === false) return; // Profile → Vibrate is off
    window.dispatchEvent(new CustomEvent("haptic", { detail: type }));
  }
}

// ---------- Visual editor ----------

const EDITOR_STYLE = `
  .hint { color: var(--secondary-text-color); font-size: 13px; line-height: 18px; margin: 4px 0 8px; }
  h3 { font-size: 16px; font-weight: 500; margin: 24px 0 0; }
  .list {
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.25));
    border-radius: 12px;
    overflow: hidden;
  }
  .opt + .opt { border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.25)); }
  .row {
    display: flex; align-items: center; gap: 4px;
    min-height: 52px; padding: 0 4px 0 12px;
  }
  .chip {
    flex: none; width: 32px; height: 32px; margin-right: 8px;
    display: flex; align-items: center; justify-content: center;
    border-radius: var(--ha-tile-icon-border-radius, 50%);
    color: var(--ed-color, var(--primary-color));
    background: color-mix(in srgb, var(--ed-color, var(--primary-color)) 20%, transparent);
    --mdc-icon-size: 18px;
    font-size: 12px; font-weight: 600;
  }
  .text { flex: 1; min-width: 0; cursor: pointer; }
  .label { font-size: 14px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub.warn { color: var(--warning-color, #ff9800); }
  .opt.hidden .chip, .opt.hidden .text { opacity: 0.45; }
  .row button {
    flex: none; display: flex; align-items: center; justify-content: center;
    width: 36px; height: 36px; padding: 0; border: none; border-radius: 50%;
    background: none; color: var(--secondary-text-color); cursor: pointer;
    --mdc-icon-size: 20px;
  }
  .row button:hover { background: rgba(127, 127, 127, 0.15); color: var(--primary-text-color); }
  .row button[disabled] { opacity: 0.25; cursor: default; background: none; }
  .row button.on { color: var(--primary-text-color); }
  .details { display: none; padding: 4px 12px 12px 52px; }
  .opt.open .details { display: block; }
  .opt.open .expand ha-icon { transform: rotate(180deg); }
  .expand ha-icon { transition: transform 150ms ease; }
`;

const MAIN_SCHEMA = [
  { name: "entity", required: true, selector: { entity: { domain: DOMAINS } } },
  {
    type: "grid",
    name: "",
    schema: [
      {
        name: "orientation",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "horizontal", label: "Horizontal" },
              { value: "vertical", label: "Vertical" },
              { value: "auto", label: "Automatic (by card shape)" },
            ],
          },
        },
      },
      { name: "color", selector: { ui_color: {} } },
    ],
  },
  { name: "show_labels", selector: { boolean: {} } },
];

const OPTION_SCHEMA = [
  {
    type: "grid",
    name: "",
    schema: [
      { name: "label", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ],
  },
  { name: "color", selector: { ui_color: {} } },
];

const LABELS = {
  entity: "Entity (input_select or select)",
  orientation: "Orientation",
  color: "Color (optional)",
  show_labels: "Show labels",
  label: "Label",
  icon: "Icon",
};

// The options list: every option of the entity, one compact row each (chip preview, label,
// move up/down, show/hide, expand for label, icon and color). New options of the entity
// appear by themselves, shown. Writes `options:` with every row in order; hidden rows get
// `hidden: true`. Options the entity no longer has are marked and can be removed.
// Actions (tap_action) stay YAML-only but are kept.
class DropdownSliderCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = null;
    this._hass = null;
    this._structure = null;
    this._open = new Set(); // expanded rows, by option
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  _entityOptions() {
    return (this._hass?.states[this._config.entity]?.attributes?.options ?? []).map(String);
  }

  // All rows in order: configured ones first (as in the config), then the entity's options
  // the config doesn't mention, each with shown / missing flags.
  _rows() {
    const entityOptions = this._entityOptions();
    const known = new Set(entityOptions);
    const configured = Array.isArray(this._config.options)
      ? this._config.options
          .map((o) => (typeof o === "string" || typeof o === "number" ? { option: String(o) } : { ...o }))
          .filter((o) => o && o.option !== undefined && o.option !== null && o.option !== "")
          .map((o) => ({ ...o, option: String(o.option) }))
      : null;
    const shown = new Set(shownOptions(configured, entityOptions).map((o) => o.option));
    const rows = (configured ?? []).map(({ hidden, ...o }) => ({
      ...o,
      shown: shown.has(o.option),
      missing: entityOptions.length > 0 && !known.has(o.option),
    }));
    const mentioned = new Set(rows.map((r) => r.option));
    entityOptions
      .filter((o) => !mentioned.has(o))
      .forEach((option) => rows.push({ option, shown: shown.has(option), missing: false }));
    return rows;
  }

  _render() {
    if (!this._config || !this._hass) return;
    this._rowsCache = this._rows();
    const rows = this._rowsCache;
    const structure = JSON.stringify([
      this._config.entity,
      rows.map((r) => [r.option, r.shown, r.missing, r.label, r.icon, r.color]),
      [...this._open],
    ]);
    // Rebuild only when the list itself changes; typing only updates values (keeps focus).
    const typing = this._typing;
    this._typing = false;
    if (structure !== this._structure && !typing) {
      this._structure = structure;
      this._build();
    } else if (typing) {
      this._structure = structure;
      this._updateRowHeads();
    }
    this._main.hass = this._hass;
    this._main.data = { orientation: "horizontal", show_labels: true, ...this._config };
    this._forms.forEach((form, option) => {
      const r = rows.find((x) => x.option === option);
      if (!r) return;
      form.hass = this._hass;
      form.data = { label: r.label ?? "", icon: r.icon ?? "", color: r.color ?? "" };
    });
  }

  _build() {
    const root = this.shadowRoot;
    root.innerHTML = `<style>${EDITOR_STYLE}</style><div class="main"></div><div class="options"></div>`;
    const main = document.createElement("ha-form");
    main.schema = MAIN_SCHEMA;
    main.computeLabel = (s) => LABELS[s.name];
    main.computeHelper = (s) => (s.name === "color" ? "Default: the theme's slider color." : undefined);
    main.addEventListener("value-changed", (e) => {
      e.stopPropagation();
      const value = { ...e.detail.value };
      if (value.entity !== this._config.entity) delete value.options; // new entity: start fresh
      this._emit(value);
    });
    root.querySelector(".main").appendChild(main);
    this._main = main;

    const box = root.querySelector(".options");
    this._forms = new Map();
    this._heads = new Map();
    const rows = this._rowsCache;
    if (!rows.length) {
      box.innerHTML = `<h3>Options</h3><div class="hint">Choose an entity to set up its options.</div>`;
      return;
    }
    box.innerHTML = `
      <h3>Options</h3>
      <div class="hint">Every option of the entity, in the card's order. New options appear by
        themselves. Use the eye to hide one, the arrow on the right for label, icon and color.</div>
      <div class="list"></div>`;
    const list = box.querySelector(".list");
    rows.forEach((r, i) => {
      const el = document.createElement("div");
      const open = this._open.has(r.option);
      el.className = `opt${r.shown ? "" : " hidden"}${open ? " open" : ""}`;
      el.innerHTML = `
        <div class="row">
          <div class="chip"></div>
          <div class="text">
            <div class="label"></div>
            <div class="sub"></div>
          </div>
          <button class="up" title="Move up"${i === 0 ? " disabled" : ""}><ha-icon icon="mdi:arrow-up"></ha-icon></button>
          <button class="down" title="Move down"${i === rows.length - 1 ? " disabled" : ""}><ha-icon icon="mdi:arrow-down"></ha-icon></button>
          ${
            r.missing
              ? `<button class="remove" title="Remove (no longer an option of the entity)"><ha-icon icon="mdi:delete-outline"></ha-icon></button>`
              : `<button class="eye${r.shown ? " on" : ""}" title="${r.shown ? "Hide" : "Show"}"><ha-icon icon="${r.shown ? "mdi:eye" : "mdi:eye-off"}"></ha-icon></button>`
          }
          <button class="expand" title="Label, icon, color"><ha-icon icon="mdi:chevron-down"></ha-icon></button>
        </div>
        <div class="details"></div>`;
      el.querySelectorAll("ha-icon").forEach((ic) => (ic.icon = ic.getAttribute("icon")));
      el.querySelector(".up").addEventListener("click", () => this._move(i, -1));
      el.querySelector(".down").addEventListener("click", () => this._move(i, 1));
      el.querySelector(".eye")?.addEventListener("click", () => this._toggle(i));
      el.querySelector(".remove")?.addEventListener("click", () => this._remove(i));
      const toggleOpen = () => {
        if (this._open.has(r.option)) this._open.delete(r.option);
        else this._open.add(r.option);
        this._render();
      };
      el.querySelector(".expand").addEventListener("click", toggleOpen);
      el.querySelector(".text").addEventListener("click", toggleOpen);
      if (open) {
        const form = document.createElement("ha-form");
        form.schema = OPTION_SCHEMA;
        form.computeLabel = (s) => LABELS[s.name];
        form.addEventListener("value-changed", (e) => {
          e.stopPropagation();
          this._changeOption(r.option, e.detail.value);
        });
        el.querySelector(".details").appendChild(form);
        this._forms.set(r.option, form);
      }
      list.appendChild(el);
      this._heads.set(r.option, el);
    });
    this._updateRowHeads();
  }

  // Chip preview, label and subtitle of each row.
  _updateRowHeads() {
    for (const r of this._rowsCache) {
      const el = this._heads?.get(r.option);
      if (!el) continue;
      const chip = el.querySelector(".chip");
      const color = r.color ? cssColor(r.color) : this._config.color ? cssColor(this._config.color) : "";
      if (color) chip.style.setProperty("--ed-color", color);
      else chip.style.removeProperty("--ed-color");
      if (r.icon) {
        if (chip.firstElementChild?.tagName !== "HA-ICON") chip.innerHTML = "<ha-icon></ha-icon>";
        chip.firstElementChild.icon = r.icon;
      } else {
        chip.textContent = r.option.slice(0, 3);
      }
      el.querySelector(".label").textContent = r.label || r.option;
      const sub = el.querySelector(".sub");
      sub.classList.toggle("warn", r.missing);
      sub.textContent = r.missing
        ? `${r.option} · no longer an option of the entity`
        : `${r.label && r.label !== r.option ? `${r.option} · ` : ""}${r.shown ? "shown" : "hidden"}`;
    }
  }

  _writeOptions(rows) {
    const options = rows.map(({ shown, missing, ...o }) => {
      for (const k of ["label", "icon", "color"]) if (o[k] === "" || o[k] === undefined) delete o[k];
      if (!shown && !missing) o.hidden = true;
      return o;
    });
    this._emit({ ...this._config, options });
  }

  _move(i, dir) {
    const rows = this._rows();
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    this._writeOptions(rows);
  }

  _toggle(i) {
    const rows = this._rows();
    rows[i].shown = !rows[i].shown;
    this._writeOptions(rows);
  }

  _remove(i) {
    const rows = this._rows();
    this._open.delete(rows[i].option);
    rows.splice(i, 1);
    this._writeOptions(rows);
  }

  _changeOption(option, value) {
    const rows = this._rows();
    const i = rows.findIndex((r) => r.option === option);
    if (i < 0) return;
    rows[i] = { ...rows[i], label: value.label, icon: value.icon, color: value.color };
    this._typing = true;
    this._writeOptions(rows);
  }

  _emit(config) {
    for (const k of ["color", "orientation"]) if (config[k] === "" || config[k] === undefined) delete config[k];
    if (config.show_labels === true) delete config.show_labels;
    this._config = config;
    this._render();
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

if (!customElements.get("dropdown-slider-card-editor")) {
  customElements.define("dropdown-slider-card-editor", DropdownSliderCardEditor);
}

if (!customElements.get("dropdown-slider-card")) {
  customElements.define("dropdown-slider-card", DropdownSliderCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "dropdown-slider-card",
    name: "Dropdown Slider Card",
    description: "Options of an input_select or select in a row, like the iOS tab bar. Tap or slide to choose.",
    preview: true,
    documentationURL: "https://github.com/MatthiasWunsch/ha-dropdown-slider",
  });
  console.info(`%c DROPDOWN-SLIDER-CARD %c ${VERSION} `, "color:#fff;background:#03a9f4;font-weight:700", "");
}
