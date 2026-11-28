/* Slide-Over Notifications, Incoming Request Lock & Realtime Partnership Chat */

import { state, canCollaborate, getLockReason } from "../state.js";
import {
  acceptCollabRequest,
  declineCollabRequest,
  sendChatMessage,
  markAllNotificationsRead,
} from "../api.js";
import { $, esc, formatTime, showToast, openDialog, closeDialog } from "../utils.js";

let handlers = {
  onRefresh: async () => {},
  onSwitchTab: () => {},
};

export function initChat(cb) {
  handlers = { ...handlers, ...cb };

  $("drawer-toggle-btn")?.addEventListener("click", () => toggleDrawer());
  $("drawer-close-btn")?.addEventListener("click", () => closeDrawer());
  $("drawer-tab-notif")?.addEventListener("click", () => switchDrawerTab("notif"));
  $("drawer-tab-msg")?.addEventListener("click", () => switchDrawerTab("msg"));

  $("mark-notifs-read-btn")?.addEventListener("click", async () => {
    await markAllNotificationsRead();
    renderNotifications();
    showToast("Notifications marked as read.");
  });

  $("notif-list")?.addEventListener("click", async (e) => {
    const acceptBtn = e.target.closest("[data-accept-req]");
    const declineBtn = e.target.closest("[data-decline-req]");
    const navBtn = e.target.closest("[data-notif-tab]");

    if (acceptBtn) {
      askLockPartnership(Number(acceptBtn.dataset.acceptReq));
    } else if (declineBtn) {
      await handleDecline(Number(declineBtn.dataset.declineReq), declineBtn);
    } else if (navBtn) {
      closeDrawer();
      handlers.onSwitchTab(navBtn.dataset.notifTab);
    }
  });

  $("confirm-lock-btn")?.addEventListener("click", handleConfirmLock);
  $("chat-form")?.addEventListener("submit", handleSendMessage);
}

export function toggleDrawer(forceTab = null) {
  if (state.guest) return;
  const drawer = $("chat-drawer");
  if (!drawer) return;
  const willOpen = forceTab ? true : drawer.hidden;
  drawer.hidden = !willOpen;
  if (forceTab) switchDrawerTab(forceTab);
  if (willOpen) {
    renderNotifications();
    renderChat();
  }
}

export function closeDrawer() {
  const drawer = $("chat-drawer");
  if (drawer) drawer.hidden = true;
}

export function switchDrawerTab(tab) {
  const isNotif = tab === "notif";
  $("drawer-tab-notif").classList.toggle("is-active", isNotif);
  $("drawer-tab-msg").classList.toggle("is-active", !isNotif);
  $("drawer-tab-notif").setAttribute("aria-selected", String(isNotif));
  $("drawer-tab-msg").setAttribute("aria-selected", String(!isNotif));
  $("drawer-body-notif").hidden = !isNotif;
  $("drawer-body-msg").hidden = isNotif;
  if (!isNotif) {
    const box = $("chat-box");
    if (box) box.scrollTop = box.scrollHeight;
  }
}

export function renderNotifications() {
  if (state.guest) return;
  const list = $("notif-list");
  if (!list) return;

  const incomingHtml = state.incomingRequests
    .map(
      (r) => `<div class="notif-card is-unread">
        <p><strong>${esc(r.requester_initials)} (${esc(r.requester_program)})</strong> requested to partner on “${esc(r.collab_posts?.title || "your post")}”.</p>
        <div class="notif-card__actions">
          <button type="button" class="btn btn--primary btn--sm" data-accept-req="${r.id}">Accept &amp; Lock</button>
          <button type="button" class="btn btn--secondary btn--sm" data-decline-req="${r.id}">Decline</button>
        </div>
      </div>`
    )
    .join("");

  const systemHtml = state.notifications
    .map(
      (n) => `<div class="notif-card ${n.read ? "" : "is-unread"}">
        <p><strong>${esc(n.title)}</strong></p>
        <p class="ledger-sub">${esc(n.body || "")}</p>
        ${
          n.link_tab
            ? `<div class="notif-card__actions"><button type="button" class="text-btn" data-notif-tab="${esc(n.link_tab)}">Open view</button></div>`
            : ""
        }
      </div>`
    )
    .join("");

  list.innerHTML =
    incomingHtml + systemHtml ||
    `<div class="empty-state"><strong>All caught up</strong><p>Incoming partner requests, waitlist promotions, and adviser sign-offs appear here in real time.</p></div>`;

  const unreadCount =
    state.incomingRequests.length + state.notifications.filter((n) => !n.read).length;
  const badge = $("notif-badge");
  if (badge) {
    badge.textContent = String(unreadCount);
    badge.hidden = unreadCount === 0;
  }
}

