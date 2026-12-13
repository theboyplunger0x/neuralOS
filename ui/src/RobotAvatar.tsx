/** Flat vector identities: stable per member, independent of platform emoji fonts. */
const COLORS = ['#8b5cf6', '#147df5', '#13b887', '#ef458b', '#ed961e', '#0caeac', '#aa5ee8', '#ed6542']
const SHAPES = [
  'M15 13h34c8 0 12 5 12 13v22c0 9-5 13-13 13H16C7 61 3 56 3 47V27c0-9 4-14 12-14Z',
  'M21 16h25c11 0 17 8 16 20-1 15-9 24-25 24H20C7 60 2 52 3 39c1-14 7-23 18-23Z',
  'M15 14h34c8 0 12 5 12 14v22c0 8-5 12-13 12H16C7 62 3 57 3 48V28c0-9 4-14 12-14Z',
  'M32 21C21 7 4 13 3 28c-1 13 12 23 29 34 17-11 30-21 29-34-1-15-18-21-29-7Z',
  'M24 17c4-7 12-7 16 0l21 32c5 8 0 13-9 13H12c-9 0-13-6-8-13Z',
  'M26 15c4-4 9-4 13 0l20 19c5 5 5 10-1 15L40 62c-5 4-11 3-15-1L5 43c-5-5-3-11 2-15Z',
  'M31 13c11-5 23 1 24 12 0 5 0 8 4 13 9 11 0 24-13 23-6 0-10-3-16-2C14 63 1 55 4 40c1-6 5-9 7-15 3-9 10-12 20-12Z',
  'M28 13c3-2 6-2 9 0l21 12c3 2 4 4 4 7v16c0 4-2 6-5 8L37 65c-3 1-6 1-9-1L7 53c-3-2-4-4-4-8V30c0-4 2-6 5-8Z'
]
function identity(seed: string) {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return (hash >>> 0) % SHAPES.length
}
export function RobotAvatar({seed, coordinator = false}: {seed: string; coordinator?: boolean}) {
  const variant = coordinator ? 0 : identity(seed)
  const tilt = variant % 2 ? -12 : 10
  return <svg className="robot-avatar" viewBox="0 0 68 72" fill="none" aria-hidden="true">
    <g transform="translate(2 2)">
      <path d="M35 16 38 7" stroke={COLORS[variant]} strokeWidth="3.5" strokeLinecap="round"/>
      <circle cx="39" cy="5" r="3.5" fill={COLORS[variant]}/>
      <path d={SHAPES[variant]} fill={COLORS[variant]}/>
      <g transform={`rotate(${tilt} 32 37)`} fill="#fff">
        <rect x="22" y="30" width="6" height="14" rx="3"/>
        <rect x="36" y="30" width="6" height="14" rx="3"/>
      </g>
    </g>
  </svg>
}

export const REACTIONS = ['check','watch','like','spark','dismiss'] as const
const LEGACY: Record<string,string> = {'\u2705':'check','\u{1F440}':'watch','\u{1F44D}':'like','\u{1F525}':'spark','\u274C':'dismiss'}
export const reactionLabel = (value: string) => ({check:'Done',watch:'Watching',like:'Like',spark:'Great',dismiss:'No'}[LEGACY[value] ?? value] ?? 'Reaction')
export function ReactionIcon({value}: {value: string}) {
  const kind = LEGACY[value] ?? value
  const paths: Record<string,string> = {
    check:'m5 12 4 4L19 6',
    watch:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    like:'M8 10v10H4V10z M8 10l5-7c3 0 3 3 1 7h5c2 0 2 2 1 4l-2 6H8',
    spark:'m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6Z',
    dismiss:'m6 6 12 12 M18 6 6 18'
  }
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind] ?? paths.spark}/></svg>
}
