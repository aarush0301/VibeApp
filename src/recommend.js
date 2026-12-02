// Scores every upcoming plan for one user and returns the best few with a "why" label.

const WEIGHTS = { soon: 0.25, near: 0.20, friends: 0.20, interest: 0.15, host: 0.10, momentum: 0.10 }
const MIN_SCORE = 0.15
// Plan start as a Date, or null if the plan has no usable date
function startTime(plan) {
  if (!plan.date) return null
  const d = new Date(`${plan.date}T${plan.time || '23:59'}`)
  return isNaN(d) ? null : d
}

// Host rating, pulled toward 4.0 so one 5-star review can't beat 20 good reviews. Returns 0..1
function hostScore(ratings) {
  const PRIOR_MEAN = 4
  const PRIOR_WEIGHT = 3
  const n = ratings?.length || 0
  const sum = ratings?.reduce((s, r) => s + r.score, 0) || 0
  const adjusted = (PRIOR_MEAN * PRIOR_WEIGHT + sum) / (PRIOR_WEIGHT + n)
  return (adjusted - 1) / 4
}

function whenLabel(start, now) {
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((startDay - today) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

function reasonFor(name, { plan, start, now }) {
  switch (name) {
    case 'soon':     return `Starts ${whenLabel(start, now)}`
    case 'near':     return plan.distance < 1 ? 'Under 1 km away' : `${plan.distance.toFixed(1)} km away`
    case 'interest': return 'Matches your vibe'
    case 'host':     return 'Top-rated host'
    case 'momentum': return 'Filling up'
    default:         return null
  }
}

export function recommendPlans({ plans, users, currentUserId, friendships = [], limit = 8, now = new Date() }){
  const me = users.find(u => u.id === currentUserId)
  const usersById = new Map(users.map(u => [u.id, u]))

  // Accepted friends of the current user
  const friendIds = new Set(
    friendships
      .filter(f => f.status === 'accepted' && (f.requester_id === currentUserId || f.addressee_id === currentUserId))
      .map(f => (f.requester_id === currentUserId ? f.addressee_id : f.requester_id))
  )

  // What the user is into: profile vibes + the kinds of plans they created or joined
  const myVibes = new Set(me?.vibes || [])
  const mine = plans.filter(p => p.creatorId === currentUserId || p.memberIds.includes(currentUserId))
  const typeCounts = {}
  mine.forEach(p => { typeCounts[p.type] = (typeCounts[p.type] || 0) + 1 })
  const hasInterestData = myVibes.size > 0 || mine.length > 0

  // 1) Remove plans that make no sense to suggest
  const candidates = plans.filter(p => {
    if (p.creatorId === currentUserId || p.memberIds.includes(currentUserId)) return false
    if (p.memberIds.length >= p.maxMembers) return false          // full
    const start = startTime(p)
    if (start && start < now) return false                        // already happened
    return true
  })

  // 2) Score each plan. A signal that doesn't apply is skipped, and the rest are re-balanced.
  const scored = candidates.map(plan => {
    const start = startTime(plan)
    const signals = {}

    if (start) signals.soon = Math.exp(-((start - now) / 3600000) / 72)          // fades over ~3 days
    if (plan.distance != null) signals.near = Math.exp(-plan.distance / 15)       // fades over ~15 km

    const going = new Set([plan.creatorId, ...plan.memberIds])
    const friendsGoing = [...going].filter(id => friendIds.has(id)).length
    if (friendIds.size > 0) signals.friends = Math.min(friendsGoing / 3, 1)

    if (hasInterestData) {
      const tags = plan.tags || []
      const overlap = tags.filter(t => myVibes.has(t)).length
      const vibeMatch = myVibes.size && tags.length ? overlap / Math.min(myVibes.size, tags.length) : 0
      const typeAffinity = mine.length ? (typeCounts[plan.type] || 0) / mine.length : 0
      signals.interest = 0.6 * vibeMatch + 0.4 * typeAffinity
    }

    signals.host = hostScore(usersById.get(plan.creatorId)?.ratings)

    const fill = plan.memberIds.length / plan.maxMembers
    signals.momentum = Math.max(0, 1 - Math.abs(fill - 0.6) / 0.6)                // best when ~60% full

    let total = 0
    let weightSum = 0
    let best = null
    for (const [name, value] of Object.entries(signals)) {
      const w = WEIGHTS[name]
      total += w * value
      weightSum += w
      if (value >= 0.5 && (!best || w * value > best.contribution)) best = { name, contribution: w * value }
    }

    // Friends going always wins the label: it's the most persuasive reason
    const reason = friendsGoing > 0
      ? `${friendsGoing} friend${friendsGoing > 1 ? 's' : ''} going`
      : best ? reasonFor(best.name, { plan, start, now }) : null

    return { plan, score: weightSum ? total / weightSum : 0, reason }
  })

  // 3) Pick the top ones, nudging toward variety (each repeat of an activity type is scored 15% lower)
  const picks = []
  const pool = scored.filter(item => item.score >= MIN_SCORE)
  const typePicked = {}
  while (picks.length < limit && pool.length) {
    let bestIdx = 0
    let bestVal = -1
    pool.forEach((item, i) => {
      const val = item.score * Math.pow(0.85, typePicked[item.plan.type] || 0)
      if (val > bestVal) { bestVal = val; bestIdx = i }
    })
    const [chosen] = pool.splice(bestIdx, 1)
    typePicked[chosen.plan.type] = (typePicked[chosen.plan.type] || 0) + 1
    picks.push(chosen)
  }
  return picks
}