function askLockPartnership(requestId) {
  if (!canCollaborate()) {
    showToast(getLockReason());
    return;
  }
  const req = state.incomingRequests.find((r) => r.id === requestId);
  if (!req) return;
  state.lockRequestId = requestId;
  $("lock-text").textContent = `You are locking a Thesis 1 partnership with ${req.requester_initials} (${req.requester_program}) for “${req.collab_posts?.title || "this proposal"}”.`;
  openDialog("lock-dialog");
}

async function handleConfirmLock() {
  if (!state.lockRequestId) return;
  const btn = $("confirm-lock-btn");
  btn.disabled = true;
  btn.textContent = "Locking...";

  const { error } = await acceptCollabRequest(state.lockRequestId);

  btn.disabled = false;
  btn.textContent = "Lock partnership";
  closeDialog("lock-dialog");

  if (error) {
    showToast(error.message, "error");
    return;
  }

  state.lockRequestId = null;
  showToast("Partnership locked. Real-time chat is now open.", "success");
  await handlers.onRefresh();
  toggleDrawer("msg");
}

async function handleDecline(requestId, btn) {
  btn.disabled = true;
  const { error } = await declineCollabRequest(requestId);
  btn.disabled = false;
  if (error) {
    showToast(error.message, "error");
    return;
  }
  showToast("Request declined.");
  await handlers.onRefresh();
}

/* ---------- REALTIME PARTNERSHIP CHAT ---------- */

export function renderChat() {
  if (state.guest) return;
  const box = $("chat-box");
  const input = $("chat-input");
  const sendBtn = $("chat-send-btn");
  if (!box) return;

  const hasPart = Boolean(state.partnership);
  input.disabled = !hasPart;
  sendBtn.disabled = !hasPart;

  if (!hasPart) {
    box.innerHTML = `<div class="chat-msg chat-msg--sys">Partnership chat unlocks once you and a Thesis 1 co-researcher confirm and lock a partnership.</div>`;
    return;
  }

  const p = state.partnership;
  const partnerLabel = state.user.id === p.owner_id ? p.partner_initials : p.owner_initials;

  const headerMsg = `<div class="chat-msg chat-msg--sys">Locked team with <strong>${esc(partnerLabel || "Partner")}</strong> for “${esc(p.title)}”. Use chat to coordinate scope and confirm with both advisers.</div>`;

  const msgsHtml = state.messages
    .map((m) => {
      const mine = m.sender_id === state.user.id;
      return `<div class="chat-msg ${mine ? "chat-msg--out" : "chat-msg--in"}">
        <div><strong>${mine ? "You" : esc(partnerLabel || "Partner")}:</strong> ${esc(m.body)}</div>
        <span class="chat-msg__time mono">${esc(formatTime(m.created_at))}</span>
      </div>`;
    })
    .join("");

  box.innerHTML = headerMsg + msgsHtml;
  box.scrollTop = box.scrollHeight;
}

async function handleSendMessage(e) {
  e.preventDefault();
  if (!state.partnership) return;
  const input = $("chat-input");
  const body = input.value.trim();
  if (!body) return;

  input.value = "";
  const { data, error } = await sendChatMessage(state.partnership.id, body);
  if (error) {
    showToast(error.message, "error");
    input.value = body;
    return;
  }
  if (data && !state.messages.some((m) => m.id === data.id)) {
    state.messages.push(data);
  }
  renderChat();
}
