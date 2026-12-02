---
version: alpha
name: Hyperslide3D
description: A sliding-block puzzle with the feel of a physical puzzle on a workbench.
colors:
  ground: "#181818"
  ink: "#F2F2F2"
  muted: "#B8B8B8"
  signal: "#DFDFDF"
  signalInk: "#1A1A1A"
  exitGlow: "#FFCF56"
typography:
  display:
    fontFamily: Space Grotesk Variable
    fontSize: 48px
    fontWeight: 680
    letterSpacing: -0.06em
  body:
    fontFamily: Inter Variable
    fontSize: 15px
    lineHeight: 1.52
rounded:
  sm: 5px
  md: 8px
spacing:
  sm: 8px
  md: 16px
  lg: 28px
components:
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signalInk}"
    rounded: "{rounded.sm}"
    padding: 10px 13px
---

## Overview

Hyperslide3D is a 4 × 4 × 4 spatial puzzle. The screen pairs a working area for the board with nearby controls, like a puzzle on a bench with its tools laid to one side.

## Colors

Charcoal surfaces distinguish the page from controls. Ink and muted support reading at small sizes. A light grey marks current controls and actions. The warmer target piece is identifiable against cooler or less saturated neighbors. The independent exit glow marks a destination and defaults to warm yellow.

Cube palettes change the piece materials and their swatches. Appearance presets can also set the interface and board backdrop. Each piece keeps its own shade as it moves, with a warm color reserved for the target. [Apple’s Color guidance](https://developer.apple.com/design/human-interface-guidelines/color) and [Dark Mode guidance](https://developer.apple.com/design/human-interface-guidelines/dark-mode)

- **Violet & Coral** uses ultramarine and lilac around a hot coral target.
- **Citrus & Pine** follows the user’s ivory, citrus orange, sand, and pine reference.
- **Prussian Ink** is the default. It adapts the contrast between deep indigo, saturated Prussian blue, and paper in Hokusai’s woodblock printing. A vermilion target supplies a distinct warm color. [The Met’s Great Wave analysis](https://www.metmuseum.org/it/essays/hokusai-great-wave)
- **Blueprint** pairs slate blue, sea green, and lilac blocks with an orange target. The matching appearance preset uses gold interface details and a drafting compass on dark paper.
- **Ochre & Olive** adapts the relationships among olive, ochre, and darker nested shapes in Albers’s color studies. A red target separates the moving goal from those earth tones. [MoMA’s Homage to the Square in Green Frame](https://www.moma.org/momaorg/shared/pdfs/docs/publication_pdf/3160/Paley_PREVIEW.pdf?1349376300=)
- **Celadon & Iron** draws its cooler blue-green and grey from ceramic glazes, with iron red reserved for the target. [Smithsonian National Museum of Asian Art’s celadon collection](https://asia.si.edu/whats-on/blog/posts/acquisition-four-chinese-celadon-ceramics/)
- **Cut Paper** puts matte blue, green, and magenta shapes against pale paper, inspired by Matisse’s gouache cut-outs. [MoMA’s cut-out exhibition](https://www.moma.org/interactives/exhibitions/2014/matisse/the-cut-outs.html)

Easy uses soft green, Medium uses amber, and Hard uses coral red on difficulty controls, primary actions, and active readouts. Very Hard appears in Levels with a muted rose accent. The vermilion target and the exit glow keep their own roles.

## Typography

Space Grotesk sets headings and numeric board readouts. Inter handles settings, controls, and longer text. Use a plain headline and a brief instruction where the game needs one.

## Layout

Play opens on a split workbench. The left side holds the solo difficulty and Quick Play controls, while the game renderer replays a legal solution on the right. Battle and Levels occupy ruled rows below. The preview pauses offscreen and shows a still board when reduced motion is enabled. Puzzle links open directly into the larger playfield. Settings pairs the same live board with ruled groups of controls. Lab and Levels use the same header, button shapes, and board surface. On narrow screens, the playfield and settings preview run above their controls.

The Lab keeps seed strategy and board settings beside the preview. Solver results use a mirrored depth chart where cyan represents starting-board arrangements and gold represents exit patterns. The map distinguishes entries found from entries expanded and marks the two depths that meet on the solution.

Battle keeps match wins and round results beside the playfield. The move counts and clock sit above the board in portrait layouts. The 3–2–1–Go cue and round result use a single centered plate. Short entrance animations introduce each board and acknowledge the result. Reduced motion switches cues immediately and leaves the timing unchanged.

## Elevation & Depth

A single key light casts shadows between blocks and onto the floor within the 3D scene. A neutral fill follows the view and lifts shaded faces on dark board backgrounds. The 2D controls use flat surfaces and share the board’s stage framing. An overlay can use a small neutral shadow where it sits above the playfield. [Three.js shadow mapping manual](https://threejs.org/manual/pages/shadows.html)

## Shapes and components

Use 5 px corners for controls and 8 px for stage edges and dialogs. A block-built H anchors the shared wordmark. Navigation pairs icons with text, with an underline marking the current page. The stage defaults to graphite with dots. The player can also choose a black or paper background and a plain, graph paper, or ruled pattern.

Selecting a block lifts the brightness of its material. Locate and hints can reveal a blocked piece by fading foreground pieces. An outlined landing preview identifies a destination during an active drag. The block picker and axis buttons are available under Keyboard controls.

## UI audit

| Severity and ID | Evidence | Resolution |
| --- | --- | --- |
| P0, C1 | Code and render showed a diagonal gradient behind the wordmark. | Use the block-built H and wordmark directly against the page. |
| P1, C2 and SD9 | Code detected violet buttons and the slate ground as defaults. | Use neutral surfaces and reserve palette colors for the blocks. |
| P1, K2 and K6 | The game, settings, and navigation repeated rounded containers and a badged logo. | Use rules to divide controls, a plain mark, and a restrained stage border. |
| P1, SD5 | Game and settings headings ended in separate accented marks. | Set each heading as a single line of type or wrap it naturally. |
| P2, C5 | Colored 2D box shadows drew attention away from the puzzle. | Apply real shadows within the board and neutral shadows to overlays. |
| P2, SD4d | Readouts used strings of middle-dot separators. | Give readouts short labels or write them as sentences. |
| P2, L10 | A dotted background was applied to every board. | Default to the player’s reference and offer alternate patterns in Settings. |
