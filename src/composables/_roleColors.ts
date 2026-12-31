// A color role's surface with its content color, as literal classes so Tailwind sees each one

export type RoleColor = 'primary' | 'secondary' | 'tertiary' | 'error' | 'success' | 'warning' | 'info'

/** The role's tonal container */
export const ROLE_TONAL: Record<RoleColor, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  error: 'bg-error-container text-on-error-container',
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  info: 'bg-info-container text-on-info-container',
}
/** The role color itself */
export const ROLE_FILLED: Record<RoleColor, string> = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary text-on-secondary',
  tertiary: 'bg-tertiary text-on-tertiary',
  error: 'bg-error text-on-error',
  success: 'bg-success text-on-success',
  warning: 'bg-warning text-on-warning',
  info: 'bg-info text-on-info',
}
