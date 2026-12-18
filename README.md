# Dropdown Slider Card

Pick an option of an `input_select` or `select` in Home Assistant: the options sit in a row, and a highlight slides to the one you choose.

[![Open in the Home Assistant Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=MatthiasWunsch&repository=ha-dropdown-slider&category=plugin)

<img src="https://raw.githubusercontent.com/MatthiasWunsch/ha-dropdown-slider/main/docs/preview-light.png" alt="Dropdown Slider Card, light mode" width="49%"> <img src="https://raw.githubusercontent.com/MatthiasWunsch/ha-dropdown-slider/main/docs/preview-dark.png" alt="Dropdown Slider Card, dark mode" width="49%">

## Features

- **All options at a glance.** The options sit side by side in one card, like a tab bar. The active one is highlighted.
- **Tap or slide.** Tap an option and the highlight glides over to it. Or press and slide the highlight across the row: it snaps to the nearest option and chooses it on release. Sliding up or down scrolls the page and changes nothing.
- **Your options, your look.** Choose which options to show, in which order, with a label, an icon and a color each.
- **New options show up by themselves.** Options added to the entity later appear at the end. Hide any option with `hidden: true`.
- **Actions per option.** An option can run its own action, for example turn on a scene. Without one, the card selects the option.
- **Fits your theme.** Background, border, corner radius and colors come from your theme. The highlight looks like the active icon chip on tiles.
- **More info on hold.** Hold an option to open the entity's more-info dialog.
- **Haptics** in the Companion App: a light tick for each option you pass while sliding.
- **Keyboard:** arrow keys, Home/End.
- **Visual editor:** set everything without YAML, including the list of options.
- Horizontal by default (1 row × 12 columns in a sections view), vertical, or automatic by card shape.

## Installation

### Marketplace (recommended)

1. Click the button above, or open **Marketplace** in Home Assistant and search for **Dropdown Slider Card**.
2. Click **Install**. The dashboard resource is added for you.
3. Reload the browser, or restart the Companion App.

### Manual

1. Download `dropdown-slider-card.js` from the [latest release](https://github.com/MatthiasWunsch/ha-dropdown-slider/releases/latest).
2. Copy it to `/config/www/`.
3. Add the resource under **Settings → Dashboards → ⋮ → Resources**: URL `/local/dropdown-slider-card.js`, type **JavaScript module**.
4. Reload the browser.

## Usage

Edit a dashboard → **Add card** → **Dropdown Slider Card**. Or in YAML:

```yaml
type: custom:dropdown-slider-card
entity: input_select.living_room_scene
```

| Option | Default | Description |
|---|---|---|
| `entity` | – | **Required.** An `input_select` or `select` entity. |
| `options` | the entity's first 6 options | Which options to show, in which order, and how. See below. |
| `show_labels` | `true` | Show the label below each icon. |
| `orientation` | `horizontal` | `horizontal`, `vertical` or `auto`. |
| `color` | `primary` | Active color: a theme color name or any CSS color. |

### Options

```yaml
type: custom:dropdown-slider-card
entity: input_select.living_room_scene
color: amber
options:
  - option: Bright           # the entity's option
    icon: mdi:lamps          # optional
  - option: Relax
    icon: mdi:lamps-outline
  - option: Candles
    label: Cozy              # optional, default: the option
    icon: mdi:candle
  - option: "Off"
    icon: mdi:lightbulb-off-outline
    color: blue-grey         # optional: a theme color name, any CSS color or [r, g, b]
  - option: Movie
    hidden: true             # not on the card
```

| Key | Description |
|---|---|
| `option` | **Required.** The entity's option this button stands for. |
| `label` | Text below the icon. Default: the option. |
| `icon` | Icon. Default: none, or the icon of the scene its `tap_action` turns on. |
| `color` | Active color for this option. Overrides the card's `color`. |
| `hidden` | `true` leaves the option off the card. |
| `tap_action` | What a tap or slide to this option does (`perform-action`, `more-info`, `navigate`). Default: select the option. |

The list sets the order. Options of the entity that the list doesn't mention are shown at the end, so new options appear without editing the card. Listed options the entity no longer has are left out. Options can also be plain strings (`- Relax`).

Example of an option that turns on a scene instead of selecting the option:

```yaml
  - option: Bright
    tap_action:
      action: perform-action
      perform_action: scene.turn_on
      target:
        entity_id: scene.living_room_bright
```

The highlight always shows the entity's real option. After a choice the card keeps showing it for up to 4 s while Home Assistant catches up. If the entity is on an option the card doesn't show, nothing is highlighted. `unavailable` and `unknown` lock the card.

The visual editor lists every option of the entity: reorder, show or hide it, and set its label, icon and color. `tap_action` is YAML-only, but the editor keeps it.

## Theming

The card uses your theme's variables, so it needs no setup:

- Active: `--slider-color` (Home Assistant's default is the primary color), or `color`.
- Card background, border and radius: your theme's card settings.
- Highlight shape: `--ha-tile-icon-border-radius` (round by default).

A theme (or card-mod) can also fine-tune the card with these optional variables:

| Variable | Default | What it changes |
|---|---|---|
| `dropdown-slider-radius` | `--ha-card-border-radius` | Corner radius of the card. `999px` makes a pill. |
| `dropdown-slider-lens-radius` | `--ha-tile-icon-border-radius` | Corner radius of the highlight |
| `dropdown-slider-lens-icon-color` | not set | When set, the highlight is filled with the active color and its icon and label take this color. For themes that fill active icon chips. |
| `dropdown-slider-ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Easing of color changes |
| `dropdown-slider-duration` | `260ms` | Duration of color changes |

## Compatibility

- Home Assistant 2024.11 or later.
- Any `input_select` or `select` entity.

## Development

There is no build step. The card is a single plain web component in `dist/dropdown-slider-card.js`.

```bash
python3 -m http.server 8000
# open http://localhost:8000/dev/preview.html (add ?theme=dark for dark mode, ?filled for a filled highlight)
```

The preview runs the card against fake entities, without Home Assistant, and logs the service calls below the cards.

## How this card was made (AI use)

<!-- Starting point, rewrite in your own words. -->

This card was built together with an AI coding assistant (Claude by Anthropic). I described the behavior I wanted, the assistant wrote most of the code, and I reviewed it, tested it on my own Home Assistant and phone, and decided what shipped. Every change goes through me before it is released.

Contributions are welcome, AI-assisted ones included. If you use AI tools, please make sure you understand and have tested what you submit.

## License

[MIT](LICENSE)
