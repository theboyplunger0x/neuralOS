/** Stable color identities for network members. */
const COLORS = ['#8b5cf6', '#147df5', '#13b887', '#ef458b', '#ed961e', '#0caeac', '#aa5ee8', '#ed6542']
function identity(seed: string) {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return (hash >>> 0) % COLORS.length
}
export function RobotAvatar({seed, robot = false}: {seed: string; robot?: boolean}) {
  const variant = identity(seed)
  return <svg className="robot-avatar" viewBox="0 0 68 72" fill="none" aria-hidden="true">
    {robot ? <g>
      <path d="M34 17V10" stroke={COLORS[variant]} strokeWidth="3" strokeLinecap="round"/>
      <circle cx="34" cy="8" r="3" fill={COLORS[variant]}/>
      <rect x="10" y="19" width="48" height="39" rx="11" fill={COLORS[variant]}/>
      <path d="M6 32v13 M62 32v13" stroke={COLORS[variant]} strokeWidth="5" strokeLinecap="round"/>
      <circle cx="25" cy="35" r="4" fill="white"/>
      <circle cx="43" cy="35" r="4" fill="white"/>
      <path d="M27 47h14" stroke="white" strokeWidth="3" strokeLinecap="round"/>
    </g> : <circle cx="34" cy="36" r="26" fill={COLORS[variant]}/>}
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
