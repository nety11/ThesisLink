/* View 1: Thesis Repository (Home Feed), Weighted Search & Supabase Storage PDF Viewer */

import { getCollege } from "../config.js";
import { state } from "../state.js";
import { getThesisPdfSignedUrl, toggleSavedItem } from "../api.js";
import { $, esc, tokenize, showToast, openDialog, icon } from "../utils.js";

let handlers = {
  onSavedChange: () => {},
  onFlagRequest: () => {},
  onRequireAuth: () => {},
};

let activePreviewThesis = null;

export function initFeed(cb) {
  handlers = { ...handlers, ...cb };

  $("home-search")?.addEventListener("input", renderFeed);
  $("home-college")?.addEventListener("change", renderFeed);
  $("home-year")?.addEventListener("change", renderFeed);
  $("home-digital")?.addEventListener("change", renderFeed);

  $("home-thesis-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-feed-action]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const action = btn.dataset.feedAction;
    if (action === "preview") openThesisPreview(id);
    if (action === "save") handleSaveThesis(id);
  });

  $("save-btn-modal")?.addEventListener("click", async () => {
    if (!activePreviewThesis) return;
    await handleSaveThesis(activePreviewThesis.id);
    updatePreviewSaveLabel();
  });

  $("pdf-btn-modal")?.addEventListener("click", handleLoadPdf);

  $("flag-thesis-btn")?.addEventListener("click", () => {
    if (!activePreviewThesis) return;
    handlers.onFlagRequest("thesis", activePreviewThesis.id, activePreviewThesis.title);
  });
}

/* Search ranking: 3 x title match + 2 x keyword match + 1 x abstract/author match */
export function searchTheses(query, collegeFilter, yearFilter, digitalFilter) {
  const qTokens = tokenize(query);
  return state.theses
    .map((t) => {
      const titleToks = tokenize(t.title);
      const kwToks = tokenize(t.keywords);
      const bodyToks = tokenize(`${t.abstract} ${t.authors} ${t.program}`);
      const score = qTokens.reduce(
        (sum, tok) =>
          sum +
          (titleToks.includes(tok) ? 3 : 0) +
          (kwToks.includes(tok) ? 2 : 0) +
          (bodyToks.includes(tok) ? 1 : 0),
        0
      );
      return { t, score };
    })
    .filter(({ t, score }) => {
      if (collegeFilter !== "ALL" && getCollege(t.program) !== collegeFilter) return false;
      if (yearFilter !== "ALL" && String(t.year) !== yearFilter) return false;
      if (digitalFilter === "DIGITAL" && !t.hasPdf) return false;
      if (digitalFilter === "PHYSICAL" && t.hasPdf) return false;
      if (qTokens.length > 0 && score === 0) return false;
      return true;
    })
    .sort((a, b) => b.score - a.score || b.t.year - a.t.year)
    .map((r) => r.t);
}

