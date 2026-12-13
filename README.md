# Dropdown Slider Card

Picks one option of an `input_select` or `select` in Home Assistant. The options sit in a
row as one element, like the iOS 26 tab bar. The active option is highlighted (the "lens")
the way the theme shows an active icon chip on tiles.

- Tap an option to choose it: it dips briefly and the lens glides over to it. Or press and slide the lens across the row: it swells a
  little, follows your finger, snaps to the nearest option and chooses it on release.
  Sliding off vertically scrolls the page instead and changes nothing.
- Each option can run its own action (e.g. turn on a scene). Without one, the card calls
  `input_select.select_option` / `select.select_option`.
- The lens shows the entity's current option. If the entity is on an option the card
  doesn't show, no option is highlighted.
- Icons: per option, or taken from the scene its action turns on. Labels below the icons
  (`show_labels: false` hides them).
- Fits HA's default themes and Interior Refine / Atelier (light and dark): background,
  border, shadow and corner radius are the theme's card styles. The lens looks like the
  theme's active tile icon chip: the color at 20 % with a colored icon (HA default, round),
  or filled with the theme's on-state glyph color (Interior themes, `--rf-on-state`,
  shaped by `--ha-tile-icon-border-radius`).
- Theme colors: active uses the theme's slider color (`--slider-color`, HA default: primary),
  or `color`, or a per-option `color`. Fonts and easing follow the theme (Refine's `--rf-*`
  tokens when present). For an iOS-style pill set `--dropdown-slider-radius: 999px`
  (e.g. via card-mod); `--dropdown-slider-lens-radius` sets the lens on its own.
- Horizontal and 1 row × 12 columns by default in a sections view, resizable.
  `orientation: vertical` (6 rows × 3 columns) or `auto` (by card shape) also work.
- Hold an option (without sliding) to open the entity's more-info dialog.
- Haptics (Companion App only): a tick for each option passed while sliding and when an
  option is chosen. Off when Profile → Vibrate is off.
- Keyboard: arrow keys move and choose, Home/End jump to the ends.

![Preview in Refine Atelier](docs/preview.png)

## Configuration

```yaml
type: custom:dropdown-slider-card
entity: input_select.wohnkuche_szene
color: amber               # optional: theme color name or any CSS color
orientation: horizontal    # optional: horizontal | vertical | auto
show_labels: true          # optional, default true
options:                   # optional, default: the entity's options in its order (the first 6)
  - option: III            # the entity's option this segment stands for
    label: Hell            # optional, default: the option
    icon: mdi:lamps        # optional
  - option: II
    label: Ambiente
    icon: mdi:lamps-outline
  - option: I
    label: Kerzen
    icon: mdi:candle
  - option: "0"
    label: Aus
    icon: mdi:lightbulb-off-outline
    color: blue-grey       # optional, overrides color for this option: a theme color name,
                           # any CSS color (#e07a5f) or [r, g, b]
  - option: IIII
    hidden: true           # not on the card
  - option: Kino
    hidden: true
```

`options` sets the order and the look of each option. Options of the entity that the list
doesn't mention (e.g. added to the input_select later) are shown at the end automatically.
To hide one, list it with `hidden: true`:

```yaml
  - option: Kino
    hidden: true
```

Without `options:`, the card shows the entity's first 6 options. Options can also be plain
strings (`- "0"`). Listed options the entity no longer has are left out.

Choosing an option calls `select_option` on the entity. To run something else instead,
give the option a `tap_action` (`perform-action`, also the older `call-service`,
`more-info` or `navigate`); its icon then defaults to the icon of the scene it turns on:

```yaml
  - option: III
    label: Hell
    tap_action:
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.iii_hell
      data:
        transition: 1
```

All settings are also in the visual editor: it lists every option of the entity as a
compact row with a preview of its chip, up/down to reorder, an eye to show or hide it, and
an arrow that opens label, icon and color. Options the entity no longer has are marked and
can be removed. Actions
(`tap_action`) are YAML-only, but the editor keeps them.

In dashboard edit mode the card doesn't react to taps or drags, so the dashboard's own
edit overlay (pencil, ⋮ menu, moving the card) works as for any other card.

After a choice the card keeps showing it for up to 4 s while Home Assistant catches up.
If the action doesn't change the entity (e.g. the automation that sets the scene's option
doesn't run), the lens returns to the entity's real option after that.

## Files
- `www/dropdown-slider-card.js` – the card (plain web component, no build step)
- `deploy.sh` – brings the card into the production instance (see below)
- `scripts/update_resource.py` – used by `deploy.sh` to update the dashboard resource
- `dev/preview.html` – preview with fake entities, no Home Assistant needed

## Preview
```bash
python3 -m http.server 8000
# http://localhost:8000/dev/preview.html   (?theme=atelier or ?theme=atelier-day for Refine Atelier)
```
Service calls are logged below the cards.

## Production

### One-time setup
Prerequisite: the **Advanced SSH & Web Terminal** add-on (ships with `git` and `python3`).

1. **Clone the repo.** If it's private, the instance needs a read-only deploy key
   (a separate one, since GitHub deploy keys are per repo):
   ```bash
   ssh-keygen -t ed25519 -N "" -f /config/.ssh/dropdown_slider_deploy
   cat /config/.ssh/dropdown_slider_deploy.pub
   ```
   Add the printed key on GitHub under Repo → Settings → Deploy keys (read-only). Then:
   ```bash
   cd /config
   GIT_SSH_COMMAND="ssh -i /config/.ssh/dropdown_slider_deploy" git clone git@github.com:MatthiasWunsch/ha-dropdown-slider.git
   git -C ha-dropdown-slider config core.sshCommand "ssh -i /config/.ssh/dropdown_slider_deploy"
   ```
2. **First deployment:** `cd /config/ha-dropdown-slider && ./deploy.sh`
   This also adds the dashboard resource `/local/dropdown-slider-card.js?v=<commit>`
   (Settings → Dashboards → ⋮ → Resources). No restart needed.
3. Reload the browser, then add the card: Edit dashboard → Add card → “Dropdown Slider”.

### Updates
```bash
cd /config/ha-dropdown-slider && ./deploy.sh
```
The script pulls, copies the card to `/config/www/`, and points the resource at the new
commit (`?v=<commit>`), so browsers fetch the new file. Then reload the browser
(Companion App: reload frontend).

If the resource can't be updated automatically (no `python3`, no Supervisor token, or
dashboards in YAML mode), the script prints the URL to set by hand.
