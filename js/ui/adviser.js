/* View 7: Adviser & Admin Inbox
   - Pending Account Verification
   - Dual-Adviser Partnership & Proposal Reservation Approvals
   - Flagged Content Moderation
   - LRC Thesis + Supabase Storage PDF Uploader */

import { state, isFacultyOrAdmin } from "../state.js";
import {
  verifyUserProfile,
  recordAdviserDecision,
  resolveContentFlag,
  uploadThesisWithPdf,
} from "../api.js";
import { $, esc, formatShortDate, showToast, clearFormErrors, setFieldError, icon } from "../utils.js";

let handlers = {
  onRefresh: async () => {},
};

export function initAdviser(cb) {
  handlers = { ...handlers, ...cb };

  document.querySelectorAll("[data-adv-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchAdviserSubtab(btn.dataset.advTab));
  });

  $("adviser-verify-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-verify-uid]");
    if (!btn) return;
    btn.disabled = true;
    const uid = btn.dataset.verifyUid;
    const nextVal = btn.dataset.verifyVal === "true";
    const { error } = await verifyUserProfile(uid, nextVal);
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast(nextVal ? "Account verified." : "Account set back to pending.", "success");
    await handlers.onRefresh();
  });

  $("adviser-partnerships-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-part-decision]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await recordAdviserDecision({
      targetType: "partnership",
      targetId: Number(btn.dataset.partId),
      slot: btn.dataset.slot,
      decision: btn.dataset.partDecision,
      notes: btn.dataset.partDecision === "approved" ? "Approved via Adviser Inbox." : "Please refine scope with adviser.",
    });
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast("Partnership adviser stamp recorded.", "success");
    await handlers.onRefresh();
  });

  $("adviser-reservations-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-resv-decision]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await recordAdviserDecision({
      targetType: "reservation",
      targetId: Number(btn.dataset.resvId),
      slot: "owner",
      decision: btn.dataset.resvDecision,
      notes: btn.dataset.resvDecision === "approved" ? "Topic adoption approved." : "Declined by adviser.",
    });
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast("Proposal reservation review recorded.", "success");
    await handlers.onRefresh();
  });

  $("adviser-flags-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-flag-action]");
    if (!btn) return;
    btn.disabled = true;
    const flagId = Number(btn.dataset.flagId);
    const hide = btn.dataset.flagAction === "hide";
    const status = btn.dataset.flagAction === "dismiss" ? "dismissed" : "resolved";
    const { error } = await resolveContentFlag(flagId, status, hide);
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast(hide ? "Flag resolved and listing hidden." : `Flag marked ${status}.`, "success");
    await handlers.onRefresh();
  });

  $("thesis-upload-form")?.addEventListener("submit", handleThesisUpload);
}

