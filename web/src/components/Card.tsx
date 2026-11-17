import type { HTMLAttributes, ReactNode } from 'react'

type CardProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode
  as?: 'article' | 'section' | 'div'
}

export function Card({ children, as = 'article', className = '', ...props }: CardProps) {
  const Component = as
  return (
    <Component className={`ui-card ${className}`.trim()} {...props}>
      {children}
    </Component>
  )
}
