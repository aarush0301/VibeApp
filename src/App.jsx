
import { useState, useEffect, useRef } from 'react'
import { supabase } from './supabaseClient.js'
import HomeScreen        from './components/HomeScreen.jsx'
import UserProfileModal from './components/UserProfileModal.jsx'
import MyPlansScreen     from './components/MyPlansScreen.jsx'
import ProfileScreen     from './components/ProfileScreen.jsx'
import PlanDetailScreen  from './components/PlanDetailScreen.jsx'
import BottomNav         from './components/BottomNav.jsx'
import CreatePlanModal   from './components/CreatePlanModal.jsx'
import AuthScreen        from './components/AuthScreen.jsx'
import { fetchAllData, fetchRatings, fetchFriendships, fetchNotifications, fetchPlanDetails, fetchInvites } from './supabaseHelpers.js'
import NotificationsModal from './components/NotificationsModal.jsx'
import Brand from './components/Brand.jsx'
import './App.css'
import './components/ModalFrame.css'

// Reads ?plan=<id>&target=<tab> from an address, used when a device notification is tapped


function readOpenRequest(urlString) {
  try {
    const u = new URL(urlString, window.location.origin)
    const planId = u.searchParams.get('plan')
    if (planId) return { planId, target: u.searchParams.get('target') }
  } catch { /* ignore bad addresses */ }
  return null
}
function App() {
  const [screen, setScreen]                   = useState("home")
  const [selectedPlanId, setSelectedPlanId]   = useState(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [plans, setPlans]                     = useState([])
  const [users, setUsers]                     = useState([])
  const [loading, setLoading]                 = useState(true)
  const [databaseError, setDatabaseError]     = useState(null)
  const [currentUserId, setCurrentUserId]     = useState(null)
  const [authChecked, setAuthChecked]         = useState(false)
  const [ratings, setRatings] = useState([])
  const [friendships, setFriendships] = useState([])
  const [invites, setInvites] = useState([])
  const hasLoaded  = useRef(false)
  const loadingNow = useRef(false)
  const loadQueued = useRef(false)
  const [notifications, setNotifications]         = useState([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [viewingUserId, setViewingUserId] = useState(null)
  const [details, setDetails] = useState({})
  const selectedPlanRef = useRef(null)
  const [planEntry, setPlanEntry] = useState({ nonce: 0, target: null })
  const [recovering, setRecovering] = useState(
  () => window.location.hash.includes('type=recovery')
)
  useEffect(() => { selectedPlanRef.current = selectedPlanId }, [selectedPlanId])
  // ── Load everything from Supabase ─────────────────────────────────────────
  const loadData = async () => {
  // Never run two loads at once. A change that arrives mid-load triggers one more load afterwards.
  if (loadingNow.current) {
    if (hasLoaded.current) loadQueued.current = true
    return
  }
  loadingNow.current = true

  // Only the very first load may show the full-screen loading state.
  const isFirstLoad = !hasLoaded.current
  if (isFirstLoad) { setLoading(true); setDatabaseError(null) }

  try {
       const [core, loadedRatings, loadedFriendships, loadedNotifications, loadedInvites] = await Promise.all([
  fetchAllData(), fetchRatings(), fetchFriendships(), fetchNotifications(), fetchInvites(),
])
setPlans(core.plans)
setUsers(core.users)
setRatings(loadedRatings)
setFriendships(loadedFriendships)
setNotifications(loadedNotifications)
setInvites(loadedInvites)
hasLoaded.current = true
  } catch (error) {
    console.error('Supabase load failed:', error)
    if (isFirstLoad) setDatabaseError(error.message || 'Could not connect to the database.')
  } finally {
    if (isFirstLoad) setLoading(false)
    loadingNow.current = false
    if (loadQueued.current) { loadQueued.current = false; loadData() }
  }
}

const loadPlanDetails = async (planId) => {
  if (!planId) return
  try {
    const d = await fetchPlanDetails(planId)
    setDetails(prev => ({ ...prev, [planId]: d }))
  } catch (error) {
    console.error('Plan details failed:', error)
  }
}


useEffect(() => {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') setRecovering(true)
  })
  return () => subscription.unsubscribe()
}, [])

useEffect(() => {
  if (!selectedPlanId) return

  const timeoutId = setTimeout(() => loadPlanDetails(selectedPlanId), 0)
  return () => clearTimeout(timeoutId)
}, [selectedPlanId])

  // Check if a session already exists (so refreshing doesn't log you out)
  useEffect(() => {
    const checkSession = async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session) {
        setCurrentUserId(data.session.user.id)
      }
      setAuthChecked(true)
    }
    checkSession()
  }, [])

  // Once we know who's logged in, load their data
  useEffect(() => {
  if (!currentUserId) return

  let coreTimer = null
  let detailTimer = null
  const initialLoad = setTimeout(() => loadData(), 0)
  const refreshCore = () => {
    clearTimeout(coreTimer)
    coreTimer = setTimeout(() => loadData(true), 600)
  }
  const refreshDetails = () => {
    clearTimeout(detailTimer)
    detailTimer = setTimeout(() => loadPlanDetails(selectedPlanRef.current), 300)
  }

  const channel = supabase.channel('vibe-live')
  ;['users', 'plans', 'plan_members', 'plan_requests', 'ratings', 'friendships', 'notifications', 'plan_invites']
    .forEach(table => channel.on('postgres_changes', { event: '*', schema: 'public', table }, refreshCore))
  ;['itinerary_items', 'messages']
    .forEach(table => channel.on('postgres_changes', { event: '*', schema: 'public', table }, refreshDetails))
  channel.subscribe()

  const fallback = setInterval(() => {
    loadData(true)
    loadPlanDetails(selectedPlanRef.current)
  }, 60000)

  return () => {
    clearTimeout(initialLoad)
    clearTimeout(coreTimer)
    clearTimeout(detailTimer)
    clearInterval(fallback)
    supabase.removeChannel(channel)
  }
}, [currentUserId])

  const handleOpenPlan = (plan, target = null) => {
    setPlanEntry(prev => ({ nonce: prev.nonce + 1, target: typeof target === 'string' ? target : null }))
    setSelectedPlanId(plan.id)
    setScreen("planDetail")
  }
   
  const handleOpenNotification = (n) => {
    if (!n.plan_id) return
    const plan = plans.find(p => p.id === n.plan_id)
    if (!plan) { alert("This plan isn't available anymore."); return }
    setShowNotifications(false)
    handleOpenPlan(plan, n.target)
  }

    // A notification tap can arrive as the address the app was opened with...
  const [openRequest, setOpenRequest] = useState(() => readOpenRequest(window.location.href))

  // ...or as a message from the service worker when the app is already open
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = event => {
      if (event.data?.type !== 'open-url') return
      const request = readOpenRequest(event.data.url)
      if (request) setOpenRequest(request)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])

  // Once the user is logged in and plans have loaded, go to the plan
  useEffect(() => {
    if (!openRequest || !currentUserId || loading) return
    const timeoutId = setTimeout(() => {
      const plan = plans.find(p => p.id === openRequest.planId)
      if (plan) handleOpenPlan(plan, openRequest.target)
      setOpenRequest(null)
      window.history.replaceState({}, '', window.location.pathname)
    }, 0)
    return () => clearTimeout(timeoutId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest, currentUserId, loading, plans])


  const handleBack = () => {
    setSelectedPlanId(null)
    setScreen("home")
  }

  

  const handleOpenUserProfile = (id) => {
  if (id === currentUserId) {
    setSelectedPlanId(null)
    setScreen("profile")
    return
  }
  setViewingUserId(id)
}

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setCurrentUserId(null)
    setPlans([])
    setUsers([])
    setFriendships([])
    setRatings([])
    setScreen("home")
    hasLoaded.current = false
    setLoading(true)
    setNotifications([])
    setShowNotifications(false)
    setViewingUserId(null)
    setDetails({})
    setInvites([])
  }

  // ── Join request ───────────────────────────────────────────────────────────
  const handleJoinRequest = async (planId) => {
    await supabase.from('plan_requests').insert({ plan_id: planId, user_id: currentUserId })
    await loadData()
  }

  const handleCancelRequest = async (planId) => {
    await supabase.from('plan_requests').delete().eq('plan_id', planId).eq('user_id', currentUserId)
    await loadData()
  }

  const handleAcceptRequest = async (planId, userId) => {
    await supabase.from('plan_requests').delete().eq('plan_id', planId).eq('user_id', userId)
    await supabase.from('plan_members').insert({ plan_id: planId, user_id: userId })
    await loadData()
  }

  const handleDeclineRequest = async (planId, userId) => {
    await supabase.from('plan_requests').delete().eq('plan_id', planId).eq('user_id', userId)
    await loadData()
  }

    // ── Invitations ────────────────────────────────────────────────────────────
  const handleSendInvites = async (planId, inviteeIds) => {
    if (!inviteeIds?.length) return true
    const { error } = await supabase
      .from('plan_invites')
      .upsert(
        inviteeIds.map(id => ({ plan_id: planId, inviter_id: currentUserId, invitee_id: id })),
        { onConflict: 'plan_id,invitee_id', ignoreDuplicates: true }
      )
    if (error) {
      alert("Couldn't send invitations: " + error.message)
      return false
    }
    await loadData()
    return true
  }

  const handleRespondToInvite = async (inviteId, accept) => {
    const { error } = await supabase.rpc('respond_to_invite', { p_invite_id: inviteId, p_accept: accept })
    if (error) alert("Couldn't respond to the invitation: " + error.message)
    await loadData()
    return !error
  }

  const handleWithdrawInvite = async (inviteId) => {
    const { error } = await supabase.from('plan_invites').delete().eq('id', inviteId)
    if (error) { alert("Couldn't withdraw the invitation: " + error.message); return }
    await loadData()
  }

  const handleAddItineraryItem = async (planId, item) => {
    await supabase.from('itinerary_items').insert({
      id: item.id, plan_id: planId, time: item.time, activity: item.activity, note: item.note,
    })
    await loadPlanDetails(planId)
  }

  const handleSendMessage = async (planId, message) => {
    await supabase.from('messages').insert({
      id: message.id, plan_id: planId, user_id: message.userId, text: message.text,
    })
    await loadPlanDetails(planId)
  }

