/* ThesisLink Supabase Data Access, RPCs, Realtime & Storage Layer
   Gracefully degrades if newer tables/RPCs from main/supabase/schema.sql
   have not yet been applied on the connected Supabase instance. */

import { sb, STORAGE_BUCKET, DEMO_THESES } from "./config.js";
import { state, isFacultyOrAdmin } from "./state.js";

function noClientError() {
  return { data: null, error: new Error("Supabase connection unavailable. Check your internet connection or supabase-config.") };
}

function isMissingRelationOrRpc(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

/* ---------- READ QUERIES ---------- */

export async function loadTheses() {
  state.loading.feed = true;
  if (!sb) {
    state.theses = [...DEMO_THESES];
    state.loading.feed = false;
    return;
  }
  try {
    const { data, error } = await sb
      .from("theses")
      .select("*")
      .order("year", { ascending: false });
    state.loading.feed = false;
    if (error || !data || !data.length) {
      if (error) console.warn("loadTheses error:", error.message);
      if (!state.theses.length) state.theses = [...DEMO_THESES];
      return;
    }
    state.theses = data.map((t) => ({
      id: t.id,
      title: t.title,
      authors: t.authors,
      program: t.program,
      year: t.year,
      keywords: t.keywords || "",
      abstract: t.abstract || "",
      hasPdf: Boolean(t.has_pdf),
      pdfPath: t.pdf_path || null,
      shelfLocation: t.shelf_location || "DLSAU LRC Main Stacks",
      featured: Boolean(t.featured),
    }));
  } catch (err) {
    state.loading.feed = false;
    console.warn("loadTheses network fallback:", err.message);
    if (!state.theses.length) state.theses = [...DEMO_THESES];
  }
}

export async function loadProposals() {
  const { data, error } = await sb.from("proposals").select("*").order("id", { ascending: true });
  if (error) {
    console.warn("loadProposals error:", error.message);
    return;
  }
  state.proposals = (data || []).map((p) => ({
    id: p.id,
    title: p.title,
    fromAuthors: p.from_authors || "",
    year: p.year || null,
    compatiblePrograms: p.compatible_programs || [],
    keywords: p.keywords || "",
    description: p.description || "",
    status: p.status,
    reservedBy: p.reserved_by || null,
  }));
}

export async function loadReservations() {
  if (state.guest || !state.user) return;
  const { data, error } = await sb
    .from("proposal_reservations")
    .select("*, proposals(title, status)")
    .order("queue_position", { ascending: true });

  if (error) {
    if (isMissingRelationOrRpc(error)) {
      state.schemaCapabilities.reservations = false;
      state.reservations = [];
      state.myReservations = [];
      return;
    }
    console.warn("loadReservations error:", error.message);
    return;
  }
  state.schemaCapabilities.reservations = true;
  state.reservations = data || [];
  state.myReservations = state.reservations.filter(
    (r) => r.student_id === state.user.id && r.status !== "withdrawn"
  );
}

export async function loadPosts() {
  if (state.guest || !state.user) return;
  const { data, error } = await sb
    .from("collab_posts")
    .select("*")
    .eq("status", "Open")
    .order("created_at", { ascending: false });
  if (error) {
    console.warn("loadPosts error:", error.message);
    return;
  }
  state.posts = (data || []).map((c) => ({
    id: c.id,
    ownerId: c.owner_id,
    ownerInitials: c.owner_initials || "?",
    ownerProgram: c.owner_program || "",
    ownerStage: c.owner_stage || "Thesis 1",
    term: c.term,
    team: c.team,
    defended: Boolean(c.defended),
    title: c.title,
    area: c.area || "",
    description: c.description || "",
    needs: c.needs,
    keywords: c.keywords || c.area || "",
    status: c.status,
    createdAt: c.created_at,
    mine: c.owner_id === state.user.id,
  }));
}

export async function loadMyActivity() {
  if (state.guest || !state.user) return;
  const uid = state.user.id;
  const [postsRes, reqsRes, incomingRes] = await Promise.all([
    sb.from("collab_posts").select("*").eq("owner_id", uid).order("created_at", { ascending: false }),
    sb.from("collab_requests").select("*, collab_posts(title, owner_initials, owner_program, status)").eq("requester_id", uid).order("created_at", { ascending: false }),
    sb.from("collab_requests").select("*, collab_posts!inner(title, owner_id)").eq("status", "pending").eq("collab_posts.owner_id", uid).order("created_at", { ascending: false }),
  ]);
  state.myPosts = postsRes.data || [];
  state.myRequests = reqsRes.data || [];
  state.incomingRequests = incomingRes.data || [];
}

export async function loadPartnership(onNewMessage) {
  if (state.guest || !state.user) return;
  const uid = state.user.id;
  const { data, error } = await sb
    .from("partnerships")
    .select("*")
    .or(`owner_id.eq.${uid},partner_id.eq.${uid}`)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    console.warn("loadPartnership error:", error.message);
    return;
  }
  const part = data && data[0] ? data[0] : null;
  const changed = part?.id !== state.partnership?.id;
  state.partnership = part;

  if (part) {
    const { data: msgs } = await sb
      .from("messages")
      .select("*")
      .eq("partnership_id", part.id)
      .order("created_at", { ascending: true });
    state.messages = msgs || [];
    if (changed && typeof onNewMessage === "function") {
      subscribeToChat(part.id, onNewMessage);
    }
  } else {
    state.messages = [];
  }
}

