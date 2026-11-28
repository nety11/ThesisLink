/* Views 3, 4 & 5: Collaboration Feed, Post Proposal + Similar Topic Alert,
   My Workspace (Locked Partnership + Dual-Adviser Stamps + Withdraw/Close) & Flagging */

import { TERM, ANY_PROGRAM, STAGE_T1, SIMILARITY_THRESHOLD } from "../config.js";
import { state, canCollaborate, getLockReason } from "../state.js";
import {
  toggleSavedItem,
  sendCollabRequest,
  withdrawCollabRequest,
  createCollabPost,
  closeCollabPost,
  withdrawProposalReservation,
  submitContentFlag,
  saveUserInterests,
} from "../api.js";
import {
  $,
  esc,
  tokenize,
  jaccard,
  overlapTokens,
  formatShortDate,
  showToast,
  openDialog,
  closeDialog,
  clearFormErrors,
  setFieldError,
  icon,
} from "../utils.js";

let handlers = {
  onRefresh: async () => {},
  onSavedChange: () => {},
  onSwitchTab: () => {},
  onOpenChat: () => {},
};

export function initCollab(cb) {
  handlers = { ...handlers, ...cb };

  $("user-interests")?.addEventListener("input", () => {
    state.interests = $("user-interests").value;
    renderCollabFeed();
  });

  $("save-interests-btn")?.addEventListener("click", async () => {
    state.interests = $("user-interests").value.trim();
    await saveUserInterests(state.interests);
    showToast("Research interests saved to your profile.", "success");
    renderCollabFeed();
  });

  $("collab-feed-container")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-collab-action]");
    if (!btn) return;
    const action = btn.dataset.collabAction;
    const id = Number(btn.dataset.id);

    if (action === "request") {
      await handleSendRequest(id, btn);
    } else if (action === "save") {
      const { saved, error } = await toggleSavedItem("c", id);
      if (error) {
        showToast(error.message, "error");
        return;
      }
      showToast(saved ? "Collaboration post saved." : "Removed from Saved.");
      renderCollabFeed();
      handlers.onSavedChange();
    } else if (action === "flag") {
      const post = state.posts.find((p) => p.id === id);
      if (post) openFlagDialog("post", post.id, post.title);
    }
  });

  $("collab-post-form")?.addEventListener("submit", handlePostSubmit);
  $("proceed-publish-btn")?.addEventListener("click", proceedPublishPost);

  $("my-posts-container")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-close-post]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await closeCollabPost(Number(btn.dataset.closePost));
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast("Collaboration post closed.");
    await handlers.onRefresh();
  });

  $("my-reqs-container")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-withdraw-req]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await withdrawCollabRequest(Number(btn.dataset.withdrawReq));
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast("Collaboration request withdrawn.");
    await handlers.onRefresh();
  });

  $("my-reservations-container")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-withdraw-res]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await withdrawProposalReservation(Number(btn.dataset.withdrawRes));
    btn.disabled = false;
    if (error) {
      showToast(error.message, "error");
      return;
    }
    showToast("Proposal reservation withdrawn. Next waitlisted student promoted if queued.");
    await handlers.onRefresh();
  });

  $("my-partnership-panel")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-chat]")) {
      handlers.onOpenChat();
    }
  });

  $("flag-form")?.addEventListener("submit", handleSubmitFlag);
}

/* ---------- COLLABORATION FEED ---------- */

function getEligibilityBlock(post) {
  if (post.mine) return "Your own post";
  if (post.ownerStage !== STAGE_T1) return "Not in Thesis 1";
  if (post.term !== TERM) return "Different term";
  if (post.team === "Duo") return "Team is full";
  if (post.defended) return "Already defended";
  if (post.needs !== ANY_PROGRAM && post.needs !== state.profile.program) {
    return "Needs another program";
  }
  return "";
}

