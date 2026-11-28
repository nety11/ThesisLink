/* ThesisLink Authentication, DLSAU Signup & Guest Session Management */

import { sb, DLSAU_DOMAIN, getCollege } from "./config.js";
import { state, resetState, isFacultyOrAdmin } from "./state.js";
import { $, getInitials, showToast, openDialog, closeDialog, clearFormErrors, setFieldError } from "./utils.js";

let sessionCallbacks = {
  onSignedIn: async () => {},
  onSignedOut: async () => {},
};

export function initAuth(callbacks) {
  sessionCallbacks = { ...sessionCallbacks, ...callbacks };

  const loginTab = $("auth-tab-login");
  const signupTab = $("auth-tab-signup");
  loginTab?.addEventListener("click", () => setAuthMode("login"));
  signupTab?.addEventListener("click", () => setAuthMode("signup"));

  $("su-role")?.addEventListener("change", syncSignupRoleFields);
  $("su-status")?.addEventListener("change", syncPartnerField);

  $("login-form")?.addEventListener("submit", handleLogin);
  $("signup-form")?.addEventListener("submit", handleSignup);
  $("rail-signin-btn")?.addEventListener("click", () => openAuthModal("login"));
  $("rail-logout-btn")?.addEventListener("click", handleLogout);

  syncSignupRoleFields();
  syncPartnerField();
}

export function openAuthModal(mode = "login") {
  setAuthMode(mode);
  openDialog("auth-dialog");
}

export function setAuthMode(mode) {
  const isLogin = mode === "login";
  $("login-form").hidden = !isLogin;
  $("signup-form").hidden = isLogin;
  $("auth-tab-login").classList.toggle("is-active", isLogin);
  $("auth-tab-signup").classList.toggle("is-active", !isLogin);
  $("auth-tab-login").setAttribute("aria-selected", String(isLogin));
  $("auth-tab-signup").setAttribute("aria-selected", String(!isLogin));
  $("auth-dlg-title").textContent = isLogin ? "Sign in to ThesisLink" : "Create your DLSAU account";
  $("auth-error").textContent = "";
  $("signup-error").textContent = "";
}

function syncSignupRoleFields() {
  const isFaculty = $("su-role")?.value === "faculty";
  $("su-stage-wrap").hidden = isFaculty;
  $("su-status-wrap").hidden = isFaculty;
  $("su-adviser-wrap").hidden = isFaculty;
  if (isFaculty) {
    $("su-partner-wrap").hidden = true;
  } else {
    syncPartnerField();
  }
}

function syncPartnerField() {
  const show = $("su-role")?.value !== "faculty" && $("su-status")?.value === "Confirmed Partner";
  $("su-partner-wrap").hidden = !show;
}

async function handleLogin(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);
  $("auth-error").textContent = "";

  const email = $("login-email").value.trim().toLowerCase();
  const password = $("login-password").value;

  if (!email || !email.includes("@")) {
    setFieldError("login-email", "Enter your @dlsau.edu.ph email address.");
    return;
  }
  if (!password) {
    setFieldError("login-password", "Enter your password.");
    return;
  }

  if (!sb) {
    $("auth-error").textContent = "Supabase client is offline. Serve over HTTP with internet access to sign in.";
    return;
  }

  const btn = $("login-submit-btn");
  btn.disabled = true;
  btn.textContent = "Signing in...";

  const { data, error } = await sb.auth.signInWithPassword({ email, password });

  btn.disabled = false;
  btn.textContent = "Sign in";

  if (error) {
    $("auth-error").textContent = error.message;
    return;
  }

  closeDialog("auth-dialog");
  await establishSession(data.user);
}