const handleSendFriendRequest = async (otherId) => {
  const { error } = await supabase
    .from('friendships')
    .insert({ requester_id: currentUserId, addressee_id: otherId })
  if (error) {
    alert(error.code === '23505'
      ? "A request already exists between you two."
      : "Couldn't send request: " + error.message)
    return
  }
  await loadData(true)
}

const handleAcceptFriend = async (friendshipId) => {
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId)
  if (error) { alert("Couldn't accept: " + error.message); return }
  await loadData(true)
}

const handleRemoveFriendship = async (friendshipId) => {
  const { error } = await supabase.from('friendships').delete().eq('id', friendshipId)
  if (error) { alert("Couldn't remove: " + error.message); return }
  await loadData(true)
}

const handleToggleEditor = async (planId, userId, value) => {
  const { error } = await supabase
    .from('plan_members')
    .update({ can_edit: value })
    .eq('plan_id', planId)
    .eq('user_id', userId)
  if (error) { alert("Couldn't update permission: " + error.message); return }
  await loadData(true)
}

  const handleRateHost = async (planId, hostId, score, comment) => {
    const { error } = await supabase.from('ratings').insert({
      plan_id: planId,
      host_id: hostId,
      rater_id: currentUserId,
      score,
      comment: comment || null,
    })
    if (error) {
      alert(error.code === '23505' ? "You've already rated this plan." : "Couldn't submit rating: " + error.message)
      return false
    }
    await loadData()
    return true
  }

  const handleCancelPlan = async (planId, note) => {
  const { error } = await supabase.rpc('cancel_plan', { p_plan_id: planId, p_note: note || null })
  if (error) {
    alert("Couldn't cancel the plan: " + error.message)
    return false
  }
  setSelectedPlanId(null)
  setScreen("home")
  await loadData()
  return true
}

