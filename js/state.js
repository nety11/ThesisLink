/* Centralized Application State & Eligibility Rules */

import { sb, STAGE_T1 } from "./config.js";

function createInitialState() {
  return {
    guest: true,
    user: null,
    profile: {
      id: null,
      full_name: "Guest Researcher",
      program: "",
      college: "",
      thesis_stage: "Guest",
      collab_status: "",
      role: "guest",
      verified: false,
      interests: "app, students, mental health",
    },
    activeTab: "feed",
    interests: "app, students, mental health",
    theses: [],
    proposals: [],
    reservations: [], // All active/waitlisted reservations visible to user (or counts)
    myReservations: [],
    posts: [],
    myPosts: [],
    myRequests: [],
    incomingRequests: [],
    partnership: null,
    messages: [],
    notifications: [],
    saved: {}, // key: `${item_type}${item_id}` -> true
    // Faculty / Admin Inbox data
    pendingProfiles: [],
    adviserPartnerships: [],
    adviserReservations: [],
    openFlags: [],
    // Transient UI state
    loading: {
      feed: false,
      workspace: false,
      adviser: false,
    },
    pendingPost: null,
    lockRequestId: null,
    flagTarget: null,
    // Realtime & polling handles
    channels: [],
    pollTimer: null,
    schemaCapabilities: {
      reservations: true,
      flags: true,
      notifications: true,
      dualAdviser: true,
    },
  };
}

export const state = createInitialState();

export function cleanupSubscriptions() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  while (state.channels.length) {
    const ch = state.channels.pop();
    try {
      sb.removeChannel(ch);
    } catch {
      /* ignore channel teardown error */
    }
  }
}

export function resetState() {
  cleanupSubscriptions();
  const fresh = createInitialState();
  Object.assign(state, fresh);
}

export function isFacultyOrAdmin() {
  if (state.guest || !state.profile) return false;
  return state.profile.role === "faculty" || state.profile.role === "admin";
}

export function canCollaborate() {
  if (state.guest || !state.profile) return false;
  if (isFacultyOrAdmin()) return false;
  return (
    Boolean(state.profile.verified) &&
    state.profile.thesis_stage === STAGE_T1 &&
    !state.partnership
  );
}

export function canReserveProposal() {
  if (state.guest || !state.profile) return false;
  if (isFacultyOrAdmin()) return false;
  return Boolean(state.profile.verified) && state.profile.thesis_stage === STAGE_T1;
}

export function getLockReason() {
  if (state.guest) {
    return "Sign in with your @dlsau.edu.ph account to unlock this action.";
  }
  if (isFacultyOrAdmin()) {
    return "Faculty accounts manage verification and approvals in Adviser Inbox.";
  }
  if (!state.profile.verified) {
    return "Your account is pending adviser verification. You can browse and save records meanwhile.";
  }
  if (state.partnership) {
    return "Your partnership is already locked for this term.";
  }
  if (state.profile.thesis_stage !== STAGE_T1) {
    return "Posting and partner requests are restricted to Thesis 1 students.";
  }
  return "";
}

/**
 * Computes the 5-step Thesis 1 Waypoint Punch-Track progression.
 * Each step has { key, label, status: 'done' | 'current' | 'pending' }.
 */
export function getWaypoints() {
  if (state.guest || isFacultyOrAdmin()) return [];

  const verified = Boolean(state.profile?.verified);
  const hasTopic =
    state.myPosts.length > 0 ||
    state.myReservations.some((r) => ["reserved", "approved"].includes(r.status)) ||
    Boolean(state.partnership);
  const partnered = Boolean(state.partnership);
  const adviserA = state.partnership?.owner_adviser_status === "approved";
  const adviserB = state.partnership?.partner_adviser_status === "approved";

  const raw = [
    { key: "verified", label: "Account Verified", done: verified },
    { key: "topic", label: "Topic Posted / Adopted", done: hasTopic },
    { key: "partner", label: "Partner Locked", done: partnered },
    { key: "advA", label: "Adviser A Signed", done: adviserA },
    { key: "advB", label: "Adviser B Signed", done: adviserB },
  ];

  let foundCurrent = false;
  return raw.map((step) => {
    if (step.done) return { ...step, status: "done" };
    if (!foundCurrent) {
      foundCurrent = true;
      return { ...step, status: "current" };
    }
    return { ...step, status: "pending" };
  });
}