async function handleSignup(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);
  $("signup-error").textContent = "";

  const fullName = $("su-name").value.trim();
  const email = $("su-email").value.trim().toLowerCase();
  const role = $("su-role").value;
  const program = $("su-prog").value;
  const stage = role === "faculty" ? "Faculty" : $("su-stage").value;
  const collabStatus = role === "faculty" ? "Faculty Adviser" : $("su-status").value;
  const partnerContact = $("su-partner").value.trim();
  const adviserName = $("su-adviser").value.trim();
  const password = $("su-pass").value;
  const consent = $("su-consent").checked;

  if (fullName.length < 2) {
    setFieldError("su-name", "Enter your full name.");
    return;
  }
  if (!email.endsWith(DLSAU_DOMAIN)) {
    setFieldError("su-email", `Use your official DLSAU email ending with ${DLSAU_DOMAIN}.`);
    return;
  }
  if (role === "student" && collabStatus === "Confirmed Partner" && !partnerContact) {
    setFieldError("su-partner", "Enter your confirmed partner's DLSAU email or name.");
    return;
  }
  if (role === "student" && !adviserName) {
    setFieldError("su-adviser", "Enter your Thesis adviser's name for verification.");
    return;
  }
  if (password.length < 8) {
    setFieldError("su-pass", "Password must be at least 8 characters.");
    return;
  }
  if (!consent) {
    $("signup-error").textContent = "Please agree to the Data Privacy Notice to register.";
    return;
  }

  const btn = $("signup-submit-btn");
  btn.disabled = true;
  btn.textContent = "Creating account...";

  const { error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        program,
        college: getCollege(program),
        thesis_stage: stage,
        collab_status: collabStatus,
        partner_contact: partnerContact,
        adviser_name: adviserName,
        role,
      },
    },
  });

  btn.disabled = false;
  btn.textContent = "Create account";

  if (error) {
    $("signup-error").textContent = error.message;
    return;
  }

  await sb.auth.signOut();
  form.reset();
  syncSignupRoleFields();
  setAuthMode("login");
  $("login-email").value = email;
  showToast(
    "Account created. Check your DLSAU inbox if confirmation is required, then sign in. Your adviser will verify your account.",
    "success"
  );
}

export async function establishSession(user) {
  const { data: profile, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    showToast("Could not load your ThesisLink profile. " + (error?.message || ""), "error");
    return false;
  }

  resetState();
  state.guest = false;
  state.user = user;
  state.profile = {
    ...profile,
    college: profile.college || getCollege(profile.program),
    interests: profile.interests || "app, students, mental health",
  };
  state.interests = state.profile.interests;

  document.body.classList.remove("is-guest");
  updateAccountChrome();
  await sessionCallbacks.onSignedIn();
  return true;
}

export async function enterGuestMode() {
  resetState();
  state.guest = true;
  document.body.classList.add("is-guest");
  updateAccountChrome();
  await sessionCallbacks.onSignedOut();
}

export async function handleLogout() {
  await sb.auth.signOut();
  await enterGuestMode();
  showToast("Signed out. Browsing in Guest mode.");
}

export function updateAccountChrome() {
  const p = state.profile;
  const isGuest = state.guest;
  const faculty = isFacultyOrAdmin();

  $("rail-avatar").textContent = isGuest ? "GR" : getInitials(p.full_name).replace(/\./g, "").slice(0, 2) || "DL";
  $("profile-display-name").textContent = isGuest ? "Guest Researcher" : p.full_name;

  if (isGuest) {
    $("profile-display-course").textContent = "Read-only archive access";
  } else if (faculty) {
    $("profile-display-course").textContent = `${p.role === "admin" ? "Admin" : "Faculty"} · ${p.verified ? "Verified" : "Pending"}`;
  } else {
    $("profile-display-course").textContent = `${p.program} (${p.thesis_stage})${p.verified ? "" : " · Pending"}`;
  }

  $("rail-signin-btn").hidden = !isGuest;
  $("rail-logout-btn").hidden = isGuest;
  $("drawer-toggle-btn").hidden = isGuest;
  $("rail-faculty-group").hidden = !faculty;

  const topPrimary = $("topbar-primary-btn");
  if (isGuest) {
    topPrimary.textContent = "Sign in with DLSAU";
    topPrimary.dataset.action = "auth";
    topPrimary.hidden = false;
  } else if (faculty) {
    topPrimary.textContent = "Open Adviser Inbox";
    topPrimary.dataset.action = "adviser";
    topPrimary.hidden = false;
  } else {
    topPrimary.textContent = "Post Proposal";
    topPrimary.dataset.action = "post-collab";
    topPrimary.hidden = false;
  }
}

export async function restoreSession() {
  if (!sb) {
    await enterGuestMode();
    return;
  }
  try {
    const { data } = await sb.auth.getSession();
    if (data && data.session && data.session.user) {
      const ok = await establishSession(data.session.user);
      if (ok) return;
    }
  } catch (err) {
    console.warn("restoreSession fallback to guest:", err.message);
  }
  await enterGuestMode();
}
