# Dropdown Slider Card

Picks one option of an `input_select` or `select` in Home Assistant. The options sit in a
row as one element, like the iOS 26 tab bar: a glass pill with a highlight (the "lens") on
the active option.

- Tap an option to choose it. Or press and slide the lens across the row: it swells a
  little, follows your finger, snaps to the nearest option and chooses it on release.
  Sliding off vertically scrolls the page instead and changes nothing.
- Each option can run its own action (e.g. turn on a scene). Without one, the card calls
  `input_select.select_option` / `select.select_option`.
- The lens shows the entity's current option. If the entity is on an option the card
  doesn't show, no option is highlighted.
- Icons: per option, or taken from the scene its action turns on. Labels below the icons
  (`show_labels: false` hides them).
- Theme colors: active uses the theme's slider color (`--slider-color`, HA default: primary),
  or `color`, or a per-option `color`. Fonts and easing follow the theme (Refine's `--rf-*`
  tokens when present). The pill shape can be changed with `--dropdown-slider-radius`
  and `--dropdown-slider-lens-radius` (e.g. via card-mod).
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
options:                   # optional, default: all options of the entity, in its order
  - option: III            # the entity's option this segment stands for
    label: Hell            # optional, default: the option
    icon: mdi:lamps        # optional, default: icon of the scene the action turns on
    tap_action:            # optional, default: select the option on the entity
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.iii_hell
      data:
        transition: 1
  - option: II
    label: Ambiente
    tap_action:
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.ii_ambiente
      data:
        transition: 1
  - option: I
    label: Kerzen
    tap_action:
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.i_kerzenschein
      data:
        transition: 1
  - option: "0"
    label: Aus
    color: blue-grey       # optional, overrides color for this option
    tap_action:
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.oben_und_aussen_aus
      data:
        transition: 1
```

Options can also be plain strings (`- "0"`). `tap_action` supports `perform-action`
(also the older `call-service`), `more-info` and `navigate`. All settings are also in
the visual editor.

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