function switchAdviserSubtab(key) {
  document.querySelectorAll("[data-adv-tab]").forEach((btn) => {
    const active = btn.dataset.advTab === key;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  ["verify", "approvals", "flags", "upload"].forEach((id) => {
    const panel = $(`adv-panel-${id}`);
    if (panel) panel.hidden = id !== key;
  });
}

export function renderAdviserInbox() {
  if (!isFacultyOrAdmin()) return;

  const pendingAccounts = state.pendingProfiles.filter((p) => !p.verified);
  const pendingPartnerships = state.adviserPartnerships.filter(
    (p) => p.owner_adviser_status !== "approved" || p.partner_adviser_status !== "approved"
  );
  const activeReservations = state.adviserReservations.filter((r) => r.status === "reserved");
  const openFlags = state.openFlags.filter((f) => f.status === "open");

  const totalPending =
    pendingAccounts.length + pendingPartnerships.length + activeReservations.length + openFlags.length;

  const railBadge = $("rail-adviser-count");
  if (railBadge) {
    railBadge.textContent = String(totalPending);
    railBadge.hidden = totalPending === 0;
  }

  $("adv-cnt-verify").textContent = String(pendingAccounts.length);
  $("adv-cnt-approvals").textContent = String(pendingPartnerships.length + activeReservations.length);
  $("adv-cnt-flags").textContent = String(openFlags.length);

  // 1. Account Verification Queue
  $("adviser-verify-list").innerHTML = state.pendingProfiles.length
    ? state.pendingProfiles
        .map(
          (u) => `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(u.full_name)}</h3>
              <p class="ledger-sub">${esc(u.email || "DLSAU account")} · ${esc(u.program)} (${esc(u.thesis_stage)})</p>
              <p class="ledger-body">Adviser listed: ${esc(u.adviser_name || "None specified")} · Role: ${esc(u.role)}</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge ${u.verified ? "badge--ok" : "badge--warn"}">${
                  u.verified ? "Verified" : "Pending verification"
                }</span>
                <div class="ledger-meta-line mono"><span>Joined</span><span>${esc(formatShortDate(u.created_at))}</span></div>
              </div>
              <div class="ledger-actions">
                ${
                  u.verified
                    ? `<button type="button" class="btn btn--secondary btn--sm" data-verify-uid="${u.id}" data-verify-val="false">Set pending</button>`
                    : `<button type="button" class="btn btn--primary btn--sm" data-verify-uid="${u.id}" data-verify-val="true">Verify account</button>`
                }
              </div>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state">${icon("shield", 22)}<strong>No accounts in directory</strong><p>Registered DLSAU students appear here for verification.</p></div>`;

  // 2. Dual-Adviser Partnerships
  $("adviser-partnerships-list").innerHTML = state.adviserPartnerships.length
    ? state.adviserPartnerships
        .map((p) => {
          const dual = p.owner_adviser_status === "approved" && p.partner_adviser_status === "approved";
          return `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(p.title)}</h3>
              <p class="ledger-sub">Owner: <strong>${esc(p.owner_initials)}</strong> (${esc(p.owner_program || "")}) · Partner: <strong>${esc(p.partner_initials)}</strong> (${esc(p.partner_program || "")})</p>
              <div class="chip-row">
                <span class="badge ${p.owner_adviser_status === "approved" ? "badge--ok" : "badge--warn"}">Adviser A: ${esc(p.owner_adviser_status)}</span>
                <span class="badge ${p.partner_adviser_status === "approved" ? "badge--ok" : "badge--warn"}">Adviser B: ${esc(p.partner_adviser_status)}</span>
              </div>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge ${dual ? "badge--ok" : "badge--info"}">${dual ? "Dual Approved" : "Awaiting Sign-off"}</span>
              </div>
              <div class="ledger-actions">
                ${
                  p.owner_adviser_status !== "approved"
                    ? `<button type="button" class="btn btn--primary btn--sm" data-part-id="${p.id}" data-slot="owner" data-part-decision="approved">Approve Slot A</button>`
                    : ""
                }
                ${
                  p.partner_adviser_status !== "approved"
                    ? `<button type="button" class="btn btn--primary btn--sm" data-part-id="${p.id}" data-slot="partner" data-part-decision="approved">Approve Slot B</button>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("")
    : `<div class="empty-state"><strong>No locked partnerships yet</strong><p>Locked Thesis 1 pairs appear here for dual-adviser sign-off.</p></div>`;

  // 3. Reserved Proposals
  $("adviser-reservations-list").innerHTML = activeReservations.length
    ? activeReservations
        .map(
          (r) => `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(r.proposals?.title || `Proposal #${r.proposal_id}`)}</h3>
              <p class="ledger-sub">Holder: <strong>${esc(r.student_initials || "Student")}</strong> (${esc(r.student_program || "")})</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge badge--warn">Reserved · Pending review</span>
              </div>
              <div class="ledger-actions">
                <button type="button" class="btn btn--primary btn--sm" data-resv-id="${r.id}" data-resv-decision="approved">Approve</button>
                <button type="button" class="btn btn--danger btn--sm" data-resv-id="${r.id}" data-resv-decision="declined">Decline</button>
              </div>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state"><strong>No pending proposal reservations</strong><p>Active Thesis 1 proposal reservations appear here for approval.</p></div>`;

  // 4. Flagged Content Queue
  $("adviser-flags-list").innerHTML = openFlags.length
    ? openFlags
        .map(
          (f) => `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(f.reason)}</h3>
              <p class="ledger-sub mono">${esc(f.target_type.toUpperCase())} #${f.target_id} · Flagged ${esc(formatShortDate(f.created_at))}</p>
              <p class="ledger-body">${esc(f.details || "No additional notes provided.")}</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge badge--err">Open flag</span>
              </div>
              <div class="ledger-actions">
                ${
                  f.target_type === "post"
                    ? `<button type="button" class="btn btn--danger btn--sm" data-flag-id="${f.id}" data-flag-action="hide">Hide post</button>`
                    : ""
                }
                <button type="button" class="btn btn--secondary btn--sm" data-flag-id="${f.id}" data-flag-action="resolve">Resolve</button>
                <button type="button" class="btn btn--ghost btn--sm" data-flag-id="${f.id}" data-flag-action="dismiss">Dismiss</button>
              </div>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state">${icon("flag", 22)}<strong>No open flags</strong><p>Flagged collaboration posts, proposals, or repository records appear here for faculty moderation.</p></div>`;
}

async function handleThesisUpload(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);

  const title = $("up-title").value.trim();
  const authors = $("up-authors").value.trim();
  const abstract = $("up-abstract").value.trim();
  const pdfFile = $("up-pdf").files?.[0] || null;

  if (title.length < 6) {
    setFieldError("up-title", "Enter the full thesis title.");
    return;
  }
  if (!authors) {
    setFieldError("up-authors", "Enter the author names.");
    return;
  }
  if (abstract.length < 20) {
    setFieldError("up-abstract", "Enter a brief abstract (at least 20 characters).");
    return;
  }

  const btn = $("up-submit-btn");
  btn.disabled = true;
  btn.textContent = pdfFile ? "Uploading PDF & saving..." : "Saving record...";

  const { error } = await uploadThesisWithPdf({
    title,
    authors,
    program: $("up-program").value,
    year: $("up-year").value,
    abstract,
    keywords: $("up-keywords").value.trim(),
    shelfLocation: $("up-shelf").value.trim(),
    featured: $("up-featured").checked,
    pdfFile,
  });

  btn.disabled = false;
  btn.textContent = "Save thesis record";

  if (error) {
    showToast(error.message, "error");
    return;
  }

  form.reset();
  showToast("Thesis added to DLSAU repository.", "success");
  await handlers.onRefresh();
}