export function renderFeed() {
  const grid = $("home-thesis-grid");
  if (!grid) return;

  if (state.loading.feed && !state.theses.length) {
    grid.innerHTML = Array.from({ length: 3 })
      .map(
        () => `<div class="skeleton-row">
          <div class="skeleton-bar" style="width:62%"></div>
          <div class="skeleton-bar" style="width:40%"></div>
          <div class="skeleton-bar" style="width:88%"></div>
        </div>`
      )
      .join("");
    return;
  }

  const q = $("home-search")?.value || "";
  const col = $("home-college")?.value || "ALL";
  const yr = $("home-year")?.value || "ALL";
  const dig = $("home-digital")?.value || "ALL";
  const isFiltered = Boolean(tokenize(q).length || col !== "ALL" || yr !== "ALL" || dig !== "ALL");

  let list = searchTheses(q, col, yr, dig);
  if (!isFiltered) {
    const featured = list.filter((t) => t.featured);
    if (featured.length) list = featured;
  }

  $("home-banner-title").textContent = isFiltered ? "Search Results" : "Theses of the Year";
  $("home-banner-sub").textContent = isFiltered
    ? "Ranked by title (3x), keywords (2x), and abstract relevance."
    : "Recognized completed DLSAU studies across all four colleges. Filter or search above to browse the full catalog.";
  $("home-result-count").textContent = `${list.length} record${list.length === 1 ? "" : "s"}`;

  if (!list.length) {
    grid.innerHTML = `<div class="empty-state">
      ${icon("search", 22)}
      <strong>No matching theses found</strong>
      <p>Try broadening your keyword, clearing the college/year filter, or switching copy availability to All Copies.</p>
    </div>`;
    return;
  }

  grid.innerHTML = list
    .map((t) => {
      const colCode = getCollege(t.program) || "DLSAU";
      const isSaved = Boolean(state.saved["t" + t.id]);
      return `<article class="ledger-row">
        <div class="ledger-main">
          <h3 class="ledger-title">${esc(t.title)}</h3>
          <p class="ledger-sub">${esc(t.authors)} · ${esc(t.program)}</p>
          <p class="ledger-body">${esc(t.abstract || "No abstract recorded.")}</p>
        </div>
        <div class="ledger-rail">
          <div class="ledger-meta">
            <span class="badge ${t.hasPdf ? "badge--ok" : "badge--neutral"}">${
              t.hasPdf ? "Digital PDF" : "LRC Physical Only"
            }</span>
            <div class="ledger-meta-line mono"><span>College</span><span>${esc(colCode)} · ${t.year}</span></div>
            <div class="ledger-meta-line mono"><span>Location</span><span>${esc(t.shelfLocation)}</span></div>
          </div>
          <div class="ledger-actions">
            <button type="button" class="btn btn--secondary btn--sm" data-feed-action="preview" data-id="${t.id}">Preview</button>
            <button type="button" class="btn btn--ghost btn--sm" data-feed-action="save" data-id="${t.id}" aria-label="${
              isSaved ? "Remove thesis from saved" : "Save thesis"
            }">${isSaved ? "Saved" : "Save"}</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}

export function openThesisPreview(id) {
  const t = state.theses.find((x) => x.id === id);
  if (!t) return;
  activePreviewThesis = t;

  $("prev-title").textContent = t.title;
  $("prev-meta").textContent = `${t.authors} · ${t.program} (${t.year}) · ${t.shelfLocation}`;
  $("prev-desc").textContent = t.abstract || "No abstract available for this record.";

  const kwWrap = $("prev-keywords");
  const kws = (t.keywords || "").split(/\s+/).filter(Boolean);
  kwWrap.innerHTML = kws.length
    ? `<div class="chip-row">${kws.map((w) => `<span class="chip mono">${esc(w)}</span>`).join("")}</div>`
    : "";

  const pdfShell = $("pdf-viewer-shell");
  const pdfFrame = $("pdf-viewer-frame");
  pdfShell.hidden = true;
  pdfFrame.removeAttribute("src");

  const pdfBtn = $("pdf-btn-modal");
  const flagBtn = $("flag-thesis-btn");
  flagBtn.hidden = state.guest;

  const box = $("pdf-availability-box");
  if (t.hasPdf) {
    if (state.guest) {
      box.innerHTML = `<strong>Digitized PDF exists in DLSAU LRC archive.</strong> Sign in with your <span class="mono">@dlsau.edu.ph</span> account to open the full PDF, or check physical shelf <span class="mono">${esc(t.shelfLocation)}</span>.`;
      pdfBtn.hidden = true;
    } else {
      box.innerHTML = `<strong>Digital copy ready.</strong> Open the PDF directly below via signed Supabase Storage link, or visit <span class="mono">${esc(t.shelfLocation)}</span>.`;
      pdfBtn.hidden = false;
      pdfBtn.disabled = false;
      pdfBtn.textContent = "Open digitized PDF";
    }
  } else {
    box.innerHTML = `<strong>Physical-only LRC archive record.</strong> This thesis has not yet been digitized. Request the bound copy at <span class="mono">${esc(t.shelfLocation)}</span>.`;
    pdfBtn.hidden = true;
  }

  updatePreviewSaveLabel();
  openDialog("preview-dialog");
}

function updatePreviewSaveLabel() {
  if (!activePreviewThesis) return;
  const saved = Boolean(state.saved["t" + activePreviewThesis.id]);
  $("save-btn-modal").textContent = saved ? "Saved (remove)" : "Save record";
}

async function handleSaveThesis(id) {
  if (state.guest) {
    showToast("Sign in with your @dlsau.edu.ph account to bookmark records.");
    handlers.onRequireAuth();
    return;
  }
  const { saved, error } = await toggleSavedItem("t", id);
  if (error) {
    showToast(error.message, "error");
    return;
  }
  showToast(saved ? "Saved thesis to bookmarks." : "Removed thesis from saved.");
  renderFeed();
  handlers.onSavedChange();
}

async function handleLoadPdf() {
  if (!activePreviewThesis || state.guest) return;
  const btn = $("pdf-btn-modal");
  btn.disabled = true;
  btn.textContent = "Loading signed PDF...";

  const { url, error } = await getThesisPdfSignedUrl(activePreviewThesis.pdfPath);
  btn.disabled = false;
  btn.textContent = "Reload PDF";

  if (error || !url) {
    showToast(
      `PDF file not yet uploaded to storage (${activePreviewThesis.pdfPath || "no path"}). Faculty can upload it in Adviser Inbox.`,
      "error"
    );
    return;
  }

  $("pdf-viewer-frame").src = url;
  $("pdf-open-tab-link").href = url;
  $("pdf-viewer-label").textContent = activePreviewThesis.pdfPath;
  $("pdf-viewer-shell").hidden = false;
}
