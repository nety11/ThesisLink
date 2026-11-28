/* View 2: Title Suggestions (Match % = 60% program fit + 40% keyword match)
   + Adopt a Proposal (Reserve + Ordered Waitlist + Withdraw) */

import { getCollege } from "../config.js";
import { state, canReserveProposal, getLockReason } from "../state.js";
import {
  toggleSavedItem,
  reserveOrWaitlistProposal,
  withdrawProposalReservation,
} from "../api.js";
import { $, esc, tokenize, showToast, icon } from "../utils.js";

let handlers = {
  onRefresh: async () => {},
  onSavedChange: () => {},
  onFlagRequest: () => {},
};

export function initSuggestions(cb) {
  handlers = { ...handlers, ...cb };

  $("sug-search-input")?.addEventListener("input", renderSuggestions);
  $("sug-status-filter")?.addEventListener("change", renderSuggestions);

  $("suggestion-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sug-action]");
    if (!btn) return;
    const action = btn.dataset.sugAction;
    const id = Number(btn.dataset.id);

    if (action === "save") {
      const { saved, error } = await toggleSavedItem("p", id);
      if (error) {
        showToast(error.message, "error");
        return;
      }
      showToast(saved ? "Proposal bookmarked." : "Removed from Saved.");
      renderSuggestions();
      handlers.onSavedChange();
    } else if (action === "reserve") {
      await handleReserve(id, btn);
    } else if (action === "withdraw") {
      await handleWithdraw(Number(btn.dataset.resId), btn);
    } else if (action === "flag") {
      const p = state.proposals.find((x) => x.id === id);
      if (p) handlers.onFlagRequest("proposal", p.id, p.title);
    }
  });
}

async function handleReserve(proposalId, btn) {
  if (!canReserveProposal()) {
    showToast(getLockReason());
    return;
  }
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = "Submitting...";

  const { data, error } = await reserveOrWaitlistProposal(proposalId);
  btn.disabled = false;
  btn.textContent = orig;

  if (error) {
    showToast(error.message, "error");
    return;
  }

  if (data?.status === "reserved") {
    showToast("Proposal reserved! Coordinate with your adviser for formal sign-off.", "success");
  } else {
    showToast(`Added to waitlist at Queue #${data?.queue_position || 1}. You will be promoted automatically if the holder withdraws.`, "success");
  }
  await handlers.onRefresh();
}

async function handleWithdraw(reservationId, btn) {
  btn.disabled = true;
  const { error } = await withdrawProposalReservation(reservationId);
  btn.disabled = false;
  if (error) {
    showToast(error.message, "error");
    return;
  }
  showToast("Reservation / waitlist slot withdrawn.");
  await handlers.onRefresh();
}