export async function loadSaved() {
  if (state.guest || !state.user) return;
  const { data } = await sb.from("saved_items").select("*");
  state.saved = {};
  (data || []).forEach((row) => {
    state.saved[row.item_type + row.item_id] = true;
  });
}

export async function loadNotifications(onNotification) {
  if (state.guest || !state.user) return;
  const { data, error } = await sb
    .from("notifications")
    .select("*")
    .eq("user_id", state.user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    if (isMissingRelationOrRpc(error)) {
      state.schemaCapabilities.notifications = false;
      state.notifications = [];
      return;
    }
    console.warn("loadNotifications error:", error.message);
    return;
  }
  state.schemaCapabilities.notifications = true;
  state.notifications = data || [];
  if (typeof onNotification === "function") {
    subscribeToNotifications(state.user.id, onNotification);
  }
}

export async function loadAdviserInbox() {
  if (!isFacultyOrAdmin()) return;
  state.loading.adviser = true;
  const [profRes, partRes, resvRes, flagRes] = await Promise.all([
    sb.from("profiles").select("*").order("verified", { ascending: true }).order("created_at", { ascending: false }),
    sb.from("partnerships").select("*").order("created_at", { ascending: false }),
    sb.from("proposal_reservations").select("*, proposals(title, status)").in("status", ["reserved", "waitlisted", "approved"]).order("created_at", { ascending: false }),
    sb.from("content_flags").select("*").order("created_at", { ascending: false }),
  ]);

  state.loading.adviser = false;
  state.pendingProfiles = profRes.data || [];
  state.adviserPartnerships = partRes.data || [];
  if (!resvRes.error) {
    state.adviserReservations = resvRes.data || [];
  }
  if (flagRes.error && isMissingRelationOrRpc(flagRes.error)) {
    state.schemaCapabilities.flags = false;
    state.openFlags = [];
  } else {
    state.openFlags = flagRes.data || [];
  }
}

export async function loadAllWorkspaceData({ onNewMessage, onNotification } = {}) {
  state.loading.workspace = true;
  await Promise.all([
    loadTheses(),
    loadProposals(),
    loadReservations(),
    loadPosts(),
    loadMyActivity(),
    loadSaved(),
    loadNotifications(onNotification),
  ]);
  await loadPartnership(onNewMessage);
  if (isFacultyOrAdmin()) {
    await loadAdviserInbox();
  }
  state.loading.workspace = false;
}

/* ---------- REALTIME SUBSCRIPTIONS ---------- */

function subscribeToChat(partnershipId, onNewMessage) {
  const existing = state.channels.find((c) => c.topic === `realtime:chat-${partnershipId}`);
  if (existing) return;
  const ch = sb
    .channel(`chat-${partnershipId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `partnership_id=eq.${partnershipId}`,
      },
      (payload) => {
        if (!state.messages.some((m) => m.id === payload.new.id)) {
          state.messages.push(payload.new);
          onNewMessage(payload.new);
        }
      }
    )
    .subscribe();
  state.channels.push(ch);
}

function subscribeToNotifications(userId, onNotification) {
  const existing = state.channels.find((c) => c.topic === `realtime:notif-${userId}`);
  if (existing) return;
  const ch = sb
    .channel(`notif-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (!state.notifications.some((n) => n.id === payload.new.id)) {
          state.notifications.unshift(payload.new);
          onNotification(payload.new);
        }
      }
    )
    .subscribe();
  state.channels.push(ch);
}

/* ---------- WRITE ACTIONS & RPCs ---------- */

export async function toggleSavedItem(type, id) {
  const key = type + id;
  const had = Boolean(state.saved[key]);
  const res = had
    ? await sb.from("saved_items").delete().match({ user_id: state.user.id, item_type: type, item_id: id })
    : await sb.from("saved_items").insert({ user_id: state.user.id, item_type: type, item_id: id });
  if (res.error) return { error: res.error };
  if (had) delete state.saved[key];
  else state.saved[key] = true;
  return { saved: !had, error: null };
}

