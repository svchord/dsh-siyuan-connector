/**
 * Type-only runtime type declarations for the browser modules the plugin resolves from DSH's shared module table.
 * The real implementations live in the Host application; only the surface this plugin uses is declared here.
 */
declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type {
    ButtonHTMLAttributes,
    ForwardRefExoticComponent,
    InputHTMLAttributes,
    ReactElement,
    ReactNode,
    RefAttributes,
  } from 'react'

  export type ButtonVariant = 'primary' | 'ghost' | 'outline' | 'toolbar'

  export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant
    size?: 'md' | 'sm'
    icon?: ReactNode
  }
  export const Button: ForwardRefExoticComponent<ButtonProps & RefAttributes<HTMLButtonElement>>

  export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
    icon?: ReactNode
  }
  export const Input: ForwardRefExoticComponent<InputProps & RefAttributes<HTMLInputElement>>

  export interface SegmentedControlOption<Value extends string> {
    value: Value
    label: string
    disabled?: boolean
    title?: string
  }
  export interface SegmentedControlProps<Value extends string> {
    id: string
    value: Value
    options: readonly SegmentedControlOption<Value>[]
    onChange: (next: Value) => void
    label: string
    disabled?: boolean
    className?: string
  }
  export function SegmentedControl<Value extends string>(props: SegmentedControlProps<Value>): ReactElement

  export interface CheckboxProps {
    checked: boolean
    onChange: (next: boolean) => void
    label: string
    disabled?: boolean
    title?: string
    className?: string
    modalAutofocus?: boolean
    indeterminate?: boolean
  }
  export function Checkbox(props: CheckboxProps): ReactElement

  export type TagTone = 'outline' | 'solid' | 'neutral' | 'quiet' | 'success' | 'info' | 'warning' | 'danger'
  export interface TagProps {
    tone?: TagTone
    className?: string
    children?: ReactNode
  }
  export function Tag(props: TagProps): ReactElement

  export interface IconProps {
    size?: number
    className?: string
  }
  export const IconLinkOutlineRegular: (props: IconProps) => ReactElement
  export const IconApiOutlineRegular: (props: IconProps) => ReactElement
  export const IconCordisPluginOutlineRegular: (props: IconProps) => ReactElement
  export const IconCheckCircleFillRegular: (props: IconProps) => ReactElement
  export const IconWarningTriangleOutlineRegular: (props: IconProps) => ReactElement
  export const IconRefreshOutlineRegular: (props: IconProps) => ReactElement
  export const IconLoadingOutlineRegular: (props: IconProps) => ReactElement
}