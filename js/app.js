/* ThesisLink Workspace Entrypoint & Orchestrator (main/app.html) */

import { PROGRAMS, ANY_PROGRAM, TAB_META, DEMO_THESES } from "./config.js";
import { state, isFacultyOrAdmin, getWaypoints } from "./state.js";
import { loadTheses, loadAllWorkspaceData } from "./api.js";
import { initAuth, openAuthModal, restoreSession, updateAccountChrome } from "./auth.js";
import { initFeed, renderFeed, openThesisPreview } from "./ui/feed.js";
import { initSuggestions, renderSuggestions } from "./ui/suggestions.js";
import { initCollab, renderCollabFeed, renderPostGate, renderMyWorkspace, openFlagDialog } from "./ui/collab.js";
import { initChat, renderNotifications, renderChat, toggleDrawer, closeDrawer } from "./ui/chat.js";
import { initSaved, renderSaved } from "./ui/saved.js";
import { initAdviser, renderAdviserInbox } from "./ui/adviser.js";
import { $, esc, showToast, closeDialog, icon } from "./utils.js";

function populateStaticSelects() {
  const progHtml = PROGRAMS.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
  const suProg = $("su-prog");
  if (suProg) suProg.innerHTML = progHtml;
  const upProg = $("up-program");
  if (upProg) upProg.innerHTML = progHtml;

  const partnerSel = $("post-partner");
  if (partnerSel) {
    partnerSel.innerHTML = [ANY_PROGRAM, ...PROGRAMS]
      .map((p) => `<option value="${esc(p)}">${esc(p)}</option>`)
      .join("");
  }

  const yearSel = $("home-year");
  if (yearSel) {
    for (let y = 2026; y >= 2020; y -= 1) {
      yearSel.insertAdjacentHTML("beforeend", `<option value="${y}">${y}</option>`);
    }
  }
}

/* ---------- RAIL & NAVIGATION ---------- */

function openRail() {
  $("app-rail")?.classList.add("is-open");
  $("rail-backdrop").hidden = false;
  $("rail-open-btn")?.setAttribute("aria-expanded", "true");
}

function closeRail() {
  $("app-rail")?.classList.remove("is-open");
  $("rail-backdrop").hidden = true;
  $("rail-open-btn")?.setAttribute("aria-expanded", "false");
}

export function switchTab(tabId) {
  if (!TAB_META[tabId]) tabId = "feed";

  if (state.guest && tabId !== "feed") {
    showToast("Sign in with your @dlsau.edu.ph account to unlock this section.");
    openAuthModal("login");
    return;
  }

  if (tabId === "adviser" && !isFacultyOrAdmin()) {
    showToast("Adviser Inbox is restricted to verified faculty and admin accounts.");
    return;
  }

  state.activeTab = tabId;

  document.querySelectorAll(".view").forEach((sec) => {
    const active = sec.id === `view-${tabId}`;
    sec.hidden = !active;
    sec.classList.toggle("is-active", active);
  });

  document.querySelectorAll(".rail__link[data-tab]").forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  const meta = TAB_META[tabId];
  $("page-title").textContent = meta.title;
  $("page-subtitle").textContent = meta.subtitle;

  closeRail();
}

/* ---------- SIGNATURE MOVE: WAYPOINT PUNCH-TRACK & STATUS BANNER ---------- */

function renderWaypoints() {
  const bar = $("waypoint-bar");
  if (!bar) return;
  const steps = getWaypoints();
  if (!steps.length) {
    bar.hidden = true;
    bar.innerHTML = "";
    return;
  }

  bar.hidden = false;
  bar.innerHTML = `<ol class="waypoint-list">
    ${steps
      .map((s, idx) => {
        const cls = s.status === "done" ? "is-done" : s.status === "current" ? "is-current" : "";
        const marker = s.status === "done" ? icon("check", 11) : String(idx + 1);
        return `<li class="waypoint ${cls}">
          <span class="waypoint__dot" aria-hidden="true">${marker}</span>
          <span>${esc(s.label)}</span>
        </li>`;
      })
      .join("")}
  </ol>`;
}

