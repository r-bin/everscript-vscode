# Characters tab behaviour that encodes the animation rules

Part of the `animation-script` skill.

- Attacks play at the rounded facing (`facing`, `facingRounded`); the stage overlay says so.
- The Stamina selector maps to attack levels and shows the power factor.
- Palette precedence: viewer's choice (`paletteForced`) > script `palette` > weapon/form
  of the first owner > character > inferred (shared sprites, neighbouring sprites,
  nearest record). animate() loads no palette: an `ACTn_` id draws in the Dog's current one
  (its own Act 1 palette, or the selected form's, which `$8F:9471` writes to `+0x09`).
- List previews face south (8) and fall back to the fullest frame when the last is a wisp.
- Indices, not addresses, label things: a character `#id`, an animation `#n` = its place in the
  record catalogue (record order), a sprite `#n` = `spriteAddresses(rom)`, a chunk its place in the frame.
- The Animations tab's **All** plays any record on the selected character in its (weapon's) palette,
  thumbnails too, even where the game would never: that is the point. The seek bar runs in ticks.
- **Default** lists the record as stored: General = all 12 fields `+0x32..+0x48` (empty ones too),
  animate() = the compiler's ids. The Boy's weapon picker starts at Default (no weapon, own palette with
  green placeholders); a weapon (`$8F:81C9`) or Dog form (`$8F:9471`, slots 0-8) **overwrites**
  fields (`field` on each anim), never adds a second Idle; form slots 9-14 are their own group. A
  record shows once: later entries playing it fold into its tile ("+n", named in the tooltip). Stats: no `+0x2A` ("level"), a kaizo experiment, not vanilla.
- A played script palette (`scriptPalette`) becomes the stage's kept palette (`homePalette`, the game's
  `+0x75`) until Reset, another weapon or another character.
- The script listing (`scriptListing`) attaches `palette` (address + colours) and `projectile`
  (its animation record and palette) to those lines; the Script tab previews them beneath the
  command and explains `mode` bits. Keep that data server-side: the webview has no ROM.
