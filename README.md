# ThesisLink — DLSAU Thesis Archive \& Collaboration Platform

Web application for **De La Salle Araneta University** built with Vanilla HTML, CSS, ES Modules, and Supabase (PostgreSQL, Auth, Realtime, Storage).

## Pages

* `index.html` — Public overview and live archive preview.
* `app.html` — Full application workspace (Guest Repository, Title Suggestions \& Waitlists, Thesis 1 Collaboration \& Similar Topic Alert, Realtime Partner Chat, Saved Records, and Adviser Inbox).

## Run Locally

Serve the `main/` folder over HTTP (required for ES modules):

```powershell
npx serve main -l 8000
```

*(Or use `python -m http.server 8000` inside `main/`, or VS Code **Live Server** on `main/index.html`.)*

Open:

* `http://localhost:8000/index.html`
* `http://localhost:8000/app.html`

## Supabase Setup

1. Open your Supabase project → **SQL Editor**.
2. Run `supabase/schema.sql`.
3. Run `supabase/seed.sql`.
4. *(Optional)* Update `SUPABASE\\\_URL` and `SUPABASE\\\_KEY` (publishable key only) in `js/config.js`.

### Verify Test Accounts (SQL Editor)

```sql
-- Verify a student account
update public.profiles
set verified = true
where email = 'student@dlsau.edu.ph';

-- Promote and verify a faculty adviser account
update public.profiles
set role = 'faculty', thesis\\\_stage = 'Faculty', verified = true
where email = 'adviser@dlsau.edu.ph';
```



\## Members

\- Antonette Melon

\- Iris Caryl Chua

