import { T, getAvatarColor } from '../theme.js'
import Avatar from './Avatar.jsx'

const initialsOf = name => name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()

export default function InvitePicker({ friends, selectedIds, onChange }) {
  const toggle = id =>
    onChange(selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id])

  if (friends.length === 0) {
    return <p style={{ fontSize: 13, color: T.textMut, marginBottom: 16 }}>No friends to invite right now.</p>
  }

  return (
    <div
      role="group"
      aria-label="Choose friends to invite"
      style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto", marginBottom: 16 }}
    >
      {friends.map(f => {
        const selected = selectedIds.includes(f.id)
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => toggle(f.id)}
            aria-pressed={selected}
            className="tap"
            style={{
              display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
              padding: "10px 12px", borderRadius: 14, fontFamily: "inherit", cursor: "pointer",
              background: selected ? T.lavender : T.muted,
              border: selected ? `1.5px solid ${T.purple}` : "1.5px solid transparent",
            }}
          >
            <Avatar url={f.avatarUrl} className="avatar" style={{ width: 38, height: 38, fontSize: 12, background: getAvatarColor(f.name) }}>
              {initialsOf(f.name)}
            </Avatar>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: T.text }}>{f.name}</span>
              {f.college && <span style={{ display: "block", fontSize: 12, color: T.textMut }}>{f.college}</span>}
            </span>
            <span aria-hidden="true" style={{ fontSize: 13, fontWeight: 800, color: selected ? T.purple : T.textMut }}>
              {selected ? "✓ Selected" : "Select"}
            </span>
          </button>
        )
      })}
    </div>
  )
}