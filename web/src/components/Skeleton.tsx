type SkeletonProps = {
  width?: string
  height?: string
  className?: string
}

export function Skeleton({ width, height, className = '' }: SkeletonProps) {
  return (
    <span
      className={`ui-skeleton ${className}`.trim()}
      style={{ width, height }}
      aria-hidden="true"
    />
  )
}