const handleMarkNotificationRead = async (id) => {
  await supabase.from('notifications').update({ read: true }).eq('id', id)
  await loadData()
}

const handleMarkAllNotificationsRead = async () => {
  await supabase.from('notifications').update({ read: true }).eq('read', false)
  await loadData()
}

const handleDeleteNotification = async (id) => {
  await supabase.from('notifications').delete().eq('id', id)
  await loadData()
}

  const handleUpdateItineraryItem = async (itemId, fields) => {
  const { data, error } = await supabase
    .from('itinerary_items')
    .update({ time: fields.time, activity: fields.activity, note: fields.note })
    .eq('id', itemId)
    .select()
  if (error || !data || data.length === 0) {
    alert("Couldn't update this item" + (error ? ": " + error.message : ". You may not have permission."))
    return false
  }
  await loadPlanDetails(selectedPlanRef.current)
  return true
}

const handleDeleteItineraryItem = async (itemId) => {
  const { data, error } = await supabase
    .from('itinerary_items')
    .delete()
    .eq('id', itemId)
    .select()
  if (error || !data || data.length === 0) {
    alert("Couldn't delete this item" + (error ? ": " + error.message : ". You may not have permission."))
    return
  }
  await loadPlanDetails(selectedPlanRef.current)
}

    const handleUpdateProfile = async (updatedData) => {
    const { error } = await supabase
      .from('users')
      .update({
        name:       updatedData.name,
        college:    updatedData.college,
        year:       updatedData.year,
        age:        updatedData.age,
        bio:        updatedData.bio,
        vibes:      updatedData.vibes,
        avatar_url: updatedData.avatarUrl,
      })
      .eq('id', currentUserId)
    if (error) { alert("Couldn't save profile: " + error.message); return }

    await loadData()
  }

  const handleCreatePlan = async (formData) => {
    const newPlanId = "PLAN-" + Date.now()

    await supabase.from('plans').insert({
      id:                    newPlanId,
      title:                 formData.title,
      type:                  formData.type,
      location:              formData.location,
      date:                  formData.date,
      time:                  formData.time,
      description:           formData.description,
      is_public:             formData.isPublic,
      max_members:           formData.maxMembers,
      creator_id:            currentUserId,
      tags:                  formData.tags,
      itinerary_permission:  formData.itineraryPermission,
      latitude:              formData.latitude,
      longitude:             formData.longitude,
    })

    // Creator automatically becomes a member
    await handleSendInvites(newPlanId, formData.inviteeIds)
    await supabase.from('plan_members').insert({ plan_id: newPlanId, user_id: currentUserId })

    await loadData()
    setShowCreateModal(false)
    setScreen("myplans")
  }

  const basePlan = plans.find(p => p.id === selectedPlanId)
  const currentPlan = basePlan
   ? { ...basePlan, itinerary: details[basePlan.id]?.itinerary || [], chat: details[basePlan.id]?.chat || [] }
  : undefined
  useEffect(() => {
  if (screen === "planDetail" && hasLoaded.current && !currentPlan) {
    setSelectedPlanId(null)
    setScreen("home")
  }
}, [screen, currentPlan])
  const usersWithRatings = users.map(user => ({
    ...user,
    ratings: ratings.filter(rating => rating.host_id === user.id),
  }))

    const friendUsers = friendships
    .filter(f => f.status === 'accepted' && (f.requester_id === currentUserId || f.addressee_id === currentUserId))
    .map(f => (f.requester_id === currentUserId ? f.addressee_id : f.requester_id))
    .map(id => usersWithRatings.find(u => u.id === id))
    .filter(Boolean)

  if (recovering) {
  return (
    <AuthScreen
      key="reset"
      recovery
      onAuthSuccess={() => {}}
      onRecoveryDone={() => {
        window.history.replaceState(null, '', window.location.pathname)
        setRecovering(false)
      }}
    />
  )
}

  // Still checking if a session exists
  if (!authChecked) {
    return (
      <div className="app-status" role="status">
        <Brand />
        Getting things ready…
      </div>
    )
  }

  // No one logged in — show auth screen
  if (!currentUserId) {
    return <AuthScreen onAuthSuccess={(userId) => setCurrentUserId(userId)} />
  }

  // Logged in but still fetching plans/users
  if (loading || databaseError) {
    return (
      <div className="app-status">
        <Brand />
        {databaseError ? (
          <div role="alert" className="status-message">
            <h1 className="page-heading">Couldn’t load your plans.</h1>
            <p className="page-description">{databaseError}</p>
            <button type="button" className="primary-button" onClick={loadData}>Try again</button>
          </div>
        ) : <p role="status">Finding your next good plan…</p>}
      </div>
    )
  }

  return (
    <div className="app-shell">
      <main className="app-main">
        {screen === "home" &&
          <HomeScreen
            plans={plans}
            users={usersWithRatings}
            onOpenPlan={handleOpenPlan}
            currentUserId={currentUserId}
            unreadCount={notifications.filter(n => !n.read).length}
            onOpenNotifications={() => setShowNotifications(true)}
            onCreatePlan={() => setShowCreateModal(true)}
            friendships={friendships}
                        invites={invites}
            onRespondToInvite={handleRespondToInvite}
          />
        }
        {screen === "myplans" &&
          <MyPlansScreen
            plans={plans}
            users={usersWithRatings}
            currentUserId={currentUserId}
            onOpenPlan={handleOpenPlan}
            onAcceptRequest={handleAcceptRequest}
            onDeclineRequest={handleDeclineRequest}
            onOpenProfile={handleOpenUserProfile}
            onCreatePlan={() => setShowCreateModal(true)}
            onDiscover={() => setScreen('home')}
          />
        }
        
        {screen === "profile" &&
          <ProfileScreen
            currentUserId={currentUserId}
            plans={plans}
            users={usersWithRatings}
            friendships={friendships}
            onUpdateProfile={handleUpdateProfile}
            onLogout={handleLogout}
            onSendFriendRequest={handleSendFriendRequest}
            onAcceptFriend={handleAcceptFriend}
            onRemoveFriendship={handleRemoveFriendship}
          />
        }
        {screen === "planDetail" && currentPlan &&
          <PlanDetailScreen
            key={`${currentPlan.id}:${planEntry.nonce}`}
            initialTab={planEntry.target}
            plan={currentPlan}
            users={usersWithRatings}
            currentUserId={currentUserId}
            onBack={handleBack}
            onJoinRequest={handleJoinRequest}
            onCancelRequest={handleCancelRequest}
            onAddItineraryItem={handleAddItineraryItem}
            onSendMessage={handleSendMessage}
            onAcceptRequest={handleAcceptRequest}
            onDeclineRequest={handleDeclineRequest}
            onRateHost={handleRateHost}
            onToggleEditor={handleToggleEditor}
            onUpdateItineraryItem={handleUpdateItineraryItem}
            onDeleteItineraryItem={handleDeleteItineraryItem}
            onCancelPlan={handleCancelPlan}
            onOpenProfile={handleOpenUserProfile}
                        friends={friendUsers}
            invites={invites.filter(i => i.plan_id === currentPlan.id)}
            onSendInvites={handleSendInvites}
            onWithdrawInvite={handleWithdrawInvite}
                        myInvite={invites.find(i => i.plan_id === currentPlan.id && i.invitee_id === currentUserId && i.status === 'pending')}
            onRespondToInvite={handleRespondToInvite}
          />
        }

          {showNotifications && (
    <NotificationsModal
      notifications={notifications}
      users={users}
      onMarkRead={handleMarkNotificationRead}
      onMarkAllRead={handleMarkAllNotificationsRead}
      onOpen={handleOpenNotification}
      onDelete={handleDeleteNotification}
      onClose={() => setShowNotifications(false)}
    />
  )}
      </main>

        <BottomNav
          currentScreen={screen}
          onNavigate={setScreen}
          onCreatePlan={() => setShowCreateModal(true)}
        />

      {showCreateModal && (
        <CreatePlanModal
          onClose={() => setShowCreateModal(false)}
          onCreatePlan={handleCreatePlan}
          friends={friendUsers}
        />
      )}
      {viewingUserId && usersWithRatings.find(u => u.id === viewingUserId) && (
  <UserProfileModal
    user={usersWithRatings.find(u => u.id === viewingUserId)}
    users={usersWithRatings}
    friendships={friendships}
    currentUserId={currentUserId}
    onSendRequest={handleSendFriendRequest}
    onAccept={handleAcceptFriend}
    onRemove={handleRemoveFriendship}
    onClose={() => setViewingUserId(null)}
  />
)}
    </div>
  )
}

export default App
