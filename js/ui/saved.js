/* View 6: Saved Records (Bookmarks across Theses, Proposals & Collab Posts) */

import { state } from "../state.js";
import { toggleSavedItem } from "../api.js";
import { $, esc, showToast, icon } from "../utils.js";

let handlers = {
  onOpenThesis: () => {},
  onSwitchTab: () => {},
  onRemoved: () => {},
};

export function initSaved(cb) {
  handlers = { ...handlers, ...cb };

  $("saved-records-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-saved-action]");
    if (!btn) return;
    const action = btn.dataset.savedAction;
    const type = btn.dataset.type;
    const id = Number(btn.dataset.id);

    if (action === "remove") {
      const { error } = await toggleSavedItem(type, id);
      if (error) {
        showToast(error.message, "error");
        return;
      }
      showToast("Removed from Saved Records.");
      renderSaved();
      handlers.onRemoved();
    } else if (action === "open") {
      if (type === "t") handlers.onOpenThesis(id);
      else if (type === "p") handlers.onSwitchTab("suggestions");
      else handlers.onSwitchTab("collab");
    }
  });
}

function resolveSavedRecord(key) {
  const type = key[0];
  const id = Number(key.slice(1));
  if (type === "t") {
    const t = state.theses.find((x) => x.id === id);
    return {
      type,
      id,
      kind: "Completed Thesis",
      title: t ? t.title : "(Thesis record unavailable)",
      meta: t ? `${t.authors} · ${t.program} (${t.year})` : "",
    };
  }
  if (type === "p") {
    const p = state.proposals.find((x) => x.id === id);
    return {
      type,
      id,
      kind: "Faculty Proposal",
      title: p ? p.title : "(Proposal unavailable)",
      meta: p ? `${p.status} · ${p.fromAuthors}` : "",
    };
  }
  const c = state.posts.find((x) => x.id === id) || state.myPosts.find((x) => x.id === id);
  return {
    type,
    id,
    kind: "Collab Listing",
    title: c ? c.title : "(Collaboration listing closed or removed)",
    meta: c ? `Needs ${c.needs}` : "",
  };
}

export function renderSaved() {
  const keys = Object.keys(state.saved);
  const railCount = $("rail-saved-count");
  if (railCount) {
    railCount.textContent = String(keys.length);
    railCount.hidden = state.guest || keys.length === 0;
  }

  const label = $("saved-count-label");
  if (label) label.textContent = `${keys.length} saved`;

  const list = $("saved-records-list");
  if (!list || state.guest) return;

  if (!keys.length) {
    list.innerHTML = `<div class="empty-state">
      ${icon("bookmark", 22)}
      <strong>No saved records yet</strong>
      <p>Use Save on any completed thesis, faculty proposal, or collaboration post to keep a shortlist here.</p>
    </div>`;
    return;
  }

  list.innerHTML = keys
    .map((key) => {
      const rec = resolveSavedRecord(key);
      return `<article class="ledger-row">
        <div class="ledger-main">
          <h3 class="ledger-title">${esc(rec.title)}</h3>
          <p class="ledger-sub">${esc(rec.meta)}</p>
        </div>
        <div class="ledger-rail">
          <div class="ledger-meta">
            <span class="badge badge--neutral">${esc(rec.kind)}</span>
          </div>
          <div class="ledger-actions">
            <button type="button" class="btn btn--secondary btn--sm" data-saved-action="open" data-type="${rec.type}" data-id="${rec.id}">Open</button>
            <button type="button" class="btn btn--ghost btn--sm" data-saved-action="remove" data-type="${rec.type}" data-id="${rec.id}">Remove</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}
