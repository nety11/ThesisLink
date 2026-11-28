/* ThesisLink Configuration & Domain Constants
   Uses Supabase publishable key only (never a secret/service_role key). */

const runtimeCfg = window.THESISLINK_CONFIG || {};

export const SUPABASE_URL =
  runtimeCfg.url || "https://pjeeafsilswdnvkclvqh.supabase.co";
export const SUPABASE_KEY =
  runtimeCfg.key || "sb_publishable_KobC_WVzea0wUAqDgHtzTQ_noKfjjvM";

export const sb =
  window.supabase && typeof window.supabase.createClient === "function"
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

export const DEMO_THESES = [
  {
    id: 1,
    title: "IoT-Based Smart Greenhouse Management System",
    authors: "Santos, M. & Group",
    program: "BS Computer Engineering",
    year: 2025,
    keywords: "iot sensor greenhouse agriculture climate lora",
    abstract:
      "Automated climate control and irrigation scheduling using low-power LoRa sensor nodes for campus greenhouse optimization.",
    hasPdf: true,
    pdfPath: "2025/smart-greenhouse.pdf",
    shelfLocation: "DLSAU LRC Shelf B-12",
    featured: true,
  },
  {
    id: 2,
    title: "Smart ID Tracking and Attendance Monitoring Framework",
    authors: "Melon, A. & Group",
    program: "BS Computer Science",
    year: 2025,
    keywords: "smart id rfid attendance security campus",
    abstract:
      "RFID campus gate entry logging with real-time guardian alerts and attendance anomaly reporting for college departments.",
    hasPdf: false,
    pdfPath: null,
    shelfLocation: "DLSAU LRC Shelf A-04",
    featured: true,
  },
  {
    id: 3,
    title: "Mobile-Based Mental Health Monitoring System for College Students",
    authors: "Reyes, L. & Group",
    program: "BS Computer Science",
    year: 2024,
    keywords: "mental health mobile app students counseling mood",
    abstract:
      "Daily mood check-in journal, stress trend alerts, and confidential guidance office appointment booking for DLSAU undergraduates.",
    hasPdf: true,
    pdfPath: "2024/mental-health-monitoring.pdf",
    shelfLocation: "DLSAU LRC Shelf A-19",
    featured: true,
  },
  {
    id: 4,
    title: "Inventory and Expiry Tracker for Small Food Businesses",
    authors: "Cruz, P. & Group",
    program: "BS Food Technology",
    year: 2023,
    keywords: "inventory food expiry spoilage tracking",
    abstract:
      "Batch-level stock monitoring with FEFO expiry alerts and spoilage cost breakdowns for neighborhood food commissaries.",
    hasPdf: true,
    pdfPath: "2023/food-expiry-tracker.pdf",
    shelfLocation: "DLSAU LRC Shelf D-08",
    featured: false,
  },
  {
    id: 5,
    title: "Tourism Itinerary Recommender for Local Destinations",
    authors: "Garcia, T. & Group",
    program: "BS Tourism Management",
    year: 2024,
    keywords: "tourism recommendation itinerary travel routes",
    abstract:
      "Constraint-based day-route generator factoring transit time, budget caps, and heritage stops across Metro Manila and Bulacan.",
    hasPdf: true,
    pdfPath: "2024/tourism-itinerary.pdf",
    shelfLocation: "DLSAU LRC Shelf E-03",
    featured: false,
  },
  {
    id: 6,
    title: "Interactive Math Game for Grade 5 Learners",
    authors: "Lim, R. & Group",
    program: "Bachelor of Elementary Education",
    year: 2023,
    keywords: "education game math fractions elementary",
    abstract:
      "Adaptive fraction and decimal drill modules designed around DepEd Grade 5 competencies with teacher mastery reports.",
    hasPdf: false,
    pdfPath: null,
    shelfLocation: "DLSAU LRC Shelf C-02",
    featured: false,
  },
];

export const TERM = "1st Sem AY 2026–27";
export const ANY_PROGRAM = "Any program";
export const STAGE_T1 = "Thesis 1";
export const STAGE_T2 = "Thesis 2";
export const STAGE_FACULTY = "Faculty";
export const SIMILARITY_THRESHOLD = 0.4;
export const STORAGE_BUCKET = "thesis-pdfs";
export const DLSAU_DOMAIN = "@dlsau.edu.ph";

export const COLLEGES = {
  CAST: [
    "BS Computer Science",
    "BS Computer Engineering",
    "BA Psychology",
  ],
  CBMA: [
    "BS Accountancy",
    "BSBA Financial Management",
    "BSBA Marketing Management",
    "BS Hospitality Management",
    "BS Tourism Management",
  ],
  CVMAS: [
    "Doctor of Veterinary Medicine",
    "BS Food Technology",
    "BS Agriculture",
  ],
  COED: [
    "Bachelor of Elementary Education",
    "Bachelor of Secondary Education",
  ],
};

export const COLLEGE_NAMES = {
  CAST: "College of Arts, Sciences & Technology",
  CBMA: "College of Business, Management & Accountancy",
  CVMAS: "College of Veterinary Medicine & Agricultural Sciences",
  COED: "College of Education",
};

export const PROGRAMS = Object.values(COLLEGES).flat();

export function getCollege(program) {
  if (!program) return "";
  for (const [code, list] of Object.entries(COLLEGES)) {
    if (list.includes(program)) return code;
  }
  return "";
}

export const TAB_META = {
  feed: {
    title: "Thesis Repository",
    subtitle: "Search completed DLSAU studies, check LRC shelf records, and open digitized PDFs.",
  },
  suggestions: {
    title: "Title Suggestions",
    subtitle: "Faculty-approved unimplemented proposals ranked by program compatibility and keyword match.",
  },
  collab: {
    title: "Collaboration Feed",
    subtitle: "Verified Thesis 1 students seeking cross-program co-researchers for this term.",
  },
  "post-collab": {
    title: "Post Collaboration Proposal",
    subtitle: "Publish a Thesis 1 topic with automated similarity screening across DLSAU archives.",
  },
  "my-workspace": {
    title: "My Proposals & Reservations",
    subtitle: "Manage your active posts, sent partner requests, adopted proposals, and waitlists.",
  },
  saved: {
    title: "Saved Records",
    subtitle: "Your bookmarked theses, proposals, and collaboration listings.",
  },
  adviser: {
    title: "Adviser & Admin Inbox",
    subtitle: "Verify student accounts, issue dual-adviser approvals, resolve flags, and upload LRC PDFs.",
  },
};