export function renderSuggestions() {
  const container = $("suggestion-list");
  if (!container || state.guest) return;

  const qTokens = tokenize($("sug-search-input")?.value || "");
  const statusFilter = $("sug-status-filter")?.value || "ALL";
  const myProgram = state.profile.program;
  const myCollege = getCollege(myProgram);

  const scored = state.proposals
    .map((p) => {
      const exactProgram = p.compatiblePrograms.includes(myProgram);
      const sameCollege = p.compatiblePrograms.some((c) => getCollege(c) === myCollege);
      const pgScore = exactProgram ? 1 : sameCollege ? 0.5 : 0;

      const propTokens = tokenize(`${p.title} ${p.keywords} ${p.description}`);
      const matched = qTokens.filter((t) => propTokens.includes(t));
      const kwScore = qTokens.length ? matched.length / qTokens.length : 0;
      const matchPct = Math.round(100 * (qTokens.length ? 0.6 * pgScore + 0.4 * kwScore : pgScore));

      const waitlistCount = state.reservations.filter(
        (r) => r.proposal_id === p.id && r.status === "waitlisted"
      ).length;
      const myRes = state.myReservations.find((r) => r.proposal_id === p.id);

      return { p, pgScore, matched, matchPct, waitlistCount, myRes };
    })
    .filter(({ p, matched }) => {
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (qTokens.length > 0 && matched.length === 0) return false;
      return true;
    })
    .sort((a, b) => {
      const rank = (s) => (s === "Available" ? 0 : s === "Reserved" ? 1 : 2);
      return rank(a.p.status) - rank(b.p.status) || b.matchPct - a.matchPct;
    });

  if (!scored.length) {
    container.innerHTML = `<div class="empty-state">
      ${icon("sparkles", 22)}
      <strong>No proposals match this filter</strong>
      <p>Try shorter domain terms such as "health", "inventory", "sensor", or switch status to All Statuses.</p>
    </div>`;
    return;
  }

  container.innerHTML = scored
    .map(({ p, pgScore, matched, matchPct, waitlistCount, myRes }) => {
      const isTaken = p.status === "Ongoing. Topic Taken";
      const isReserved = p.status === "Reserved";
      const isSaved = Boolean(state.saved["p" + p.id]);

      const badgeClass = isTaken ? "badge--err" : isReserved ? "badge--warn" : "badge--ok";
      const whyParts = [
        pgScore === 1
          ? `Direct fit for ${myProgram}`
          : pgScore === 0.5
          ? `Same college (${myCollege})`
          : "Cross-college option",
      ];
      if (matched.length) whyParts.push(`Keywords: ${matched.join(", ")}`);

      let actionBtn = "";
      if (myRes) {
        const label =
          myRes.status === "approved"
            ? "Approved"
            : myRes.status === "reserved"
            ? "Withdraw reservation"
            : `Leave Queue #${myRes.queue_position}`;
        actionBtn =
          myRes.status === "approved"
            ? `<span class="badge badge--ok">Approved for you</span>`
            : `<button type="button" class="btn btn--danger btn--sm" data-sug-action="withdraw" data-id="${p.id}" data-res-id="${myRes.id}">${esc(label)}</button>`;
      } else if (!isTaken) {
        const disabled = !canReserveProposal() || !state.schemaCapabilities.reservations;
        const label = isReserved ? "Join Waitlist" : "Reserve Proposal";
        actionBtn = `<button type="button" class="btn btn--primary btn--sm" data-sug-action="reserve" data-id="${p.id}" ${
          disabled ? "disabled" : ""
        }>${label}</button>`;
      }

      return `<article class="ledger-row ${isTaken ? "is-dimmed" : ""}">
        <div class="ledger-main">
          <h3 class="ledger-title">${esc(p.title)}</h3>
          <p class="ledger-sub">Origin: ${esc(p.fromAuthors || "Faculty archive")}</p>
          <p class="ledger-body">${esc(p.description)}</p>
          <div class="chip-row">
            ${p.compatiblePrograms
              .map((prog) => `<span class="chip ${prog === myProgram ? "chip--match" : ""}">${esc(prog)}</span>`)
              .join("")}
          </div>
          <div class="ledger-why">${esc(whyParts.join(" · "))}</div>
        </div>
        <div class="ledger-rail">
          <div class="ledger-meta">
            <span class="ledger-score">${isTaken ? "—" : `${matchPct}% match`}</span>
            <span class="badge ${badgeClass}">${esc(p.status)}</span>
            ${
              isReserved
                ? `<div class="ledger-meta-line mono"><span>Waitlist</span><span>${waitlistCount} queued</span></div>`
                : ""
            }
            ${
              myRes && myRes.status === "waitlisted"
                ? `<div class="ledger-meta-line mono"><span>Your slot</span><span>Queue #${myRes.queue_position}</span></div>`
                : ""
            }
            ${
              myRes && myRes.status === "reserved"
                ? `<div class="ledger-meta-line mono"><span>Your slot</span><span>Active holder</span></div>`
                : ""
            }
          </div>
          <div class="ledger-actions">
            ${actionBtn}
            <button type="button" class="btn btn--secondary btn--sm" data-sug-action="save" data-id="${p.id}">${
              isSaved ? "Saved" : "Save"
            }</button>
            <button type="button" class="btn btn--ghost btn--sm" data-sug-action="flag" data-id="${p.id}" aria-label="Flag proposal">Flag</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}
