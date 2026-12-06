import { useState } from 'react'
import { MapPin, Calendar, Clock } from 'lucide-react'
import { getAvatarColor, formatDate } from '../theme.js'
import Avatar from './Avatar.jsx'

const initialsOf = name => name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()
const metaItem = { display: "inline-flex", alignItems: "center", gap: 4 }

export default function InvitationsSection({ items, getUserById, onRespond, onOpenPlan }) {
  const [busyId, setBusyId] = useState(null)
  if (items.length === 0) return null

  const respond = async (invite, plan, accept) => {
    setBusyId(invite.id)
    const ok = await onRespond(invite.id, accept)
    setBusyId(null)
    if (ok && accept) onOpenPlan(plan)   // after accepting, jump into the plan
  }

  return (
    <section aria-label="Invitations" style={{ marginBottom: 28 }}>
      <div className="discovery-controls"><h2>Invitations</h2></div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {items.map(({ invite, plan }) => {
          const host = getUserById(invite.inviter_id)
          const hostName = host?.name || "Someone"
          const full = plan.memberIds.length >= plan.maxMembers
          const busy = busyId === invite.id
          return (
            <div key={invite.id} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, padding: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <Avatar url={host?.avatarUrl} className="avatar" style={{ width: 34, height: 34, fontSize: 11, background: getAvatarColor(hostName) }}>
                  {initialsOf(hostName)}
                </Avatar>
                <span style={{ fontSize: 13, color: "var(--secondary)" }}>
                  <strong style={{ color: "var(--ink)" }}>{hostName}</strong> invited you
                </span>
              </div>

              <button
                type="button" onClick={() => onOpenPlan(plan)} className="tap"
                style={{ background: "none", border: "none", padding: 0, textAlign: "left", fontFamily: "inherit", fontSize: 17, fontWeight: 800, color: "var(--ink)", letterSpacing: "-.02em" }}
              >
                {plan.title}
              </button>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
                <span style={metaItem}><MapPin size={13} />{plan.location}</span>
                <span style={metaItem}><Calendar size={13} />{formatDate(plan.date)}</span>
                {plan.time && <span style={metaItem}><Clock size={13} />{plan.time}</span>}
              </div>

              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button type="button" className="primary-button tap" disabled={busy || full} onClick={() => respond(invite, plan, true)}>
                  {full ? "Plan is full" : "Accept"}
                </button>
                <button type="button" className="secondary-button tap" disabled={busy} onClick={() => respond(invite, plan, false)}>
                  Decline
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}