function renderStatusBanner() {
  const slot = $("status-banner");
  if (!slot) return;

  if (state.guest) {
    slot.innerHTML = `<div class="status-banner status-banner--info">
      <span class="status-banner__text">${icon("book", 16)}<span><strong>Guest archive mode.</strong> You can search DLSAU completed theses and LRC shelf locations. Sign in with <span class="mono">@dlsau.edu.ph</span> for PDFs, Title Suggestions, and Collaboration.</span></span>
      <button type="button" class="btn btn--primary btn--sm" data-open-signup>Create DLSAU account</button>
    </div>`;
    return;
  }

  if (!state.profile.verified) {
    slot.innerHTML = `<div class="status-banner status-banner--warn">
      <span class="status-banner__text">${icon("clock", 16)}<span><strong>Pending faculty verification.</strong> You can browse all tabs and save bookmarks, while posting, proposal reservation, requests, and chat remain locked until your adviser verifies your account.</span></span>
    </div>`;
    return;
  }

  slot.innerHTML = "";
}

/* ---------- MASTER RENDER & REFRESH ---------- */

function renderAll() {
  updateAccountChrome();
  renderWaypoints();
  renderStatusBanner();
  renderFeed();
  if (state.guest) return;
  renderSuggestions();
  renderCollabFeed();
  renderPostGate();
  renderMyWorkspace();
  renderSaved();
  renderNotifications();
  renderChat();
  if (isFacultyOrAdmin()) renderAdviserInbox();
}

async function refreshWorkspace() {
  if (state.guest) {
    await loadTheses();
    renderAll();
    return;
  }
  await loadAllWorkspaceData({
    onNewMessage: () => {
      renderChat();
    },
    onNotification: () => {
      renderNotifications();
      showToast("New ThesisLink notification received.");
    },
  });
  renderAll();
}

/* ---------- URL DEEP-LINKING FROM LANDING PAGE ---------- */

function applyQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get("q");
  if (q && $("home-search")) {
    $("home-search").value = q;
  }
  const college = params.get("college");
  if (college && $("home-college")) {
    $("home-college").value = college;
  }
  const auth = params.get("auth");
  if ((auth === "login" || auth === "signup") && state.guest) {
    openAuthModal(auth);
  }
  const tab = params.get("tab");
  if (tab && TAB_META[tab] && !state.guest) {
    switchTab(tab);
  }
}

/* ---------- BOOTSTRAP ---------- */

document.addEventListener("DOMContentLoaded", async () => {
  populateStaticSelects();

  // Rail & dialog chrome listeners
  $("rail-open-btn")?.addEventListener("click", openRail);
  $("rail-close-btn")?.addEventListener("click", closeRail);
  $("rail-backdrop")?.addEventListener("click", closeRail);

  document.querySelectorAll(".rail__link[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  $("topbar-primary-btn")?.addEventListener("click", () => {
    const act = $("topbar-primary-btn").dataset.action;
    if (act === "auth") openAuthModal("login");
    else if (act === "adviser") switchTab("adviser");
    else switchTab("post-collab");
  });

  $("status-banner")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-signup]")) {
      openAuthModal("signup");
    }
  });

  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => closeDialog(btn.dataset.closeDialog));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeRail();
      closeDrawer();
    }
  });

  // Wire feature modules
  initAuth({
    onSignedIn: async () => {
      switchTab("feed");
      await refreshWorkspace();
      state.pollTimer = setInterval(refreshWorkspace, 25000);
      applyQueryParams();
    },
    onSignedOut: async () => {
      closeDrawer();
      switchTab("feed");
      await loadTheses();
      renderAll();
      applyQueryParams();
    },
  });

  initFeed({
    onSavedChange: () => renderSaved(),
    onFlagRequest: (type, id, title) => openFlagDialog(type, id, title),
    onRequireAuth: () => openAuthModal("login"),
  });

  initSuggestions({
    onRefresh: refreshWorkspace,
    onSavedChange: () => renderSaved(),
    onFlagRequest: (type, id, title) => openFlagDialog(type, id, title),
  });

  initCollab({
    onRefresh: refreshWorkspace,
    onSavedChange: () => renderSaved(),
    onSwitchTab: switchTab,
    onOpenChat: () => toggleDrawer("msg"),
  });

  initChat({
    onRefresh: refreshWorkspace,
    onSwitchTab: switchTab,
  });

  initSaved({
    onOpenThesis: (id) => openThesisPreview(id),
    onSwitchTab: switchTab,
    onRemoved: () => {
      renderFeed();
      renderSuggestions();
      renderCollabFeed();
    },
  });

  initAdviser({
    onRefresh: refreshWorkspace,
  });

  // Render immediate archive snapshot on first paint before live Supabase session resolves
  state.theses = [...DEMO_THESES];
  renderAll();

  await restoreSession();
});