export function renderCollabFeed() {
  if (state.guest) return;
  const container = $("collab-feed-container");
  if (!container) return;

  const interestInput = $("user-interests");
  if (interestInput && !interestInput.value && state.interests) {
    interestInput.value = state.interests;
  }

  const interests = (state.interests || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const visible = state.posts
    .filter((c) => !getEligibilityBlock(c))
    .map((c) => {
      const corpus = tokenize(`${c.title} ${c.keywords} ${c.description}`);
      const hits = interests.filter((phrase) => {
        const pt = tokenize(phrase);
        return pt.length > 0 && pt.every((t) => corpus.includes(t));
      });
      const programFit = c.needs === ANY_PROGRAM ? 0.5 : 1;
      const interestFit = interests.length ? hits.length / interests.length : 0;
      const score = Math.round(100 * (0.5 * programFit + 0.5 * interestFit));
      return { c, hits, score };
    })
    .sort((a, b) => b.score - a.score);

  const banner = $("collab-banner");
  if (state.partnership) {
    banner.innerHTML = `<div class="status-banner status-banner--ok" style="margin:0 0 16px">
      <span class="status-banner__text">${icon("lock", 16)}<span><strong>Partnered and locked</strong> for “${esc(state.partnership.title)}”. Partners cannot be swapped this term.</span></span>
    </div>`;
  } else if (!canCollaborate()) {
    banner.innerHTML = `<div class="status-banner status-banner--warn" style="margin:0 0 16px">
      <span class="status-banner__text">${icon("alert", 16)}<span>${esc(getLockReason())}</span></span>
    </div>`;
  } else {
    banner.innerHTML = "";
  }

  if (!visible.length) {
    container.innerHTML = `<div class="empty-state">
      ${icon("users", 22)}
      <strong>No eligible collaboration posts match right now</strong>
      <p>Adjust your interests above, or publish your own Thesis 1 proposal to recruit a partner from another college.</p>
    </div>`;
  } else {
    container.innerHTML = visible
      .map(({ c, hits, score }) => {
        const existingReq = state.myRequests.find(
          (r) => r.post_id === c.id && r.status !== "withdrawn"
        );
        const st = existingReq?.status || "";
        const disabled = !canCollaborate() || Boolean(st);
        const btnLabel = st
          ? st === "pending"
            ? "Request sent"
            : st[0].toUpperCase() + st.slice(1)
          : "Send Request";
        const isSaved = Boolean(state.saved["c" + c.id]);

        return `<article class="ledger-row">
          <div class="ledger-main">
            <h3 class="ledger-title">${esc(c.title)}</h3>
            <p class="ledger-sub">Posted by <strong>${esc(c.ownerInitials)}</strong> (${esc(c.ownerProgram)}) · ${esc(c.term)}</p>
            <p class="ledger-body">${esc(c.description)}</p>
            <div class="ledger-why">
              ${c.needs === ANY_PROGRAM ? "Open to any DLSAU program" : `Seeking ${esc(c.needs)} (your program)`}
              ${hits.length ? ` · Shared interests: ${esc(hits.join(", "))}` : ""}
            </div>
          </div>
          <div class="ledger-rail">
            <div class="ledger-meta">
              <span class="ledger-score">${score}% match</span>
              <div class="ledger-meta-line mono"><span>Capacity</span><span>1/2 seats (${esc(c.team)})</span></div>
              <div class="ledger-meta-line mono"><span>Area</span><span>${esc(c.area || "General")}</span></div>
            </div>
            <div class="ledger-actions">
              <button type="button" class="btn btn--primary btn--sm" data-collab-action="request" data-id="${c.id}" ${
                disabled ? "disabled" : ""
              }>${esc(btnLabel)}</button>
              <button type="button" class="btn btn--secondary btn--sm" data-collab-action="save" data-id="${c.id}">${
                isSaved ? "Saved" : "Save"
              }</button>
              <button type="button" class="btn btn--ghost btn--sm" data-collab-action="flag" data-id="${c.id}">Flag</button>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  const hiddenCount = Math.max(0, state.posts.length - visible.length);
  $("collab-hidden-note").textContent =
    `${hiddenCount} other open listing(s) hidden by Thesis 1 eligibility filters (program requirement, term, defense status, or full team capacity).`;
}

async function handleSendRequest(postId, btn) {
  if (!canCollaborate()) {
    showToast(getLockReason());
    return;
  }
  btn.disabled = true;
  const { error } = await sendCollabRequest(postId);
  btn.disabled = false;
  if (error) {
    showToast(error.message, "error");
    return;
  }
  showToast("Collaboration request sent. You will be notified when the owner responds.", "success");
  await handlers.onRefresh();
}

/* ---------- POST PROPOSAL + SIMILAR TOPIC ALERT ---------- */

export function renderPostGate() {
  const gate = $("post-collab-gate");
  const prog = $("post-prog");
  const submitBtn = $("publish-post-btn");
  if (prog && !state.guest) prog.value = state.profile.program;
  if (!gate || state.guest) return;

  if (!canCollaborate()) {
    gate.innerHTML = `<div class="status-banner status-banner--warn" style="margin:0 0 16px">
      <span class="status-banner__text">${icon("alert", 16)}<span>${esc(getLockReason())}</span></span>
    </div>`;
    if (submitBtn) submitBtn.disabled = true;
  } else {
    gate.innerHTML = "";
    if (submitBtn) submitBtn.disabled = false;
  }
}

function handlePostSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);

  if (!canCollaborate()) {
    showToast(getLockReason());
    return;
  }

  const title = $("post-title").value.trim();
  const area = $("post-area").value.trim();
  const description = $("post-desc").value.trim();
  const needs = $("post-partner").value;

  if (title.length < 10) {
    setFieldError("post-title", "Enter a descriptive thesis title (at least 10 characters).");
    return;
  }
  if (!area) {
    setFieldError("post-area", "Enter your research area or comma-separated keywords.");
    return;
  }
  if (description.length < 20) {
    setFieldError("post-desc", "Describe your project scope and partner role (at least 20 characters).");
    return;
  }

  state.pendingPost = { title, area, description, needs };

  const queryToks = tokenize(title);
  const corpus = [
    ...state.theses.map((t) => ({ title: t.title, source: `Completed Thesis · ${t.program} (${t.year})` })),
    ...state.proposals.map((p) => ({ title: p.title, source: `Faculty Proposal · ${p.fromAuthors || "Archive"}` })),
    ...state.posts.map((c) => ({ title: c.title, source: `Active Collab Post · ${c.ownerProgram}` })),
  ];

  const matches = corpus
    .map((item) => {
      const targetToks = tokenize(item.title);
      const score = jaccard(queryToks, targetToks);
      return { ...item, score, shared: overlapTokens(queryToks, targetToks) };
    })
    .filter((m) => m.score >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  if (!matches.length) {
    proceedPublishPost();
    return;
  }

  $("similar-list").innerHTML = matches
    .map((m) => {
      const pct = Math.round(m.score * 100);
      return `<div class="similar-card">
        <div class="similar-card__head">
          <strong>“${esc(m.title)}”</strong>
          <span class="badge badge--warn mono">${pct}% overlap</span>
        </div>
        <div class="similar-bar"><div class="similar-bar__fill" style="width:${pct}%"></div></div>
        <p class="ledger-sub">${esc(m.source)}</p>
        <div class="chip-row">
          ${m.shared.map((tok) => `<span class="chip mono">${esc(tok)}</span>`).join("")}
        </div>
      </div>`;
    })
    .join("");

  openDialog("similar-dialog");
}

async function proceedPublishPost() {
  closeDialog("similar-dialog");
  const p = state.pendingPost;
  if (!p) return;

  const btn = $("publish-post-btn");
  btn.disabled = true;
  btn.textContent = "Publishing...";

  const { error } = await createCollabPost({
    title: p.title,
    area: p.area,
    description: p.description,
    needs: p.needs,
    keywords: p.area,
  });

  btn.disabled = false;
  btn.textContent = "Screen similarity & publish";

  if (error) {
    showToast(error.message, "error");
    return;
  }

  state.pendingPost = null;
  $("collab-post-form").reset();
  $("post-prog").value = state.profile.program;
  showToast("Collaboration proposal published.", "success");
  await handlers.onRefresh();
  handlers.onSwitchTab("my-workspace");
}

/* ---------- MY WORKSPACE (PARTNERSHIP, RESERVATIONS, POSTS, REQUESTS) ---------- */

function formatStampBadge(status) {
  if (status === "approved") return '<span class="badge badge--ok">Approved</span>';
  if (status === "revision_requested") return '<span class="badge badge--err">Revision requested</span>';
  return '<span class="badge badge--warn">Pending sign-off</span>';
}

export function renderMyWorkspace() {
  if (state.guest) return;

  // 1. Locked Partnership & Dual-Adviser Panel
  const partWrap = $("my-partnership-panel");
  if (state.partnership) {
    const p = state.partnership;
    const isOwner = p.owner_id === state.user.id;
    const dualDone =
      p.owner_adviser_status === "approved" && p.partner_adviser_status === "approved";

    partWrap.innerHTML = `<section class="partnership-card" aria-label="Locked thesis partnership">
      <div class="partnership-card__head">
        <div>
          <span class="badge ${dualDone ? "badge--ok" : "badge--info"}">${
            dualDone ? "Dual-Adviser Approved" : "Locked Partnership · Awaiting Dual-Adviser Sign-off"
          }</span>
          <h2>${esc(p.title)}</h2>
        </div>
        <button type="button" class="btn btn--primary btn--sm" data-open-chat>Open Partner Chat</button>
      </div>
      <div class="pairing-diagram">
        <div class="pairing-node">
          <span class="mono">PROPOSAL OWNER ${isOwner ? "(YOU)" : ""}</span>
          <strong>${esc(p.owner_initials || "Student A")}</strong>
          <span>${esc(p.owner_program || "DLSAU Program")}</span>
        </div>
        <div class="pairing-node">
          <span class="mono">LOCKED PARTNER ${!isOwner ? "(YOU)" : ""}</span>
          <strong>${esc(p.partner_initials || "Student B")}</strong>
          <span>${esc(p.partner_program || "DLSAU Program")}</span>
        </div>
        <div class="pairing-node">
          <span class="mono">LOCKED DATE</span>
          <strong>${esc(formatShortDate(p.created_at) || "Current Term")}</strong>
          <span>${esc(TERM)}</span>
        </div>
      </div>
      <div class="adviser-stamps">
        <div class="stamp-box">
          <div>
            <strong>Owner Adviser Sign-off</strong>
            <div class="ledger-sub">${esc(p.owner_adviser_notes || "Awaiting faculty review in Adviser Inbox")}</div>
          </div>
          ${formatStampBadge(p.owner_adviser_status)}
        </div>
        <div class="stamp-box">
          <div>
            <strong>Partner Adviser Sign-off</strong>
            <div class="ledger-sub">${esc(p.partner_adviser_notes || "Awaiting faculty review in Adviser Inbox")}</div>
          </div>
          ${formatStampBadge(p.partner_adviser_status)}
        </div>
      </div>
    </section>`;
  } else {
    partWrap.innerHTML = "";
  }

  // 2. Adopted Proposals & Waitlists
  const resvEl = $("my-reservations-container");
  $("my-resv-count").textContent = `${state.myReservations.length} active`;
  resvEl.innerHTML = state.myReservations.length
    ? state.myReservations
        .map((r) => {
          const title = r.proposals?.title || `Proposal #${r.proposal_id}`;
          const badgeCls =
            r.status === "approved" ? "badge--ok" : r.status === "reserved" ? "badge--info" : "badge--warn";
          const slotText =
            r.status === "approved"
              ? "Approved"
              : r.status === "reserved"
              ? "Active reservation holder"
              : `Waitlist Queue #${r.queue_position}`;
          return `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(title)}</h3>
              <p class="ledger-sub">${esc(r.adviser_notes || "Submitted for faculty adviser review.")}</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge ${badgeCls}">${esc(slotText)}</span>
              </div>
              <div class="ledger-actions">
                ${
                  r.status !== "approved"
                    ? `<button type="button" class="btn btn--danger btn--sm" data-withdraw-res="${r.id}">Withdraw</button>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("")
    : `<div class="empty-state"><strong>No adopted proposals yet</strong><p>Browse Title Suggestions to reserve an available faculty-approved topic or join a waitlist.</p></div>`;

  // 3. My Collaboration Posts
  const postsEl = $("my-posts-container");
  $("my-posts-count").textContent = `${state.myPosts.length} post${state.myPosts.length === 1 ? "" : "s"}`;
  postsEl.innerHTML = state.myPosts.length
    ? state.myPosts
        .map((p) => {
          const badgeCls =
            p.status === "Open" ? "badge--ok" : p.status === "Partnered" ? "badge--info" : "badge--neutral";
          return `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(p.title)}</h3>
              <p class="ledger-sub">Needs: ${esc(p.needs)} · ${esc(p.area || "General")}</p>
              <p class="ledger-body">${esc(p.description || "")}</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge ${badgeCls}">${esc(p.status)}</span>
                <div class="ledger-meta-line mono"><span>Posted</span><span>${esc(formatShortDate(p.created_at))}</span></div>
              </div>
              <div class="ledger-actions">
                ${
                  p.status === "Open"
                    ? `<button type="button" class="btn btn--secondary btn--sm" data-close-post="${p.id}">Close post</button>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("")
    : `<div class="empty-state"><strong>No collaboration posts yet</strong><p>Use Post Proposal in the navigation rail to publish your Thesis 1 idea.</p></div>`;

  // 4. Requests Sent
  const reqsEl = $("my-reqs-container");
  $("my-reqs-count").textContent = `${state.myRequests.length} sent`;
  reqsEl.innerHTML = state.myRequests.length
    ? state.myRequests
        .map((r) => {
          const title = r.collab_posts?.title || `Post #${r.post_id}`;
          const badgeCls =
            r.status === "accepted"
              ? "badge--ok"
              : r.status === "pending"
              ? "badge--warn"
              : "badge--neutral";
          return `<article class="ledger-row">
            <div class="ledger-main">
              <h3 class="ledger-title">${esc(title)}</h3>
              <p class="ledger-sub">Owner: ${esc(r.collab_posts?.owner_initials || "DLSAU Student")} (${esc(r.collab_posts?.owner_program || "")})</p>
            </div>
            <div class="ledger-rail">
              <div class="ledger-meta">
                <span class="badge ${badgeCls}">${esc(r.status)}</span>
              </div>
              <div class="ledger-actions">
                ${
                  r.status === "pending"
                    ? `<button type="button" class="btn btn--danger btn--sm" data-withdraw-req="${r.id}">Withdraw</button>`
                    : ""
                }
              </div>
            </div>
          </article>`;
        })
        .join("")
    : `<div class="empty-state"><strong>No collaboration requests sent</strong><p>Explore the Collaboration Feed to request a Thesis 1 co-researcher.</p></div>`;
}

/* ---------- CONTENT FLAGGING ---------- */

export function openFlagDialog(targetType, targetId, targetTitle) {
  if (state.guest) {
    showToast("Sign in with your DLSAU account to flag records.");
    return;
  }
  state.flagTarget = { targetType, targetId, targetTitle };
  $("flag-target-label").textContent = `${targetType.toUpperCase()} · ${targetTitle}`;
  $("flag-details").value = "";
  openDialog("flag-dialog");
}

async function handleSubmitFlag(e) {
  e.preventDefault();
  if (!state.flagTarget) return;
  const btn = $("flag-submit-btn");
  btn.disabled = true;

  const { error } = await submitContentFlag({
    targetType: state.flagTarget.targetType,
    targetId: state.flagTarget.targetId,
    reason: $("flag-reason").value,
    details: $("flag-details").value.trim(),
  });

  btn.disabled = false;
  if (error) {
    showToast(error.message, "error");
    return;
  }

  closeDialog("flag-dialog");
  state.flagTarget = null;
  showToast("Flag submitted to the Adviser Inbox for review.", "success");
}