export async function createCollabPost({ title, area, description, needs, keywords }) {
  return sb.from("collab_posts").insert({
    owner_id: state.user.id,
    title,
    area,
    description,
    needs,
    keywords: keywords || area,
  });
}

export async function closeCollabPost(postId) {
  return sb
    .from("collab_posts")
    .update({ status: "Closed" })
    .eq("id", postId)
    .eq("owner_id", state.user.id);
}

export async function sendCollabRequest(postId, note = "") {
  const payload = { post_id: postId, requester_id: state.user.id };
  if (note) payload.note = note;
  const res = await sb.from("collab_requests").insert(payload);
  // Fallback if connected DB lacks the optional 'note' column
  if (res.error && String(res.error.message || "").includes("note")) {
    return sb.from("collab_requests").insert({ post_id: postId, requester_id: state.user.id });
  }
  return res;
}

export async function declineCollabRequest(requestId) {
  return sb.from("collab_requests").update({ status: "declined" }).eq("id", requestId);
}

export async function withdrawCollabRequest(requestId) {
  return sb
    .from("collab_requests")
    .update({ status: "withdrawn" })
    .eq("id", requestId)
    .eq("requester_id", state.user.id);
}

export async function acceptCollabRequest(requestId) {
  const res = await sb.rpc("accept_collab_request", { p_request_id: requestId });
  if (res.error && isMissingRelationOrRpc(res.error)) {
    return sb.rpc("accept_request", { p_request_id: requestId });
  }
  return res;
}

export async function reserveOrWaitlistProposal(proposalId) {
  return sb.rpc("reserve_or_waitlist_proposal", { p_proposal_id: proposalId });
}

export async function withdrawProposalReservation(reservationId) {
  return sb.rpc("withdraw_proposal_reservation", { p_reservation_id: reservationId });
}

export async function sendChatMessage(partnershipId, body) {
  return sb
    .from("messages")
    .insert({ partnership_id: partnershipId, sender_id: state.user.id, body })
    .select()
    .single();
}

export async function submitContentFlag({ targetType, targetId, reason, details }) {
  return sb.from("content_flags").insert({
    target_type: targetType,
    target_id: targetId,
    reporter_id: state.user.id,
    reason,
    details: details || null,
  });
}

export async function markAllNotificationsRead() {
  if (!state.schemaCapabilities.notifications || !state.user) return;
  await sb
    .from("notifications")
    .update({ read: true })
    .eq("user_id", state.user.id)
    .eq("read", false);
  state.notifications.forEach((n) => {
    n.read = true;
  });
}

export async function saveUserInterests(interests) {
  if (state.guest || !state.user) return;
  await sb.from("profiles").update({ interests }).eq("id", state.user.id);
}

/* ---------- FACULTY / ADMIN ACTIONS ---------- */

export async function verifyUserProfile(profileId, verified) {
  return sb.rpc("verify_user_profile", {
    p_profile_id: profileId,
    p_verified: verified,
  });
}

export async function recordAdviserDecision({ targetType, targetId, slot, decision, notes }) {
  return sb.rpc("record_adviser_decision", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_slot: slot,
    p_decision: decision,
    p_notes: notes || null,
  });
}

export async function resolveContentFlag(flagId, status, hideTarget = false) {
  return sb.rpc("resolve_content_flag", {
    p_flag_id: flagId,
    p_status: status,
    p_hide_target: hideTarget,
  });
}

/* ---------- SUPABASE STORAGE (THESIS PDFs) ---------- */

export async function getThesisPdfSignedUrl(pdfPath) {
  if (!pdfPath) return { url: null, error: new Error("No PDF file path attached to this thesis record.") };
  const { data, error } = await sb.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(pdfPath, 900); // 15-minute signed URL
  return { url: data?.signedUrl || null, error };
}

export async function uploadThesisWithPdf({
  title,
  authors,
  program,
  year,
  abstract,
  keywords,
  shelfLocation,
  featured,
  pdfFile,
}) {
  let pdfPath = null;
  let hasPdf = false;

  if (pdfFile) {
    const safeSlug = pdfFile.name.toLowerCase().replace(/[^a-z0-9._-]/g, "-");
    pdfPath = `${year}/${Date.now()}-${safeSlug}`;
    const { error: upErr } = await sb.storage
      .from(STORAGE_BUCKET)
      .upload(pdfPath, pdfFile, {
        contentType: "application/pdf",
        upsert: true,
      });
    if (upErr) return { error: upErr };
    hasPdf = true;
  }

  return sb.from("theses").insert({
    title,
    authors,
    program,
    year: Number(year),
    abstract,
    keywords,
    has_pdf: hasPdf,
    pdf_path: pdfPath,
    shelf_location: shelfLocation || null,
    featured: Boolean(featured),
    uploaded_by: state.user.id,
  });
}
