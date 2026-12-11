// ToggleButton colors per style, shared by MToggleButton and MButtonGroup (whose items are ToggleButtons in
// Compose). FilledButtonTokens/TonalButtonTokens/ElevatedButtonTokens/OutlinedButtonTokens: unchecked containers
// are neutral (SurfaceContainer / SecondaryContainer / SurfaceContainerLow / transparent-with-border), NOT the tone
// the checked state uses: the filled variant's unchecked token is SurfaceContainer, not a tonal color. Checked
// outlined is the odd one out: it fills solid with InverseSurface/InverseOnSurface, not Primary.

export type ToggleVariant = 'filled' | 'tonal' | 'outlined' | 'elevated'

// Not M3: there is no text toggle button (TextButtonTokens has no Unselected*/Selected* tokens), so a text style
// in a selection group (MButtonGroup) is our extension. Unchecked is TextButtonTokens' look (no container, Primary
// label); checked takes the selected-button color M3 uses where containerless buttons get selected
// (StandardToolbarTokens.SelectedButtonContainerColor: SecondaryContainer / OnSecondaryContainer).
export type ButtonStyleVariant = ToggleVariant | 'text'

export function toggleColorClasses(variant: ButtonStyleVariant, checked: boolean): string {
  switch (variant) {
    case 'text':
      return checked ? 'bg-secondary-container text-on-secondary-container' : 'bg-transparent text-primary'
    case 'tonal':
      return checked ? 'bg-secondary text-on-secondary' : 'bg-secondary-container text-on-secondary-container'
    case 'elevated':
      return checked
        ? 'bg-primary text-on-primary shadow-elevation-1 enabled:hover:shadow-elevation-2'
        : 'bg-surface-container-low text-primary shadow-elevation-1 enabled:hover:shadow-elevation-2'
    case 'outlined':
      return checked ? 'bg-inverse-surface text-inverse-on-surface' : 'border border-outline-variant text-on-surface-variant'
    default:
      return checked ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'
  }
}

// DisabledContainerOpacity = 0.1 across every variant's tokens, content OnSurface at 38%. OutlinedButtonTokens has
// no container when unchecked (border-only), so its disabled treatment dims the border instead, as MButton's
// outlined variant does.
export function toggleDisabledClasses(variant: ButtonStyleVariant, checked: boolean): string {
  const container = variant === 'outlined' && !checked
    ? 'disabled:border-outline-variant/10'
    : variant === 'text' && !checked ? '' : 'disabled:bg-on-surface/10'
  return `${container} disabled:text-on-surface/38 disabled:shadow-none disabled:cursor-not-allowed`
}

// Plain (non-toggle) button colors per style, as MButton's: MButtonGroup's action items (Compose's
// ButtonGroupScope.clickableItem draws a Button, which is filled; the other styles follow the group's buttonVariant).
// Filled/Tonal/Elevated/OutlinedButtonTokens and TextButtonTokens container + label colors.
export function buttonColorClasses(variant: ButtonStyleVariant): string {
  switch (variant) {
    case 'text':
      return 'bg-transparent text-primary'
    case 'tonal':
      return 'bg-secondary-container text-on-secondary-container'
    case 'elevated':
      return 'bg-surface-container-low text-primary shadow-elevation-1 enabled:hover:shadow-elevation-2'
    case 'outlined':
      return 'border border-outline-variant text-primary'
    default:
      return 'bg-primary text-on-primary'
  }
}
