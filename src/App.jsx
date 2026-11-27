import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  FileCheck2,
  Globe,
  Layers,
  Lock,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  MousePointer2,
  Phone,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

// ============================================================================
// SHARED ISOMETRIC 3D GEOMETRY ENGINE (5-Layer Exploded Stack)
// ============================================================================
const ISO_X = 0.866;
const ISO_Y = 0.5;
const CX = 500;
const CY = 500;
const RING_FLATTEN = 0.57;
const RING_RX = [395, 515];
const ARTBOARD = 1000;

const BASE_SLAB = { half: 168, radius: 40, top: 475, depth: 34 };
const SEAM_GAP = 9;
const MID_SLAB = { half: 151, radius: 36, top: BASE_SLAB.top - SEAM_GAP - 28, depth: 28 };
const CAP_SLAB = { half: 101, radius: 28, top: MID_SLAB.top - 14, depth: 14 };

const PLATE_SLABS = [
  { ...BASE_SLAB, top: BASE_SLAB.top + 17, depth: 17 },
  { ...BASE_SLAB, top: BASE_SLAB.top, depth: 17 },
  MID_SLAB,
  { ...CAP_SLAB, top: CAP_SLAB.top + 7, depth: 7 },
  { ...CAP_SLAB, top: CAP_SLAB.top, depth: 7 },
];

const MAIN_PLATE = 2;
const EXPLODE_CFG = {
  gap: 94,
  mainLift: 12,
  topPlateY: 226,
  stagger: 0.055,
  scales: [0.63, 0.62, 0.7, 1.06, 1.05],
};

const SKIRT = [0, 4, 0, 10, 10];
const TARGET_TOPS = PLATE_SLABS.map(
  (_, i) =>
    EXPLODE_CFG.topPlateY +
    (PLATE_SLABS.length - 1 - i) * EXPLODE_CFG.gap -
    (i === MAIN_PLATE ? EXPLODE_CFG.mainLift : 0)
);
const TRAVEL = PLATE_SLABS.map((slab, i) => TARGET_TOPS[i] - slab.top);

const FACE_MATRIX = {
  left: `${ISO_X} ${ISO_Y} 0 1`,
  right: `${ISO_X} ${-ISO_Y} 0 1`,
  top: `${ISO_X} ${ISO_Y} ${-ISO_X} ${ISO_Y}`,
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const round2 = (n) => Math.round(n * 100) / 100;

function projectIso(x, y, cx = CX, cy = CY) {
  return [cx + (x - y) * ISO_X, cy + (x + y) * ISO_Y];
}

function footprint(half, radius, steps = 12) {
  const r = Math.min(radius, half);
  const c = half - r;
  const corners = [
    [c, c, 0],
    [-c, c, 90],
    [-c, -c, 180],
    [c, -c, 270],
  ];
  const pts = [];
  for (const [ox, oy, start] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = ((start + (90 * i) / steps) * Math.PI) / 180;
      pts.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
    }
  }
  return pts;
}

function toPath(pts) {
  return `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
}

function topPath(slab, inset = 0, cx = CX, dy = 0) {
  const half = slab.half - inset;
  const radius = Math.max(slab.radius - inset, 1);
  return toPath(
    footprint(half, radius).map(([x, y]) => projectIso(x, y, cx, slab.top + dy))
  );
}

function convexHull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) {
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...build(pts), ...build([...pts].reverse())];
}

function bodyPath(slab, inset = 0) {
  const half = slab.half - inset;
  const radius = Math.max(slab.radius - inset, 1);
  const outline = footprint(half, radius);
  const upper = outline.map(([x, y]) => projectIso(x, y, CX, slab.top));
  const lower = outline.map(([x, y]) => projectIso(x, y, CX, slab.top + slab.depth));
  return toPath(convexHull([...upper, ...lower]));
}

function facePoint(slab, side, u, v) {
  const { half, top, depth } = slab;
  if (side === 'left') {
    const [x, y] = projectIso(-half + 2 * half * u, half, CX, top);
    return [x, y + depth * v];
  }
  const [x, y] = projectIso(half, half - 2 * half * u, CX, top);
  return [x, y + depth * v];
}

function plateProgress(i, p) {
  const delay = Math.abs(i - MAIN_PLATE) * EXPLODE_CFG.stagger;
  return clamp01((p - delay) / (1 - delay));
}

function plateY(i, p) {
  return TRAVEL[i] * plateProgress(i, p);
}

function plateScale(i, p) {
  return 1 + (EXPLODE_CFG.scales[i] - 1) * plateProgress(i, p);
}

function tipOffset(i) {
  const { half, radius } = PLATE_SLABS[i];
  return 0.866 * (2 * half - 0.586 * radius) * EXPLODE_CFG.scales[i];
}

function tipX(i, side) {
  return CX + (side === 'right' ? 1 : -1) * tipOffset(i);
}

function cornerY(i) {
  return TARGET_TOPS[i] + PLATE_SLABS[i].depth / 2;
}

function ringPath(rx) {
  const ry = rx * RING_FLATTEN;
  return `M${CX + rx} ${CY}A${rx} ${ry} 0 1 1 ${CX - rx} ${CY}A${rx} ${ry} 0 1 1 ${CX + rx} ${CY}Z`;
}

// Precompute static geometry paths once
const SEAM_SLAB = {
  half: MID_SLAB.half - 2,
  radius: MID_SLAB.radius - 2,
  top: MID_SLAB.top + MID_SLAB.depth - 1,
  depth: SEAM_GAP + 1,
};

const FLOOR_SHADOW_SLAB = { ...BASE_SLAB, top: BASE_SLAB.top + BASE_SLAB.depth + 30 };

const PLATE_GEOM = PLATE_SLABS.map((slab, idx) => ({
  body: bodyPath(slab),
  top: topPath(slab),
  topInset: topPath(slab, 4.5),
  groove: idx <= 2 ? topPath(slab, idx === 2 ? 11 : 10) : null,
  inlayOuter: idx >= 3 ? topPath(slab, 19) : null,
  inlayInner: idx >= 3 ? topPath(slab, 20.5) : null,
  skirtBody:
    SKIRT[idx] > 0
      ? bodyPath({ ...slab, top: slab.top + slab.depth - 1, depth: SKIRT[idx] + 1 })
      : null,
  castShadow: idx > 0 ? topPath(slab, -6, CX, slab.depth + 34) : null,
}));

const SEAM_BODY_PATH = bodyPath(SEAM_SLAB);
const SEAM_SPILL_PATH = topPath(MID_SLAB, 4, CX, BASE_SLAB.top - MID_SLAB.top);
const SHADOW_OUTER_PATH = topPath(FLOOR_SHADOW_SLAB, -14);
const SHADOW_INNER_PATH = topPath(FLOOR_SHADOW_SLAB, 6);

const ORBIT_NODES = [
  { ring: 0, angle: 20, size: 7 },
  { ring: 0, angle: 110, size: 5.5 },
  { ring: 0, angle: 200, size: 8 },
  { ring: 0, angle: 290, size: 6 },
  { ring: 1, angle: 60, size: 6 },
  { ring: 1, angle: 132, size: 8 },
  { ring: 1, angle: 204, size: 5.5 },
  { ring: 1, angle: 276, size: 7 },
  { ring: 1, angle: 348, size: 6.5 },
];

const TECH_DOTS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 137.5 * Math.PI) / 180;
  const r = 165 + ((i * 53) % 330);
  return [
    round2(CX + r * Math.cos(a) * 1.02),
    round2(CY + r * Math.sin(a) * RING_FLATTEN * 1.55),
    0.8 + (i % 3) * 0.5,
  ];
});

// 5 Virtus HR Portal Pages as 3D Layers (bottom-to-top geometry; top-to-bottom visual order: 01..05)
const VIRTUS_3D_STAGES = [
  {
    id: 'contact',
    num: '05',
    title: 'Contact',
    items: ['Kolkata', 'Siliguri', 'Direct Desk'],
    icon: Phone,
    side: 'right',
    targetPage: 'contact',
  },
  {
    id: 'about',
    num: '04',
    title: 'About',
    items: ['Mission', 'Senior Advisors', 'West Bengal'],
    icon: Building2,
    side: 'left',
    targetPage: 'about',
  },
  {
    id: 'jobs-careers',
    num: '03',
    title: 'Jobs & Careers',
    items: ['Opportunities', 'Work in India', 'Register'],
    icon: Briefcase,
    side: 'right',
    main: true,
    targetPage: 'jobs-careers',
  },
  {
    id: 'hr-services',
    num: '02',
    title: 'HR Services',
    items: ['Recruitment', 'Hire from India', 'RPO'],
    icon: Globe,
    side: 'left',
    targetPage: 'hr-services',
  },
  {
    id: 'hr-consulting',
    num: '01',
    title: 'HR Consulting',
    items: ['Strategy', 'Org Design', 'Compliance'],
    icon: Compass,
    side: 'right',
    targetPage: 'hr-consulting',
  },
];

const STAGE_CARDS_POS = {
  left: { edge: -1, width: 31 },
  right: { edge: -1, width: 31 },
};

// ============================================================================
// APP ROUTES & GROUNDED VIRTUS HR SOLUTIONS DATA
// ============================================================================
const ROUTES = {
  home: 'home',
  consulting: 'hr-consulting',
  services: 'hr-services',
  careers: 'jobs-careers',
  about: 'about',
  enquiry: 'hr-consulting-enquiry',
  contact: 'contact',
};

const VALID_PAGES = new Set(Object.values(ROUTES));

const NAV_ITEMS = [
  { id: ROUTES.home, label: 'Home' },
  { id: ROUTES.consulting, label: 'HR Consulting' },
  { id: ROUTES.services, label: 'HR Services' },
  { id: ROUTES.careers, label: 'Jobs & Careers' },
  { id: ROUTES.about, label: 'About' },
  { id: ROUTES.contact, label: 'Contact' },
];

const CONSULTING_AREAS = [
  'HR Strategy & Advisory',
  'Organizational Design',
  'Performance Management',
  'Policy & Compliance Advisory',
  'Employee Lifecycle Consulting',
  'Multiple Areas',
];

const ORGANIZATION_SIZES = [
  '1-50 employees',
  '51-200 employees',
  '201-500 employees',
  '501-1,000 employees',
  '1,000+ employees',
];

const ENGAGEMENT_TYPES = [
  'One-time consulting',
  'Ongoing advisory',
  'Not sure (need guidance)',
];

const PROCESS_BENEFITS = [
  'Structured consulting approach',
  'Senior HR advisors',
  'Confidential discussions',
  'Practical business-focused solutions',
];

const CAPABILITIES = [
  {
    id: 'hr-strategy',
    category: 'HR Consulting',
    title: 'HR Strategy & Advisory',
    enquiryArea: 'HR Strategy & Advisory',
    icon: Compass,
    summary:
      'Align people strategy, workforce planning, and HR operating priorities with long-term business growth.',
    deliverables: [
      'HR roadmap aligned to business goals',
      'Workforce planning & leadership advisory',
      'HR operating model assessment',
    ],
    accent: 'from-teal-600/15 to-emerald-500/5',
  },
  {
    id: 'org-design',
    category: 'HR Consulting',
    title: 'Organizational Design',
    enquiryArea: 'Organizational Design',
    icon: Layers,
    summary:
      'Build clear reporting structures, role charters, and scalable team architectures for evolving organizations.',
    deliverables: [
      'Org structure & reporting line design',
      'Role clarity & competency mapping',
      'Span-of-control optimization',
    ],
    accent: 'from-sky-600/15 to-teal-500/5',
  },
  {
    id: 'performance-mgmt',
    category: 'HR Consulting',
    title: 'Performance Management',
    enquiryArea: 'Performance Management',
    icon: TrendingUp,
    summary:
      'Design fair goal-setting frameworks, review cycles, and capability benchmarks that drive accountability.',
    deliverables: [
      'KPI & goal-setting framework design',
      'Appraisal cycle & feedback governance',
      'Manager calibration & development plans',
    ],
    accent: 'from-amber-500/15 to-teal-500/5',
  },
  {
    id: 'policy-compliance',
    category: 'HR Consulting',
    title: 'Policy & Compliance Advisory',
    enquiryArea: 'Policy & Compliance Advisory',
    icon: FileCheck2,
    summary:
      'Establish practical HR handbooks, statutory alignment, and workplace governance tailored to India operations.',
    deliverables: [
      'Employee handbook & HR policy drafting',
      'Workplace governance & compliance review',
      'Standard operating procedures for HR teams',
    ],
    accent: 'from-teal-700/15 to-slate-500/5',
  },
  {
    id: 'employee-lifecycle',
    category: 'HR Consulting',
    title: 'Employee Lifecycle Consulting',
    enquiryArea: 'Employee Lifecycle Consulting',
    icon: Users,
    summary:
      'Strengthen every touchpoint from structured onboarding and engagement to retention and exit insights.',
    deliverables: [
      'Structured onboarding & induction design',
      'Engagement & retention frameworks',
      'Exit feedback & transition workflows',
    ],
    accent: 'from-emerald-600/15 to-teal-500/5',
  },
  {
    id: 'recruitment-staffing',
    category: 'HR Services',
    title: 'Recruitment & Staffing',
    enquiryArea: 'Multiple Areas',
    icon: UserCheck,
    summary:
      'Targeted talent acquisition for specialized leadership, technical, and functional hiring mandates.',
    deliverables: [
      'Role briefing & candidate sourcing',
      'Structured screening & shortlist curation',
      'Offer coordination & joining support',
    ],
    accent: 'from-slate-700/15 to-teal-600/5',
  },
  {
    id: 'hire-from-india',
    category: 'HR Services',
    title: 'Hire from India',
    enquiryArea: 'Multiple Areas',
    icon: Globe,
    summary:
      'End-to-end hiring support for organizations building dedicated teams and talent hubs across India.',
    deliverables: [
      'India talent market mapping',
      'Cross-functional team hiring pipelines',
      'Local onboarding & HR policy alignment',
    ],
    accent: 'from-amber-600/15 to-slate-500/5',
  },
  {
    id: 'rpo-services',
    category: 'HR Services',
    title: 'RPO Services',
    enquiryArea: 'Multiple Areas',
    icon: Briefcase,
    summary:
      'Dedicated Recruitment Process Outsourcing to streamline sourcing, screening, and hiring velocity.',
    deliverables: [
      'Embedded recruitment specialists',
      'Repeatable screening & pipeline tracking',
      'Scalable hiring support for growth phases',
    ],
    accent: 'from-teal-600/15 to-indigo-500/5',
  },
];

const CAREER_PATHWAYS = [
  {
    id: 'All Opportunities',
    title: 'All Opportunities',
    description:
      'Explore open roles across HR consulting, talent acquisition, operations, and client partner openings.',
    cta: 'Register Interest',
  },
  {
    id: 'Work in India',
    title: 'Work in India',
    description:
      'Connect with growing organizations hiring across Kolkata, Siliguri, and major Indian business hubs.',
    cta: 'Apply for India Roles',
  },
  {
    id: 'Candidate Registration',
    title: 'Candidate Registration',
    description:
      'Submit your profile directly to Virtus HR Solutions advisors for confidential role matching.',
    cta: 'Submit Profile',
  },
];

const OFFICES = [
  {
    city: 'Kolkata, West Bengal',
    label: 'Kolkata Office',
    focus: 'Enterprise HR Consulting, Organizational Design & Talent Advisory',
  },
  {
    city: 'Siliguri, West Bengal',
    label: 'Siliguri Office',
    focus: 'Regional HR Advisory, Recruitment & Staffing Operations',
  },
];

const INITIAL_ENQUIRY = {
  companyName: '',
  industry: '',
  organizationSize: '',
  location: '',
  fullName: '',
  designation: '',
  workEmail: '',
  phoneNumber: '',
  areaOfInterest: '',
  description: '',
  engagementType: '',
  consent: false,
};

const INITIAL_CANDIDATE = {
  pathway: 'Candidate Registration',
  fullName: '',
  email: '',
  phone: '',
  role: '',
  preferredLocation: 'Kolkata, West Bengal',
  experience: 'Mid-Level (3-7 years)',
  summary: '',
};

const INITIAL_CONTACT = {
  name: '',
  email: '',
  phone: '',
  topic: 'General Inquiry',
  message: '',
};

// Scoped keyframe animations & glass styles for the 3D isometric stack
const VIRTUS_3D_CSS = `
@keyframes v3-float {
  from { transform: translateY(0px); }
  to { transform: translateY(-9px); }
}
.v3-float {
  animation: v3-float 6s ease-in-out infinite alternate;
}
@keyframes v3-seam {
  from { opacity: 0.72; }
  to { opacity: 1; }
}
.v3-seam-pulse {
  animation: v3-seam 4.4s ease-in-out infinite alternate;
}
.v3-floor {
  opacity: 0.38;
  -webkit-mask-image: radial-gradient(ellipse 75% 82% at 72% 65%, #000 18%, transparent 96%);
  mask-image: radial-gradient(ellipse 75% 82% at 72% 65%, #000 18%, transparent 96%);
}
.v3-floor-spot {
  position: absolute;
  top: 0;
  left: 0;
  opacity: 0;
  transition: opacity 350ms ease;
  -webkit-mask-image: radial-gradient(closest-side, #000 0%, transparent 100%);
  mask-image: radial-gradient(closest-side, #000 0%, transparent 100%);
}
[data-spot='on'] > .v3-floor-spot {
  opacity: 0.72;
}
.v3-stage-card {
  border: 1px solid rgba(15, 36, 62, 0.08);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.88);
  box-shadow: 0 2px 6px rgba(15, 36, 62, 0.05), 0 14px 30px -16px rgba(15, 36, 62, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.95);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  transition: border-color 250ms ease, box-shadow 250ms ease, transform 250ms ease;
}
.v3-stage-card-lit {
  border-color: rgba(13, 148, 136, 0.55);
  box-shadow: 0 4px 10px rgba(13, 148, 136, 0.12), 0 18px 36px -16px rgba(13, 148, 136, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.95);
}
@media (prefers-reduced-motion: reduce) {
  .v3-float, .v3-seam-pulse { animation: none; }
}

.glow-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:0.5rem;
  border:0;border-radius:9999px;font-weight:600;line-height:1.2;white-space:nowrap;cursor:pointer;
  -webkit-tap-highlight-color:transparent;transition:transform 180ms ease,background-color 180ms ease,box-shadow 180ms ease;
  --glow-ring:max(1.5px,0.11em);--glow-blur:0.08em;--glow-haze:0.16em}
.glow-btn:hover{transform:translateY(-1px)}
.glow-btn:active{transform:translateY(0)}
.glow-btn:focus-visible{outline:2px solid #0D9488;outline-offset:3px}
.glow-btn:disabled{cursor:not-allowed;opacity:0.5}
.glow-btn-teal{background:#0F766E;color:#ffffff;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.14),0 8px 20px -10px rgba(15,118,110,0.55)}
.glow-btn-teal:hover{background:#0D665F}
.glow-btn-navy{background:#0F243E;color:#ffffff;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12),0 8px 20px -10px rgba(15,36,62,0.5)}
.glow-btn-navy:hover{background:#17355A}
.glow-btn-outline{background:#ffffff;color:#0F243E;box-shadow:inset 0 0 0 1.25px rgba(15,36,62,0.22),0 4px 12px -8px rgba(15,36,62,0.2)}
.glow-btn-outline:hover{background:#F8FAFC}
.glow-label{position:relative;z-index:1;display:inline-flex;align-items:center;gap:inherit}
.glow-fx{position:absolute;inset:0;border-radius:inherit;pointer-events:none;mix-blend-mode:plus-lighter}
.glow-btn-outline .glow-fx{mix-blend-mode:normal;opacity:0.9}
.glow-fx[data-layer='bloom']{filter:blur(var(--glow-blur))}
.glow-fx[data-layer='haze']{filter:blur(var(--glow-haze));opacity:0.45}
.glow-ring{position:absolute;inset:0;border-radius:inherit;padding:var(--glow-ring);background:var(--glow-arcs,none);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.glow-fx[data-layer] .glow-ring{inset:calc(var(--glow-ring) * -0.25);padding:calc(var(--glow-ring) * 1.5)}
`;

// ============================================================================
// THEMED GLOW BUTTON (Conic Rim-Light Animation in Virtus Navy/Teal/Gold)
// ============================================================================
const GLOW_FRAMES = 163;
const GLOW_TRACKS = {
  white: [
    [0, 10], [12, 15], [20, 33], [30, 87], [40, 166], [48, 206], [56, 274], [62, 351], [66, 363], [70, 381],
    [80, 513], [88, 567], [96, 630], [104, 689], [110, 707], [124, 716], [140, 722], [152, 727],
  ],
  lead: [
    [0, 89], [16, 91], [24, 88], [32, 76], [40, 64], [48, 60], [56, 56], [64, 49], [72, 47], [80, 46], [88, 38],
    [96, 26], [110, 30], [140, 42], [148, 46], [152, 62], [156, 80], [160, 90],
  ],
  tint: [
    [0, 1], [30, 1], [50, 0.85], [54, 0.7], [57, 0.9], [62, 0.5], [68, 0.45], [76, 0.7], [84, 0.22], [94, 0.1],
    [100, 0], [142, 0], [148, 0.3], [154, 0.75], [160, 1],
  ],
  bright: [
    [0, 0], [14, 0.05], [24, 0.5], [36, 1], [140, 1], [150, 0.6], [158, 0.15], [162, 0],
  ],
};

const GLOW_REST = [
  [0, 1, 0, 0], [0.165, 1, 0, 0], [0.22, 0.8, 0.15, 0], [0.27, 0.62, 0.18, 0], [0.32, 0.48, 0.15, 0.05],
  [0.37, 0.38, 0.15, 0.07], [0.42, 0.28, 0.2, 0.1], [0.47, 0.2, 0.2, 0.1], [0.52, 0.15, 0.2, 0.08],
  [0.62, 0.1, 0.2, 0.05], [0.72, 0.07, 0.17, 0.03], [0.87, 0.03, 0.15, 0.02], [1.03, 0, 0.14, 0.01],
  [1.2, 0, 0.08, 0], [1.32, 0, 0, 0],
];

const GLOW_BRIGHT = [
  [0, 1.2, 0, 0], [0.31, 1.2, 0, 0], [0.37, 0.85, 0.05, 0.2], [0.42, 0.55, 0.05, 0.45], [0.47, 0.32, 0.15, 0.5],
  [0.52, 0.18, 0.3, 0.45], [0.57, 0.1, 0.4, 0.35], [0.62, 0.06, 0.55, 0.2], [0.67, 0.05, 0.45, 0.12],
  [0.72, 0.06, 0.25, 0.08], [0.77, 0.08, 0.1, 0.03], [0.82, 0.06, 0.07, 0.02], [0.88, 0.04, 0.05, 0],
  [0.99, 0.015, 0.01, 0], [1.07, 0, 0, 0],
];

const GLOW_TINT = [
  [-1.1, 0, 0, 0], [-0.96, 0, 0.27, 0], [-0.83, 0, 0.6, 0], [-0.69, 0, 0.95, 0], [-0.56, 0, 1, 0],
  [-0.43, 0, 1, 0.12], [-0.36, 0, 0.9, 0.3], [-0.3, 0, 0.5, 0.6], [-0.23, 0, 0.3, 0.8], [-0.165, 0.03, 0.05, 1],
  [0.23, 0.03, 0.05, 1], [0.3, 0, 0.15, 0.8], [0.36, 0, 0.3, 0.6], [0.43, 0, 0.45, 0.35], [0.5, 0, 0.55, 0.22],
  [0.56, 0, 0.45, 0.18], [0.69, 0, 0.37, 0.17], [0.83, 0, 0.33, 0.15], [0.96, 0, 0.17, 0.15], [1.09, 0, 0.17, 0.1],
  [1.36, 0, 0.12, 0.07], [1.62, 0, 0.07, 0.04], [2.15, 0, 0, 0],
];

const GLOW_HOVER_START = 8;

function glowPeriodic(points, lap = 0) {
  const p = [
    ...points.slice(-2).map(([x, y]) => [x - GLOW_FRAMES, y - lap]),
    ...points,
    ...points.slice(0, 2).map(([x, y]) => [x + GLOW_FRAMES, y + lap]),
  ];
  const n = p.length;
  const h = p.slice(0, -1).map((q, i) => p[i + 1][0] - q[0]);
  const d = p.slice(0, -1).map((q, i) => (p[i + 1][1] - q[1]) / h[i]);
  const m = p.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    return (
      (3 * (h[i - 1] + h[i])) /
      ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
    );
  });
  return (x) => {
    let i = 0;
    while (i < n - 2 && p[i + 1][0] <= x) i++;
    const t = (x - p[i][0]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * p[i][1] +
      (t3 - 2 * t2 + t) * h[i] * m[i] +
      (-2 * t3 + 3 * t2) * p[i + 1][1] +
      (t3 - t2) * h[i] * m[i + 1]
    );
  };
}

const GLOW_CURVES = {
  white: glowPeriodic(GLOW_TRACKS.white, 720),
  lead: glowPeriodic(GLOW_TRACKS.lead),
  tint: glowPeriodic(GLOW_TRACKS.tint),
  bright: glowPeriodic(GLOW_TRACKS.bright),
};

function glowLight(table, d, out, k) {
  if (d <= table[0][0] || d >= table[table.length - 1][0]) return;
  let i = 1;
  while (table[i][0] < d) i++;
  const a = table[i - 1];
  const b = table[i];
  const t = (d - a[0]) / (b[0] - a[0]);
  for (let c = 1; c < 4; c++) out[c - 1] += k * (a[c] + (b[c] - a[c]) * t);
}

function glowPill(w, h) {
  const r = h / 2;
  const L = Math.max(w - h, 0);
  const P = 2 * L + 2 * Math.PI * r;

  function point(s) {
    s = ((s % P) + P) % P;
    if (s < L / 2) return [s, -r];
    s -= L / 2;
    if (s < Math.PI * r) return [L / 2 + r * Math.sin(s / r), -r * Math.cos(s / r)];
    s -= Math.PI * r;
    if (s < L) return [L / 2 - s, r];
    s -= L;
    if (s < Math.PI * r) return [-L / 2 - r * Math.sin(s / r), r * Math.cos(s / r)];
    return [-L / 2 + s - Math.PI * r, -r];
  }

  function along(deg) {
    const lap = Math.floor(deg / 360);
    const th = ((deg - lap * 360) * Math.PI) / 180;
    const dx = Math.sin(th);
    const dy = -Math.cos(th);
    const t = Math.abs(dy) > 1e-9 ? r / Math.abs(dy) : Infinity;
    let s;
    if (Math.abs(t * dx) <= L / 2) {
      const x = t * dx;
      s = dy < 0 ? (x >= 0 ? x : P + x) : L / 2 + Math.PI * r + (L / 2 - x);
    } else {
      const ox = dx > 0 ? L / 2 : -L / 2;
      const k = dx * ox;
      const u = k + Math.sqrt(Math.max(0, k * k - ox * ox + r * r));
      const px = u * dx - ox;
      const py = u * dy;
      s =
        dx > 0
          ? L / 2 + r * Math.atan2(px, -py)
          : 1.5 * L + Math.PI * r + r * Math.atan2(-px, py);
    }
    return s + lap * P;
  }

  return { P, point, along };
}

function glowHex(c, fallback) {
  const m = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(c.trim());
  if (!m) return fallback;
  const v = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
}

function glowShape(rim, h, f, which) {
  const deg = (t) => GLOW_CURVES.white(t) + (which ? GLOW_CURVES.lead(t) : 0);
  const a = deg(f);
  const v = Math.abs(rim.along(deg(f + 0.5)) - rim.along(deg(f - 0.5))) / h;
  const ends = 0.65 + 0.35 * Math.abs(Math.cos((a * Math.PI) / 180));
  return { s: rim.along(a), scale: ends * (1 + 1.6 * v), gain: 1 / (1 + (v / 0.5) ** 4) };
}

function glowPaint(rim, h, f, c1, c2) {
  const bright = clamp01(GLOW_CURVES.bright(f));
  const tint = clamp01(GLOW_CURVES.tint(f));
  const A = glowShape(rim, h, f, 0);
  const B = glowShape(rim, h, f, 1);
  const n = Math.max(16, Math.ceil(rim.P / (h / 18)));
  const wrap = (d) => ((((d + rim.P / 2) % rim.P) + rim.P) % rim.P) - rim.P / 2;
  const colors = [];
  const lit = [];
  const deg = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * rim.P;
    const [x, y] = rim.point(s);
    deg.push(i === n ? 360 : ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360);
    const c = [0, 0, 0];
    const dA = Math.abs(wrap(s - A.s)) / (h * A.scale);
    glowLight(GLOW_REST, dA, c, (1 - bright) * A.gain);
    glowLight(GLOW_BRIGHT, dA, c, bright * A.gain);
    glowLight(GLOW_TINT, wrap(s - B.s) / (h * B.scale), c, tint * B.gain);
    const rgb = [0, 1, 2].map((k) => Math.min(255, 255 * c[0] + c1[k] * c[1] + c2[k] * c[2]));
    const a = Math.max(...rgb) / 255;
    lit.push(a > 0.004);
    colors.push(
      a > 0.004
        ? `rgb(${rgb.map((v) => Math.round(v / a)).join(' ')} / ${a.toFixed(3)})`
        : 'transparent'
    );
  }
  const stops = [];
  for (let i = 0; i <= n; i++) {
    if (i === 0 || i === n || lit[i] || lit[i - 1] || lit[i + 1]) {
      stops.push(`${colors[i]} ${deg[i].toFixed(2)}deg`);
    }
  }
  return `conic-gradient(${stops.join(',')})`;
}

const GLOW_VARIANTS = {
  teal: {
    baseClass: 'glow-btn glow-btn-teal',
    defaultColors: ['#2DD4BF', '#F59E0B'],
  },
  navy: {
    baseClass: 'glow-btn glow-btn-navy',
    defaultColors: ['#14B8A6', '#F59E0B'],
  },
  outline: {
    baseClass: 'glow-btn glow-btn-outline',
    defaultColors: ['#0D9488', '#D97706'],
  },
};

function GlowButton({
  variant = 'teal',
  trigger = 'always',
  duration = 5.4,
  colors,
  type = 'button',
  className = '',
  children,
  ...props
}) {
  const localRef = useRef(null);
  const preset = GLOW_VARIANTS[variant] || GLOW_VARIANTS.teal;
  const [c1, c2] = colors || preset.defaultColors;
  const disabled = !!props.disabled;

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    const tints = [glowHex(c1, [20, 184, 166]), glowHex(c2, [245, 158, 11])];
    const fps = GLOW_FRAMES / Math.max(duration, 0.5);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rim = glowPill(1, 1);
    let h = 1;
    let frame = 0;
    let from = 0;
    let start = 0;
    let raf = 0;
    let hovered = false;
    let visible = true;
    let stopAt = Infinity;

    const draw = () =>
      el.style.setProperty('--glow-arcs', glowPaint(rim, h, frame % GLOW_FRAMES, tints[0], tints[1]));

    function tick(now) {
      raf = 0;
      frame = from + (now - start) * 0.001 * fps;
      if (frame >= stopAt) {
        frame = 0;
        stopAt = Infinity;
        draw();
        return;
      }
      draw();
      raf = requestAnimationFrame(tick);
    }

    function sync() {
      const still = motion.matches || el.disabled;
      const play = !still && visible && (trigger === 'always' || hovered || stopAt < Infinity);
      if (still) frame = 0;
      if (play && !raf) {
        from = frame;
        start = performance.now();
        raf = requestAnimationFrame(tick);
      }
      if (!play && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      if (!raf) draw();
    }

    const enter = () => {
      hovered = true;
      if (trigger === 'hover' && frame % GLOW_FRAMES === 0) frame = GLOW_HOVER_START;
      stopAt = Infinity;
      sync();
    };
    const leave = () => {
      hovered = el.matches(':hover') || el.matches(':focus-visible');
      if (!hovered && trigger === 'hover' && raf) stopAt = Math.ceil(frame / GLOW_FRAMES) * GLOW_FRAMES;
      sync();
    };

    const resize = () => {
      h = el.offsetHeight || 1;
      rim = glowPill(el.offsetWidth || 1, h);
      if (!raf) draw();
    };

    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('focus', enter);
    el.addEventListener('blur', leave);
    motion.addEventListener('change', sync);
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    io.observe(el);
    resize();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('focus', enter);
      el.removeEventListener('blur', leave);
      motion.removeEventListener('change', sync);
      ro.disconnect();
      io.disconnect();
    };
  }, [trigger, duration, c1, c2, disabled]);

  return (
    <button ref={localRef} type={type} className={`${preset.baseClass} ${className}`.trim()} {...props}>
      <span className="glow-fx" data-layer="haze" aria-hidden="true">
        <span className="glow-ring" />
      </span>
      <span className="glow-fx" data-layer="bloom" aria-hidden="true">
        <span className="glow-ring" />
      </span>
      <span className="glow-fx" aria-hidden="true">
        <span className="glow-ring" />
      </span>
      <span className="glow-label">{children}</span>
    </button>
  );
}


// ============================================================================
// REUSABLE BRAND & 3D SUB-COMPONENTS
// ============================================================================

function useCanvasCursor(canvasRef) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const E = {
      friction: 0.5,
      trails: 20,
      size: 50,
      dampening: 0.25,
      tension: 0.98,
    };

    let running = true;
    let started = false;
    let rafId = 0;
    let oscValue = 0;
    const pos = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    let lines = [];

    class Wave {
      constructor(opts = {}) {
        this.phase = opts.phase || 0;
        this.offset = opts.offset || 0;
        this.frequency = opts.frequency || 0.001;
        this.amplitude = opts.amplitude || 1;
      }
      update() {
        this.phase += this.frequency;
        oscValue = this.offset + Math.sin(this.phase) * this.amplitude;
        return oscValue;
      }
    }

    class TrailNode {
      constructor() {
        this.x = pos.x;
        this.y = pos.y;
        this.vx = 0;
        this.vy = 0;
      }
    }

    class Line {
      constructor(opts = {}) {
        this.spring = opts.spring + 0.1 * Math.random() - 0.02;
        this.friction = E.friction + 0.01 * Math.random() - 0.002;
        this.nodes = [];
        for (let i = 0; i < E.size; i++) {
          this.nodes.push(new TrailNode());
        }
      }
      update() {
        let e = this.spring;
        let t = this.nodes[0];
        t.vx += (pos.x - t.x) * e;
        t.vy += (pos.y - t.y) * e;
        for (let i = 0, a = this.nodes.length; i < a; i++) {
          t = this.nodes[i];
          if (i > 0) {
            const prev = this.nodes[i - 1];
            t.vx += (prev.x - t.x) * e;
            t.vy += (prev.y - t.y) * e;
            t.vx += prev.vx * E.dampening;
            t.vy += prev.vy * E.dampening;
          }
          t.vx *= this.friction;
          t.vy *= this.friction;
          t.x += t.vx;
          t.y += t.vy;
          e *= E.tension;
        }
      }
      draw() {
        let curr = this.nodes[0];
        let x = curr.x;
        let y = curr.y;
        ctx.beginPath();
        ctx.moveTo(x, y);
        let i = 1;
        const limit = this.nodes.length - 2;
        for (; i < limit; i++) {
          curr = this.nodes[i];
          const next = this.nodes[i + 1];
          x = 0.5 * (curr.x + next.x);
          y = 0.5 * (curr.y + next.y);
          ctx.quadraticCurveTo(curr.x, curr.y, x, y);
        }
        curr = this.nodes[i];
        const next = this.nodes[i + 1];
        ctx.quadraticCurveTo(curr.x, curr.y, next.x, next.y);
        ctx.stroke();
        ctx.closePath();
      }
    }

    const colorWave = new Wave({
      phase: Math.random() * 2 * Math.PI,
      amplitude: 85,
      frequency: 0.0015,
      offset: 285,
    });

    const initLines = () => {
      lines = [];
      for (let i = 0; i < E.trails; i++) {
        lines.push(new Line({ spring: 0.4 + (i / E.trails) * 0.025 }));
      }
    };

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    const render = () => {
      if (!running) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const hue = Math.round(colorWave.update());
      ctx.strokeStyle = `hsla(${hue}, 70%, 46%, 0.22)`;
      ctx.lineWidth = 1.15;
      for (let i = 0; i < lines.length; i++) {
        lines[i].update();
        lines[i].draw();
      }
      rafId = window.requestAnimationFrame(render);
    };

    const updatePointer = (e) => {
      if (e.touches && e.touches.length > 0) {
        pos.x = e.touches[0].clientX;
        pos.y = e.touches[0].clientY;
      } else {
        pos.x = e.clientX;
        pos.y = e.clientY;
      }
    };

    const onFirstMove = (e) => {
      updatePointer(e);
      if (!started) {
        started = true;
        initLines();
        render();
      }
    };

    const onFocus = () => {
      if (!running) {
        running = true;
        if (started) render();
      }
    };

    resizeCanvas();
    document.addEventListener('mousemove', onFirstMove, { passive: true });
    document.addEventListener('touchstart', onFirstMove, { passive: true });
    document.addEventListener('touchmove', updatePointer, { passive: true });
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    window.addEventListener('focus', onFocus);

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousemove', onFirstMove);
      document.removeEventListener('touchstart', onFirstMove);
      document.removeEventListener('touchmove', updatePointer);
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('orientationchange', resizeCanvas);
      window.removeEventListener('focus', onFocus);
    };
  }, [canvasRef]);
}

function CanvasCursor() {
  const canvasRef = useRef(null);
  useCanvasCursor(canvasRef);
  return (
    <canvas
      id="canvas"
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}

function VirtusLogo({ dark = false }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F243E] shadow-sm ring-1 ring-white/15">
        <svg viewBox="0 0 36 36" className="h-6 w-6" fill="none" aria-hidden="true">
          <path
            d="M7 9.5L15.8 27.5H19.8L28.8 9.5H24.2L17.9 22.7L11.7 9.5H7Z"
            fill="#14B8A6"
          />
          <path d="M14.5 9.5L17.9 16.8L21.3 9.5H14.5Z" fill="#F59E0B" />
        </svg>
      </div>
      <div className="leading-tight">
        <div
          className={`text-base font-bold tracking-tight ${
            dark ? 'text-white' : 'text-[#0F243E]'
          }`}
        >
          Virtus HR Solutions
        </div>
        <div className="text-[10px] font-semibold tracking-[0.18em] text-[#D97706] uppercase">
          STRENGTH IN PEOPLE
        </div>
      </div>
    </div>
  );
}

function FaceMark({ slab, side, u, v, w, h, fill, glow = false }) {
  const [x, y] = facePoint(slab, side, u, v);
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) matrix(${FACE_MATRIX[side]} 0 0)`}>
      {glow && (
        <rect
          x={-w / 2 - 2}
          y={-h / 2 - 3}
          width={w + 4}
          height={h + 6}
          rx={h}
          fill={fill}
          filter="url(#v3-blur-sm)"
          opacity="0.8"
        />
      )}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={fill} />
    </g>
  );
}

function PanelLine({ slab, side, v, from = 0.14, to = 0.86 }) {
  const [x1, y1] = facePoint(slab, side, from, v);
  const [x2, y2] = facePoint(slab, side, to, v);
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94A3B8" strokeWidth="0.9" opacity="0.55" />;
}

function Fastener({ slab, x, y }) {
  const [px, py] = projectIso(x, y, CX, slab.top);
  return (
    <g transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) matrix(${FACE_MATRIX.top} 0 0)`}>
      <circle r="6" fill="url(#v3-hole)" stroke="#CBD5E1" strokeWidth="1" />
    </g>
  );
}

function PlateNumber({ slab, n, main = false }) {
  const k = slab.half * 0.56;
  const [x, y] = projectIso(k, k, CX, slab.top);
  const plane = `matrix(${FACE_MATRIX.top} 0 0) rotate(-45)`;
  const label = String(n).padStart(2, '0');
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} aria-hidden="true">
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="24"
        fontWeight="600"
        letterSpacing="2"
        transform={`translate(0 0.9) ${plane}`}
        fill="#FFFFFF"
        opacity="0.95"
      >
        {label}
      </text>
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="24"
        fontWeight="600"
        letterSpacing="2"
        transform={plane}
        fill={main ? '#0D9488' : '#94A3B8'}
      >
        {label}
      </text>
    </g>
  );
}

// 3D Extruded Virtus "V" emblem inlaid on top plate
const VIRTUS_V_EXTRUDE = ['#0B4F4A', '#0D5E58', '#0E6E66', '#0F766E', '#11887E', '#149B90'];
function Virtus3DMark({ x, y }) {
  const plane = (lift) =>
    `translate(${x} ${y - lift}) matrix(${FACE_MATRIX.top} 0 0) scale(1.85) translate(-18 -18)`;
  return (
    <g aria-hidden="true">
      <g transform={`${plane(0)} translate(2 2)`} opacity="0.22" filter="url(#v3-blur-sm)">
        <path d="M7 9.5L15.8 27.5H19.8L28.8 9.5H24.2L17.9 22.7L11.7 9.5H7Z" fill="#0F243E" />
      </g>
      {VIRTUS_V_EXTRUDE.map((fill, k) => (
        <g key={fill} transform={plane(k)}>
          <path d="M7 9.5L15.8 27.5H19.8L28.8 9.5H24.2L17.9 22.7L11.7 9.5H7Z" fill={fill} />
        </g>
      ))}
      <g transform={plane(VIRTUS_V_EXTRUDE.length)}>
        <path
          d="M7 9.5L15.8 27.5H19.8L28.8 9.5H24.2L17.9 22.7L11.7 9.5H7Z"
          fill="url(#v3-logo-teal)"
          stroke="#99F6E4"
          strokeWidth="0.6"
        />
        <path d="M14.5 9.5L17.9 16.8L21.3 9.5H14.5Z" fill="#F59E0B" />
      </g>
    </g>
  );
}

function CrystalBead({ size, gold = false }) {
  return (
    <g filter="url(#v3-crystal-shadow)">
      <circle r={size * 1.55} fill={gold ? 'url(#v3-gold-halo)' : 'url(#v3-teal-halo)'} />
      <circle r={size} fill={gold ? 'url(#v3-gold-body)' : 'url(#v3-teal-body)'} />
      <circle r={size - 0.5} fill="none" stroke="url(#v3-crystal-rim)" strokeWidth="0.9" />
      <ellipse
        cx={-size * 0.32}
        cy={-size * 0.38}
        rx={size * 0.34}
        ry={size * 0.18}
        transform={`rotate(-30 ${-size * 0.32} ${-size * 0.38})`}
        fill="#FFFFFF"
        opacity="0.92"
      />
    </g>
  );
}

function HeroFloorGrid({ sectionRef }) {
  const wrapRef = useRef(null);
  const spotRef = useRef(null);
  const litRef = useRef(null);
  const SPOT = 340;

  useEffect(() => {
    const el = wrapRef.current;
    const spot = spotRef.current;
    const lit = litRef.current;
    const section = sectionRef.current;
    if (!el || !spot || !lit || !section) return;

    const updateSize = () => {
      const r = section.getBoundingClientRect();
      lit.style.width = `${r.width}px`;
      lit.style.height = `${r.height}px`;
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(section);

    let frame = 0;
    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = section.getBoundingClientRect();
        const x = e.clientX - box.left - SPOT / 2;
        const y = e.clientY - box.top - SPOT / 2;
        spot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        lit.style.transform = `translate3d(${-x}px, ${-y}px, 0)`;
        el.dataset.spot = 'on';
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      el.dataset.spot = 'off';
    };

    section.addEventListener('pointermove', onMove);
    section.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      section.removeEventListener('pointermove', onMove);
      section.removeEventListener('pointerleave', onLeave);
    };
  }, [sectionRef]);

  const patternPath = 'M0 24L42 0L84 24M0 24L42 48L84 24';

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      data-spot="off"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <svg className="v3-floor absolute inset-0 h-full w-full" width="100%" height="100%">
        <defs>
          <pattern id="v3-grid-base" width="84" height="48" patternUnits="userSpaceOnUse">
            <path d={patternPath} fill="none" stroke="#CBD5E1" strokeWidth="0.9" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#v3-grid-base)" />
      </svg>

      <div ref={spotRef} style={{ width: SPOT, height: SPOT }} className="v3-floor-spot">
        <div ref={litRef} className="absolute top-0 left-0">
          <svg className="block h-full w-full" width="100%" height="100%">
            <defs>
              <pattern id="v3-grid-lit" width="84" height="48" patternUnits="userSpaceOnUse">
                <path d={patternPath} fill="none" stroke="#0D9488" strokeWidth="1.15" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#v3-grid-lit)" />
          </svg>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// INTERACTIVE 5-LAYER ISOMETRIC 3D CORE VISUAL (VIRTUS SERVICES)
// ============================================================================
function Virtus3DCoreVisual({ onSelectLayer }) {
  const [lockedOpen, setLockedOpen] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [hoveredStage, setHoveredStage] = useState(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });

  // Damped spring state for explode progress (0 = stacked, 1 = 5 layers apart)
  const [progress, setProgress] = useState(0);
  const [beadT, setBeadT] = useState(0);

  const springRef = useRef({ value: 0, velocity: 0, target: 0 });
  const open = lockedOpen || hoverOpen;

  useEffect(() => {
    springRef.current.target = open ? 1 : 0;
  }, [open]);

  // Smooth spring animation loop
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const stiffness = 110;
    const damping = 21;

    const tick = (now) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      const s = springRef.current;
      const force = (s.target - s.value) * stiffness;
      const accel = force - s.velocity * damping;
      s.velocity += accel * dt;
      s.value += s.velocity * dt;

      if (Math.abs(s.target - s.value) < 0.0008 && Math.abs(s.velocity) < 0.0008) {
        s.value = s.target;
        s.velocity = 0;
      }

      const clamped = clamp01(s.value);
      setProgress((prev) => (Math.abs(prev - clamped) > 0.0005 ? clamped : prev));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Connector light-bead loop while layers are open
  useEffect(() => {
    if (!open) {
      setBeadT(0);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const cycleMs = 2400;
    const step = (now) => {
      setBeadT(((now - start) % cycleMs) / cycleMs);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [open]);

  const handlePointerMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - box.left) / box.width - 0.5) * 2;
    const ny = ((e.clientY - box.top) / box.height - 0.5) * 2;
    setPointer({ x: nx, y: ny });
  };

  const handlePointerLeave = () => {
    setPointer({ x: 0, y: 0 });
    setHoverOpen(false);
    setHoveredStage(null);
  };

  const rotY = pointer.x * 4.5;
  const rotX = pointer.y * -4.5 + progress * 4;
  const ringOffsetX = pointer.x * 11;
  const ringOffsetY = pointer.y * 11;
  const bgOffsetX = pointer.x * -5;
  const bgOffsetY = pointer.y * -5;

  const orbitOpacity = 1 - progress * 0.82;
  const shadowOpacity = 1 - progress * 0.45;
  const hintOpacity = clamp01(1 - progress * 4);
  const mainRingOpacity = clamp01((progress - 0.42) / 0.45);
  const connectorOpacity = clamp01((progress - 0.5) / 0.38);

  return (
    <div className="w-full">
      {/* Main Interactive Isometric Canvas */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="relative mx-auto aspect-square w-full max-w-[680px] select-none"
      >
        <div className="absolute inset-0">
          {/* Soft ambient halo behind ceramic stack */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[8%] rounded-full"
            style={{
              background:
                'radial-gradient(closest-side, rgba(255,255,255,0.92), rgba(255,255,255,0))',
            }}
          />

          {/* Subtle technical depth backdrop */}
          <div
            className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out"
            style={{ transform: `translate3d(${bgOffsetX}px, ${bgOffsetY}px, 0)` }}
          >
            <svg viewBox="0 0 1000 1000" aria-hidden="true" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id="v3-glass-pane" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ffffff" stopOpacity="0.7" />
                  <stop offset="1" stopColor="#ffffff" stopOpacity="0.1" />
                </linearGradient>
                <linearGradient id="v3-axis-v" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#94A3B8" stopOpacity="0" />
                  <stop offset="0.5" stopColor="#94A3B8" stopOpacity="0.4" />
                  <stop offset="1" stopColor="#94A3B8" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="v3-axis-h" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#94A3B8" stopOpacity="0" />
                  <stop offset="0.5" stopColor="#94A3B8" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#94A3B8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g fill="url(#v3-glass-pane)" stroke="#CBD5E1" strokeWidth="1" opacity="0.32">
                <rect width="270" height="230" rx="22" transform="matrix(0.866 -0.5 0 1 240 305)" />
                <rect width="270" height="230" rx="22" transform="matrix(0.866 0.5 0 1 515 160)" />
              </g>
              <rect x={CX - 0.5} y="110" width="1" height="780" fill="url(#v3-axis-v)" />
              <rect x="70" y={CY - 0.5} width="860" height="1" fill="url(#v3-axis-h)" />
              <g fill="#94A3B8">
                {TECH_DOTS.map(([dx, dy, dr], idx) => (
                  <circle key={idx} cx={dx} cy={dy} r={dr} opacity={0.3 + (idx % 4) * 0.1} />
                ))}
              </g>
            </svg>
          </div>

          {/* Back Orbital Rings & Back Half Crystal Beads */}
          <div
            className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out"
            style={{
              opacity: orbitOpacity,
              transform: `translate3d(${ringOffsetX}px, ${ringOffsetY}px, 0)`,
            }}
          >
            <svg viewBox="0 0 1000 1000" aria-hidden="true" className="h-full w-full overflow-visible">
              <defs>
                <clipPath id="v3-clip-back">
                  <rect x="-200" y="-200" width="1400" height={CY + 200} />
                </clipPath>
                <linearGradient id="v3-teal-body" x1="0.15" y1="0.1" x2="0.85" y2="0.95">
                  <stop offset="0" stopColor="#CCFBF1" stopOpacity="0.95" />
                  <stop offset="0.5" stopColor="#2DD4BF" stopOpacity="0.9" />
                  <stop offset="1" stopColor="#0F766E" stopOpacity="0.95" />
                </linearGradient>
                <linearGradient id="v3-gold-body" x1="0.15" y1="0.1" x2="0.85" y2="0.95">
                  <stop offset="0" stopColor="#FEF3C7" stopOpacity="0.95" />
                  <stop offset="0.5" stopColor="#FBBF24" stopOpacity="0.9" />
                  <stop offset="1" stopColor="#D97706" stopOpacity="0.95" />
                </linearGradient>
                <linearGradient id="v3-crystal-rim" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
                  <stop offset="1" stopColor="#0F243E" stopOpacity="0.45" />
                </linearGradient>
                <radialGradient id="v3-teal-halo" cx="0.5" cy="0.5" r="0.5">
                  <stop offset="0.5" stopColor="#14B8A6" stopOpacity="0.16" />
                  <stop offset="1" stopColor="#14B8A6" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="v3-gold-halo" cx="0.5" cy="0.5" r="0.5">
                  <stop offset="0.5" stopColor="#F59E0B" stopOpacity="0.18" />
                  <stop offset="1" stopColor="#F59E0B" stopOpacity="0" />
                </radialGradient>
                <filter id="v3-crystal-shadow" x="-80%" y="-80%" width="260%" height="260%">
                  <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F243E" floodOpacity="0.22" />
                </filter>
              </defs>
              <g fill="none" stroke="#CBD5E1" strokeWidth="1.1">
                <ellipse cx={CX} cy={CY} rx={RING_RX[0]} ry={RING_RX[0] * RING_FLATTEN} opacity="0.85" />
                <ellipse cx={CX} cy={CY} rx={RING_RX[1]} ry={RING_RX[1] * RING_FLATTEN} opacity="0.65" />
              </g>
              <g clipPath="url(#v3-clip-back)">
                {ORBIT_NODES.map((node, i) => {
                  const rx = RING_RX[node.ring];
                  const dur = node.ring === 0 ? 55 : 78;
                  const reverse = node.ring === 1;
                  const start = node.angle / 360;
                  const begin = -dur * (reverse ? 1 - start : start);
                  return (
                    <g key={i}>
                      <CrystalBead size={node.size} gold={i % 3 === 1} />
                      <animateMotion
                        dur={`${dur}s`}
                        begin={`${begin}s`}
                        repeatCount="indefinite"
                        path={ringPath(rx)}
                        {...(reverse
                          ? { keyPoints: '1;0', keyTimes: '0;1', calcMode: 'linear' }
                          : {})}
                      />
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Floor Contact Shadow */}
          <div className="pointer-events-none absolute inset-0" style={{ opacity: shadowOpacity }}>
            <svg viewBox="0 0 1000 1000" aria-hidden="true" className="h-full w-full overflow-visible">
              <defs>
                <filter id="v3-blur-lg" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="24" />
                </filter>
                <filter id="v3-blur-md" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="9" />
                </filter>
              </defs>
              <path d={SHADOW_OUTER_PATH} fill="#0F243E" opacity="0.16" filter="url(#v3-blur-lg)" />
              <path d={SHADOW_INNER_PATH} fill="#0F243E" opacity="0.18" filter="url(#v3-blur-md)" />
            </svg>
          </div>

          {/* Tilted Floating 5-Plate Isometric Core + Hairline Connectors */}
          <div className="pointer-events-none absolute inset-0" style={{ perspective: '1400px' }}>
            <div
              className="absolute inset-0 transition-transform duration-150 ease-out"
              style={{
                transform: `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`,
              }}
            >
              <div className="v3-float absolute inset-0">
                {/* 5 Ceramic Isometric Plates */}
                <svg
                  viewBox="0 0 1000 1000"
                  role="img"
                  aria-label="Virtus HR Solutions 5-layer isometric consulting stack"
                  className="absolute inset-0 h-full w-full overflow-visible"
                >
                  <defs>
                    <linearGradient id="v3-side" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0" stopColor="#F8FAFC" />
                      <stop offset="0.46" stopColor="#E6EEED" />
                      <stop offset="0.5" stopColor="#D3DFDD" />
                      <stop offset="1" stopColor="#E2E8F0" />
                    </linearGradient>
                    <linearGradient id="v3-side-shade" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0.45" stopColor="#0F243E" stopOpacity="0" />
                      <stop offset="1" stopColor="#0F243E" stopOpacity="0.16" />
                    </linearGradient>
                    <linearGradient id="v3-bevel" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#FFFFFF" />
                      <stop offset="1" stopColor="#DDE6E5" />
                    </linearGradient>
                    <linearGradient id="v3-top" x1="0.1" y1="0" x2="0.9" y2="1">
                      <stop offset="0" stopColor="#FFFFFF" />
                      <stop offset="1" stopColor="#EFF5F4" />
                    </linearGradient>
                    <linearGradient id="v3-inlay" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#E6F2F0" />
                      <stop offset="1" stopColor="#FFFFFF" />
                    </linearGradient>
                    <linearGradient id="v3-seam" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0" stopColor="#5EEAD4" />
                      <stop offset="0.5" stopColor="#0D9488" />
                      <stop offset="1" stopColor="#F59E0B" />
                    </linearGradient>
                    <linearGradient id="v3-slot" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#334155" />
                      <stop offset="1" stopColor="#64748B" />
                    </linearGradient>
                    <linearGradient id="v3-logo-teal" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#2DD4BF" />
                      <stop offset="0.55" stopColor="#0D9488" />
                      <stop offset="1" stopColor="#0F766E" />
                    </linearGradient>
                    <radialGradient id="v3-hole" cx="0.5" cy="0.4" r="0.7">
                      <stop offset="0" stopColor="#CBD5E1" />
                      <stop offset="1" stopColor="#F1F5F9" />
                    </radialGradient>
                    <filter id="v3-blur-sm" x="-40%" y="-40%" width="180%" height="180%">
                      <feGaussianBlur stdDeviation="3.5" />
                    </filter>
                    <filter id="v3-blur-glow" x="-40%" y="-40%" width="180%" height="180%">
                      <feGaussianBlur stdDeviation="9" />
                    </filter>
                    <filter id="v3-blur-spill" x="-40%" y="-40%" width="180%" height="180%">
                      <feGaussianBlur stdDeviation="16" />
                    </filter>
                  </defs>

                  {PLATE_SLABS.map((slab, idx) => {
                    const dy = plateY(idx, progress);
                    const sc = plateScale(idx, progress);
                    const apart = plateProgress(idx, progress);
                    const geom = PLATE_GEOM[idx];
                    const isLit = hoveredStage === idx;

                    return (
                      <g
                        key={idx}
                        style={{
                          transformOrigin: '500px 500px',
                          transform: `translateY(${dy.toFixed(2)}px) scale(${sc.toFixed(4)})`,
                        }}
                      >
                        {/* Soft inter-plate shadow */}
                        {geom.castShadow && apart > 0.01 && (
                          <path
                            d={geom.castShadow}
                            fill="#0F243E"
                            filter="url(#v3-blur-spill)"
                            opacity={apart * 0.16}
                          />
                        )}

                        {/* Extra skirt thickness as thin plates part */}
                        {geom.skirtBody && apart > 0.01 && (
                          <g opacity={apart}>
                            <path d={geom.skirtBody} fill="url(#v3-side)" />
                            <path d={geom.skirtBody} fill="url(#v3-side-shade)" />
                            <path
                              d={geom.skirtBody}
                              fill="none"
                              stroke="#CBD5E1"
                              strokeWidth="1"
                              opacity="0.85"
                            />
                          </g>
                        )}

                        {/* Glowing Teal/Gold Seam under Main Layer (Layer 3) */}
                        {idx === MAIN_PLATE && (
                          <>
                            <g className="v3-seam-pulse">
                              <path
                                d={SEAM_SPILL_PATH}
                                fill="#14B8A6"
                                opacity="0.24"
                                filter="url(#v3-blur-spill)"
                              />
                              <path
                                d={SEAM_BODY_PATH}
                                fill="#0D9488"
                                opacity="0.6"
                                filter="url(#v3-blur-glow)"
                              />
                            </g>
                            <path d={SEAM_BODY_PATH} fill="url(#v3-seam)" />
                          </>
                        )}

                        {/* Slab Body + Top Face */}
                        <path d={geom.body} fill="url(#v3-side)" />
                        <path d={geom.body} fill="url(#v3-side-shade)" />
                        <path
                          d={geom.body}
                          fill="none"
                          stroke={isLit ? '#0D9488' : '#CBD5E1'}
                          strokeWidth={isLit ? '1.8' : '1'}
                          opacity="0.9"
                        />
                        <path
                          d={geom.top}
                          fill="url(#v3-bevel)"
                          stroke={isLit ? '#0D9488' : '#CBD5E1'}
                          strokeWidth={isLit ? '1.6' : '1'}
                        />
                        <path d={geom.topInset} fill="url(#v3-top)" stroke="#FFFFFF" strokeWidth="1" />
                        {geom.groove && (
                          <path d={geom.groove} fill="none" stroke="#CBD5E1" strokeWidth="1.2" />
                        )}
                        {geom.inlayOuter && (
                          <>
                            <path
                              d={geom.inlayOuter}
                              fill="url(#v3-inlay)"
                              stroke="#CBD5E1"
                              strokeWidth="1.2"
                            />
                            <path
                              d={geom.inlayInner}
                              fill="none"
                              stroke="#FFFFFF"
                              strokeWidth="1"
                              opacity="0.9"
                            />
                          </>
                        )}

                        {/* Engraved Plate Numbers (top-to-bottom 01..05) */}
                        {idx < 4 && <PlateNumber slab={slab} n={5 - idx} main={idx === MAIN_PLATE} />}

                        {/* Micro hardware details on Base & Mid slabs */}
                        {idx === 0 && (
                          <>
                            <FaceMark slab={BASE_SLAB} side="right" u={0.5} v={0.62} w={4.5} h={4.5} fill="url(#v3-slot)" />
                            <FaceMark slab={BASE_SLAB} side="right" u={0.58} v={0.62} w={4.5} h={4.5} fill="url(#v3-slot)" />
                            <FaceMark slab={BASE_SLAB} side="right" u={0.66} v={0.62} w={4.5} h={4.5} fill="url(#v3-slot)" />
                            <FaceMark slab={BASE_SLAB} side="left" u={0.32} v={0.62} w={4.5} h={4.5} fill="url(#v3-slot)" />
                            <FaceMark slab={BASE_SLAB} side="left" u={0.4} v={0.62} w={4.5} h={4.5} fill="url(#v3-slot)" />
                          </>
                        )}
                        {idx === 1 && (
                          <>
                            <PanelLine slab={BASE_SLAB} side="left" v={0.3} />
                            <PanelLine slab={BASE_SLAB} side="right" v={0.3} />
                          </>
                        )}
                        {idx === MAIN_PLATE && (
                          <>
                            <PanelLine slab={MID_SLAB} side="left" v={0.78} />
                            <PanelLine slab={MID_SLAB} side="right" v={0.78} />
                            <FaceMark slab={MID_SLAB} side="left" u={0.62} v={0.42} w={34} h={7.5} fill="url(#v3-slot)" />
                            <FaceMark slab={MID_SLAB} side="left" u={0.34} v={0.42} w={5} h={5} fill="url(#v3-slot)" />
                            <FaceMark slab={MID_SLAB} side="left" u={0.42} v={0.42} w={5} h={5} fill="url(#v3-slot)" />
                            <FaceMark slab={MID_SLAB} side="right" u={0.68} v={0.42} w={22} h={4.5} fill="url(#v3-slot)" />
                            <g className="v3-seam-pulse">
                              <FaceMark slab={MID_SLAB} side="left" u={0.2} v={0.42} w={7} h={2.8} fill="#F59E0B" glow />
                            </g>
                            <Fastener slab={MID_SLAB} x={0} y={-MID_SLAB.half + 28} />
                            <Fastener slab={MID_SLAB} x={-MID_SLAB.half + 28} y={0} />
                            <Fastener slab={MID_SLAB} x={MID_SLAB.half - 28} y={0} />
                            <Fastener slab={MID_SLAB} x={0} y={MID_SLAB.half - 28} />

                            {/* Glowing Core Ring when exploded */}
                            {mainRingOpacity > 0.01 && (
                              <g
                                transform={`translate(${CX} ${MID_SLAB.top}) matrix(${FACE_MATRIX.top} 0 0)`}
                                opacity={mainRingOpacity}
                              >
                                <circle r="80" fill="#14B8A6" filter="url(#v3-blur-spill)" opacity="0.22" />
                                <circle r="54" fill="none" stroke="#0D9488" strokeWidth="1.5" opacity="0.85" />
                                <circle
                                  r="36"
                                  fill="none"
                                  stroke="#F59E0B"
                                  strokeWidth="1.2"
                                  strokeDasharray="3 6"
                                  opacity="0.8"
                                />
                                <circle r="8" fill="#0D9488" />
                              </g>
                            )}
                          </>
                        )}

                        {/* Top Cap 3D Virtus "V" Mark */}
                        {idx === 4 && <Virtus3DMark x={CX} y={CAP_SLAB.top} />}
                      </g>
                    );
                  })}
                </svg>

                {/* Hairline Connectors + Animated Beads (Desktop/Tablet) */}
                {connectorOpacity > 0.01 && (
                  <svg
                    viewBox={`0 0 ${ARTBOARD} ${ARTBOARD}`}
                    aria-hidden="true"
                    style={{ opacity: connectorOpacity }}
                    className="pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible md:block"
                  >
                    {VIRTUS_3D_STAGES.map((stage, i) => {
                      const { edge, width } = STAGE_CARDS_POS[stage.side];
                      const cardEdge =
                        stage.side === 'left' ? (edge + width) * 10 : (100 - edge - width) * 10;
                      const dir = stage.side === 'right' ? 1 : -1;
                      const plateX = tipX(i, stage.side) + dir * 7;
                      const nodeX = cardEdge - dir * 10;
                      const y = cornerY(i);
                      const isLit = hoveredStage === i;
                      const localT = (beadT + i * 0.18) % 1;
                      const bx = nodeX + (plateX - nodeX) * localT;
                      const bOpacity = Math.sin(Math.PI * localT);
                      const accentColor = stage.main ? '#F59E0B' : '#0D9488';

                      return (
                        <g key={stage.id}>
                          <line
                            x1={plateX}
                            x2={nodeX}
                            y1={y}
                            y2={y}
                            stroke={isLit ? accentColor : '#CBD5E1'}
                            strokeWidth={isLit ? '1.6' : '1.1'}
                          />
                          <circle cx={plateX} cy={y} r="2.8" fill="#64748B" />
                          <circle
                            cx={nodeX}
                            cy={y}
                            r={stage.main ? 9.5 : 7.5}
                            fill={accentColor}
                            opacity={isLit || stage.main ? 0.24 : 0.14}
                          />
                          <circle cx={nodeX} cy={y} r="3.6" fill={accentColor} />
                          <circle cx={bx} cy={y} r="2.8" fill={accentColor} opacity={bOpacity} />
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
            </div>
          </div>

          {/* Front Half Orbital Crystal Beads */}
          <div
            className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-out"
            style={{
              opacity: orbitOpacity,
              transform: `translate3d(${ringOffsetX}px, ${ringOffsetY}px, 0)`,
            }}
          >
            <svg viewBox="0 0 1000 1000" aria-hidden="true" className="h-full w-full overflow-visible">
              <defs>
                <clipPath id="v3-clip-front">
                  <rect x="-200" y={CY} width="1400" height="700" />
                </clipPath>
              </defs>
              <g clipPath="url(#v3-clip-front)">
                {ORBIT_NODES.map((node, i) => {
                  const rx = RING_RX[node.ring];
                  const dur = node.ring === 0 ? 55 : 78;
                  const reverse = node.ring === 1;
                  const start = node.angle / 360;
                  const begin = -dur * (reverse ? 1 - start : start);
                  return (
                    <g key={i}>
                      <CrystalBead size={node.size} gold={i % 3 === 1} />
                      <animateMotion
                        dur={`${dur}s`}
                        begin={`${begin}s`}
                        repeatCount="indefinite"
                        path={ringPath(rx)}
                        {...(reverse
                          ? { keyPoints: '1;0', keyTimes: '0;1', calcMode: 'linear' }
                          : {})}
                      />
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Floating Glassmorphic Service Cards beside the 5 Exploded Plates (md+) */}
          <div className="pointer-events-none absolute inset-0 z-20 hidden md:block">
            <div
              className="absolute inset-0 transition-transform duration-150 ease-out"
              style={{
                transform: `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`,
              }}
            >
              <ul
                aria-label="Virtus HR Solutions 5 consulting layers"
                className="v3-float absolute inset-0 m-0 list-none p-0"
              >
                {VIRTUS_3D_STAGES.map((stage, i) => {
                  const Icon = stage.icon;
                  const { edge, width } = STAGE_CARDS_POS[stage.side];
                  const left = stage.side === 'left' ? edge : 100 - edge - width;
                  const dir = stage.side === 'left' ? -1 : 1;
                  const cardOpacity = clamp01((progress - 0.35) / 0.5);
                  const shiftX = (1 - progress) * -dir * 12;
                  const isLit = hoveredStage === i;

                  return (
                    <li
                      key={stage.id}
                      style={{
                        top: `${(cornerY(i) / ARTBOARD) * 100}%`,
                        left: `${left}%`,
                        width: `${width}%`,
                      }}
                      className="absolute -translate-y-1/2"
                    >
                      <button
                        type="button"
                        onPointerEnter={() => {
                          setHoveredStage(i);
                          setHoverOpen(true);
                        }}
                        onPointerLeave={() => setHoveredStage(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectLayer(stage);
                        }}
                        style={{
                          opacity: cardOpacity,
                          transform: `translate3d(${shiftX.toFixed(1)}px, 0, 0)`,
                        }}
                        className={`v3-stage-card w-full px-3 py-2.5 text-left ${
                          open ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
                        } ${isLit ? 'v3-stage-card-lit' : ''}`}
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 text-[10px] font-bold tracking-wider text-slate-400 tabular-nums">
                            {stage.num}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[11.5px] font-bold text-[#0F243E]">
                                {stage.title}
                              </span>
                              {stage.main && (
                                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#B45309] uppercase">
                                  Core
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                              <Icon className="h-3 w-3 shrink-0 text-[#0D9488]" />
                              <span className="truncate">{stage.items.join(' · ')}</span>
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* Interactive Core Hitbox */}
          <button
            type="button"
            aria-expanded={open}
            aria-label="Inspect the 5 Virtus HR consulting layers"
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') setHoverOpen(true);
            }}
            onClick={() => setLockedOpen((v) => !v)}
            className="absolute top-[28%] left-[28%] z-10 h-[46%] w-[44%] cursor-pointer rounded-[3rem] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0D9488]"
          />

          {/* Quiet Hover / Tap Hint under the Core */}
          <p
            aria-hidden="true"
            style={{ opacity: hintOpacity }}
            className="pointer-events-none absolute top-[84%] left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-xs font-medium whitespace-nowrap text-slate-500"
          >
            <MousePointer2 className="h-3.5 w-3.5 text-[#0D9488]" />
            <span>Hover or click core to reveal 5 HR layers</span>
          </p>
        </div>
      </div>

      {/* Mobile Grid Fallback for the 5 Service Layers */}
      <ul
        aria-label="Virtus HR Solutions portal layers"
        className="mt-4 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-2 md:hidden"
      >
        {[...VIRTUS_3D_STAGES].reverse().map((stage) => {
          const Icon = stage.icon;
          return (
            <li key={stage.id}>
              <button
                type="button"
                onClick={() => onSelectLayer(stage)}
                className="v3-stage-card flex w-full items-start gap-2.5 px-3.5 py-3 text-left"
              >
                <span className="mt-0.5 text-xs font-bold text-slate-400 tabular-nums">
                  {stage.num}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#0F243E]">{stage.title}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                    <span className="truncate">{stage.items.join(' · ')}</span>
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ============================================================================
// MAIN MULTI-PAGE APPLICATION
// ============================================================================
function readHashPage() {
  try {
    const raw = window.location.hash.replace(/^#\/?/, '').trim();
    if (VALID_PAGES.has(raw)) return raw;
  } catch {
    // ignore hash access issues
  }
  return ROUTES.home;
}

export default function App() {
  const [activePage, setActivePage] = useState(readHashPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Capabilities Filter & Active Detail Selection
  const [capabilityFilter, setCapabilityFilter] = useState('All');
  const [selectedConsultingId, setSelectedConsultingId] = useState('hr-strategy');
  const [selectedServiceId, setSelectedServiceId] = useState('recruitment-staffing');

  // Consulting Enquiry Form State
  const [enquiry, setEnquiry] = useState(INITIAL_ENQUIRY);
  const [enquiryErrors, setEnquiryErrors] = useState({});
  const [submittedEnquiry, setSubmittedEnquiry] = useState(null);

  // Candidate Modal & Page Form State
  const [candidateModalOpen, setCandidateModalOpen] = useState(false);
  const [candidateForm, setCandidateForm] = useState(INITIAL_CANDIDATE);
  const [candidateErrors, setCandidateErrors] = useState({});
  const [candidateSubmitted, setCandidateSubmitted] = useState(null);

  // Contact Page Form State
  const [contactForm, setContactForm] = useState(INITIAL_CONTACT);
  const [contactErrors, setContactErrors] = useState({});
  const [contactSubmitted, setContactSubmitted] = useState(null);

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const companyInputRef = useRef(null);
  const heroSectionRef = useRef(null);

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(readHashPage());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (message) => {
    setToast(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const navigateTo = (pageId) => {
    const target = VALID_PAGES.has(pageId) ? pageId : ROUTES.home;
    setActivePage(target);
    setMobileMenuOpen(false);
    try {
      window.location.hash = `#/${target}`;
    } catch {
      // ignore if restricted
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLayerPage = (stage) => {
    navigateTo(stage.targetPage);
    showToast(`Opened ${stage.title}.`);
  };

  const selectServiceForEnquiry = (areaName) => {
    setSubmittedEnquiry(null);
    setEnquiry((prev) => ({ ...prev, areaOfInterest: areaName }));
    setEnquiryErrors((prev) => ({ ...prev, areaOfInterest: undefined }));
    navigateTo(ROUTES.enquiry);
    showToast(`Selected "${areaName}" in the consulting enquiry form.`);
    setTimeout(() => {
      if (companyInputRef.current) {
        companyInputRef.current.focus({ preventScroll: true });
      }
    }, 350);
  };

  const openCandidateModal = (pathway = 'Candidate Registration') => {
    setMobileMenuOpen(false);
    setCandidateSubmitted(null);
    setCandidateErrors({});
    setCandidateForm((prev) => ({ ...prev, pathway }));
    setCandidateModalOpen(true);
  };

  const copyContact = (value, label) => {
    const finish = () => showToast(`${label} copied: ${value}`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(value)
        .then(finish)
        .catch(() => fallbackCopy(value, finish));
    } else {
      fallbackCopy(value, finish);
    }
  };

  const fallbackCopy = (text, onDone) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onDone();
    } catch {
      showToast(`Contact: ${text}`);
    }
  };

  const handleEnquiryChange = (field, value) => {
    setEnquiry((prev) => ({ ...prev, [field]: value }));
    if (enquiryErrors[field]) {
      setEnquiryErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const validateEnquiry = () => {
    const errors = {};
    if (!enquiry.companyName.trim()) errors.companyName = 'Company name is required.';
    if (!enquiry.industry.trim()) errors.industry = 'Industry is required.';
    if (!enquiry.organizationSize) errors.organizationSize = 'Select an organization size.';
    if (!enquiry.location.trim()) errors.location = 'Location (City, State) is required.';
    if (!enquiry.fullName.trim()) errors.fullName = 'Full name is required.';
    if (!enquiry.designation.trim()) errors.designation = 'Designation is required.';
    if (
      !enquiry.workEmail.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.workEmail.trim())
    ) {
      errors.workEmail = 'Enter a valid work email address.';
    }
    if (!enquiry.phoneNumber.trim() || enquiry.phoneNumber.trim().length < 7) {
      errors.phoneNumber = 'Enter a valid phone number.';
    }
    if (!enquiry.areaOfInterest) errors.areaOfInterest = 'Select an area of interest.';
    if (!enquiry.description.trim() || enquiry.description.trim().length < 15) {
      errors.description =
        'Please provide a brief requirement description (at least 15 characters).';
    }
    if (!enquiry.engagementType) errors.engagementType = 'Choose a preferred engagement type.';
    if (!enquiry.consent) errors.consent = 'Please confirm confidentiality and contact consent.';
    return errors;
  };

  const handleEnquirySubmit = (e) => {
    e.preventDefault();
    const errors = validateEnquiry();
    if (Object.keys(errors).length > 0) {
      setEnquiryErrors(errors);
      showToast('Please complete all required fields highlighted in the form.');
      return;
    }
    const refCode = `VHS-${Math.floor(100000 + Math.random() * 900000)}`;
    setSubmittedEnquiry({
      ...enquiry,
      refCode,
      submittedAt: new Date().toLocaleString(),
    });
    showToast(`Enquiry ${refCode} recorded. Our team responds within 1-2 business days.`);
  };

  const handleCandidateSubmit = (e) => {
    e.preventDefault();
    const errors = {};
    if (!candidateForm.fullName.trim()) errors.fullName = 'Full name is required.';
    if (
      !candidateForm.email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateForm.email.trim())
    ) {
      errors.email = 'Enter a valid email address.';
    }
    if (!candidateForm.phone.trim() || candidateForm.phone.trim().length < 7) {
      errors.phone = 'Enter a valid phone number.';
    }
    if (!candidateForm.role.trim()) errors.role = 'Target role or function is required.';
    if (Object.keys(errors).length > 0) {
      setCandidateErrors(errors);
      return;
    }
    const regId = `CAND-${Math.floor(10000 + Math.random() * 90000)}`;
    setCandidateSubmitted({ ...candidateForm, regId });
    showToast(`Candidate profile ${regId} registered.`);
  };

  const handleContactSubmit = (e) => {
    e.preventDefault();
    const errors = {};
    if (!contactForm.name.trim()) errors.name = 'Name is required.';
    if (
      !contactForm.email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactForm.email.trim())
    ) {
      errors.email = 'Enter a valid email address.';
    }
    if (!contactForm.message.trim() || contactForm.message.trim().length < 10) {
      errors.message = 'Please enter a message (at least 10 characters).';
    }
    if (Object.keys(errors).length > 0) {
      setContactErrors(errors);
      return;
    }
    setContactSubmitted({
      ...contactForm,
      ticketId: `MSG-${Math.floor(10000 + Math.random() * 90000)}`,
    });
    showToast('Your message has been received by the Virtus HR Solutions desk.');
  };

  const completedRequiredCount = [
    enquiry.companyName.trim(),
    enquiry.industry.trim(),
    enquiry.organizationSize,
    enquiry.location.trim(),
    enquiry.fullName.trim(),
    enquiry.designation.trim(),
    enquiry.workEmail.trim(),
    enquiry.phoneNumber.trim(),
    enquiry.areaOfInterest,
    enquiry.description.trim(),
    enquiry.engagementType,
    enquiry.consent,
  ].filter(Boolean).length;

  const progressPct = Math.round((completedRequiredCount / 12) * 100);
  const consultingCapabilities = CAPABILITIES.filter((c) => c.category === 'HR Consulting');
  const serviceCapabilities = CAPABILITIES.filter((c) => c.category === 'HR Services');
  const filteredCapabilities =
    capabilityFilter === 'All'
      ? CAPABILITIES
      : CAPABILITIES.filter((c) => c.category === capabilityFilter);

  const activeConsultingItem =
    consultingCapabilities.find((c) => c.id === selectedConsultingId) ||
    consultingCapabilities[0];
  const activeServiceItem =
    serviceCapabilities.find((c) => c.id === selectedServiceId) || serviceCapabilities[0];

  return (
    <div
      className="flex min-h-screen flex-col bg-[#F6F9FA] text-slate-800 antialiased"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
    >
      <style>{VIRTUS_3D_CSS}</style>
      <CanvasCursor />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl bg-[#0F243E] px-4 py-3 text-sm font-medium text-white shadow-xl ring-1 ring-teal-400/30"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Sticky Header with Multi-Page Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigateTo(ROUTES.home)}
            className="text-left focus:outline-none"
          >
            <VirtusLogo />
          </button>

          {/* Desktop Navigation */}
          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-teal-50 font-semibold text-[#0F766E]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F243E]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Dual Audience CTAs */}
          <div className="hidden items-center gap-2.5 sm:flex">
            <GlowButton
              variant="outline"
              trigger="hover"
              duration={4.8}
              onClick={() => openCandidateModal('All Opportunities')}
              className="px-4 py-2 text-sm"
            >
              Apply for Jobs
            </GlowButton>
            <GlowButton
              variant={activePage === ROUTES.enquiry ? 'teal' : 'navy'}
              trigger="hover"
              duration={4.8}
              onClick={() => navigateTo(ROUTES.enquiry)}
              className="px-4 py-2 text-sm"
            >
              HR Consultant
            </GlowButton>
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 shadow-lg lg:hidden">
            <div className="flex flex-col gap-1 text-sm font-medium text-slate-700">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`rounded-lg px-3 py-2 text-left ${
                    activePage === item.id
                      ? 'bg-teal-50 font-semibold text-[#0F766E]'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigateTo(ROUTES.enquiry)}
                className={`rounded-lg px-3 py-2 text-left ${
                  activePage === ROUTES.enquiry
                    ? 'bg-teal-50 font-semibold text-[#0F766E]'
                    : 'hover:bg-slate-100'
                }`}
              >
                HR Consulting Enquiry
              </button>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => openCandidateModal('All Opportunities')}
                  className="rounded-lg border border-[#0F243E] px-3 py-2 text-center font-semibold text-[#0F243E]"
                >
                  Apply for Jobs
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo(ROUTES.enquiry)}
                  className="rounded-lg bg-[#0F243E] px-3 py-2 text-center font-semibold text-white"
                >
                  HR Consultant
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Page Router Outlet */}
      <main className="flex-1">
        {/* ==================== PAGE 1: HOME ==================== */}
        {activePage === ROUTES.home && (
          <>
            <section
              id="home"
              ref={heroSectionRef}
              className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-br from-[#EAF5F3] via-[#F6F9FA] to-[#FFFFFF]"
            >
              <HeroFloorGrid sectionRef={heroSectionRef} />

              <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16 lg:px-8">
                {/* Left Copy */}
                <div className="lg:col-span-5">
                  <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white/85 px-3.5 py-1.5 text-xs font-semibold tracking-[0.16em] text-[#0F766E] uppercase shadow-xs">
                    <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
                    Strategic HR Consulting Portal
                  </div>

                  <h1 className="mt-5 text-3xl font-bold tracking-tight text-[#0F243E] sm:text-4xl lg:text-5xl lg:leading-[1.1]">
                    Strategic HR Consulting for{' '}
                    <span className="text-[#0F766E]">Sustainable Growth</span>
                  </h1>

                  <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                    We partner with organizations to create efficient HR systems, evolve
                    people practices, and grow talent across India.
                  </p>

                  <div className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-4 py-2.5 text-sm text-slate-700 shadow-xs">
                    <Lock className="h-4 w-4 shrink-0 text-[#0F766E]" />
                    <span>All enquiries are treated with strict confidentiality</span>
                  </div>

                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <GlowButton
                      variant="teal"
                      trigger="always"
                      duration={5.2}
                      onClick={() => navigateTo(ROUTES.enquiry)}
                      className="px-6 py-3.5 text-sm"
                    >
                      Start HR Consulting Enquiry
                      <ArrowRight className="h-4 w-4" />
                    </GlowButton>
                    <GlowButton
                      variant="outline"
                      trigger="hover"
                      duration={4.6}
                      onClick={() => navigateTo(ROUTES.consulting)}
                      className="px-5 py-3.5 text-sm"
                    >
                      Explore HR Consulting
                    </GlowButton>
                  </div>

                  <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#0F766E]" />
                      Kolkata, West Bengal
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#0F766E]" />
                      Siliguri, West Bengal
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#D97706]" />
                      1-2 business day response
                    </span>
                  </div>
                </div>

                {/* Right 5-Layer Isometric 3D Exploded Stack */}
                <div className="lg:col-span-7">
                  <Virtus3DCoreVisual onSelectLayer={openLayerPage} />
                </div>
              </div>
            </section>

            {/* Home Capabilities Overview Bento */}
            <section id="services" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                    CAPABILITIES
                  </div>
                  <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0F243E] sm:text-3xl">
                    HR Consulting &amp; Talent Services
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
                    Filter our capabilities or click any card to jump directly into the HR Consulting Enquiry page.
                  </p>
                </div>

                <div className="inline-flex self-start rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
                  {['All', 'HR Consulting', 'HR Services'].map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCapabilityFilter(tab)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                        capabilityFilter === tab
                          ? 'bg-[#0F766E] text-white'
                          : 'text-slate-600 hover:text-[#0F243E]'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {filteredCapabilities.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition duration-200 hover:-translate-y-1 hover:border-teal-300 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${item.accent} text-[#0F766E] ring-1 ring-teal-600/15`}
                          >
                            <Icon className="h-5 w-5" />
                          </div>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            {item.category}
                          </span>
                        </div>
                        <h3 className="mt-4 text-base font-bold text-[#0F243E]">
                          {item.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                          {item.summary}
                        </p>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => selectServiceForEnquiry(item.enquiryArea)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] transition group-hover:gap-2"
                        >
                          Enquire
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.category === 'HR Consulting') {
                              setSelectedConsultingId(item.id);
                              navigateTo(ROUTES.consulting);
                            } else {
                              setSelectedServiceId(item.id);
                              navigateTo(ROUTES.services);
                            }
                          }}
                          className="text-xs font-medium text-slate-500 transition hover:text-[#0F243E]"
                        >
                          View page &rarr;
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Home About Section */}
            <section id="about-section" className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
              <div className="grid items-center gap-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 lg:grid-cols-12 lg:p-10">
                <div className="lg:col-span-7">
                  <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                    ABOUT VIRTUS HR SOLUTIONS
                  </div>
                  <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0F243E] sm:text-3xl">
                    Strength in People, Backed by Senior HR Advisors
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                    Strategic HR Consulting for Sustainable Growth. We partner with organizations
                    to create efficient HR systems, evolve people practices, and grow talent
                    across India.
                  </p>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    {PROCESS_BENEFITS.map((item) => (
                      <div
                        key={item}
                        className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <GlowButton
                      variant="navy"
                      trigger="hover"
                      duration={4.8}
                      onClick={() => navigateTo(ROUTES.about)}
                      className="px-5 py-2.5 text-sm"
                    >
                      Read Full About Page
                      <ArrowRight className="h-4 w-4" />
                    </GlowButton>
                    <button
                      type="button"
                      onClick={() => navigateTo(ROUTES.contact)}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#0F243E] transition hover:bg-slate-50"
                    >
                      Meet Our Offices
                    </button>
                  </div>
                </div>

                <div className="space-y-3 lg:col-span-5">
                  {OFFICES.map((office) => (
                    <div
                      key={office.city}
                      className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#F4FAF9] to-white p-5"
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-[#0F243E]">
                        <MapPin className="h-4 w-4 text-[#0F766E]" />
                        {office.city}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {office.focus}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Home Careers Preview Band */}
            <section id="careers" className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
              <div className="rounded-3xl bg-[#0F243E] p-6 text-white shadow-lg sm:p-8 lg:p-10">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                  <div>
                    <div className="text-xs font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
                      JOBS &amp; CAREERS
                    </div>
                    <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                      Looking for Your Next Role in India?
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-slate-300 sm:text-base">
                      Explore opportunities or register your profile directly with Virtus HR Solutions.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigateTo(ROUTES.careers)}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                    >
                      Visit Careers Page
                    </button>
                    <GlowButton
                      variant="teal"
                      trigger="always"
                      duration={5.4}
                      onClick={() => openCandidateModal('Candidate Registration')}
                      className="px-5 py-3 text-sm"
                    >
                      <Briefcase className="h-4 w-4" />
                      Quick Register
                    </GlowButton>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ==================== PAGE 2: HR CONSULTING ==================== */}
        {activePage === ROUTES.consulting && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-[#EAF5F3] via-white to-white p-6 sm:p-10">
              <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                HR CONSULTING
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0F243E] sm:text-4xl">
                Strategic HR Consulting Practices
              </h1>
              <p className="mt-3 max-w-2xl text-base text-slate-600">
                We partner with organizations to create efficient HR systems, evolve people
                practices, and build sustainable governance across India.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <GlowButton
                  variant="teal"
                  trigger="always"
                  duration={5.2}
                  onClick={() => navigateTo(ROUTES.enquiry)}
                  className="px-6 py-3 text-sm"
                >
                  Request Consulting Proposal
                  <ArrowRight className="h-4 w-4" />
                </GlowButton>
                <button
                  type="button"
                  onClick={() => navigateTo(ROUTES.services)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-[#0F243E] transition hover:bg-slate-50"
                >
                  View HR Services &amp; RPO
                </button>
              </div>
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-5">
                {consultingCapabilities.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeConsultingItem.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedConsultingId(item.id)}
                      className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-[#0F766E] bg-white shadow-md ring-1 ring-teal-500/20'
                          : 'border-slate-200 bg-white/70 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            active
                              ? 'bg-[#0F766E] text-white'
                              : 'bg-teal-50 text-[#0F766E]'
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#0F243E]">{item.title}</div>
                          <div className="text-xs text-slate-500">Click to inspect practice</div>
                        </div>
                      </div>
                      <ChevronRight
                        className={`h-4 w-4 ${active ? 'text-[#0F766E]' : 'text-slate-400'}`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-[#0F766E]">
                    Consulting Practice Detail
                  </div>
                  <h2 className="mt-3 text-2xl font-bold text-[#0F243E]">
                    {activeConsultingItem.title}
                  </h2>
                  <p className="mt-3 text-base leading-relaxed text-slate-600">
                    {activeConsultingItem.summary}
                  </p>

                  <h3 className="mt-6 text-xs font-bold tracking-[0.16em] text-slate-500 uppercase">
                    Key Focus Areas
                  </h3>
                  <ul className="mt-3 space-y-2.5">
                    {activeConsultingItem.deliverables.map((d) => (
                      <li key={d} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6">
                    <div className="text-xs text-slate-500">
                      Available as <span className="font-semibold text-slate-700">One-time consulting</span> or{' '}
                      <span className="font-semibold text-slate-700">Ongoing advisory</span>
                    </div>
                    <GlowButton
                      variant="navy"
                      trigger="hover"
                      duration={4.8}
                      onClick={() => selectServiceForEnquiry(activeConsultingItem.enquiryArea)}
                      className="px-5 py-2.5 text-sm"
                    >
                      Enquire for {activeConsultingItem.title}
                      <ArrowRight className="h-4 w-4" />
                    </GlowButton>
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="text-sm font-bold text-[#0F243E]">
                    How Virtus HR Solutions Works
                  </h3>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {PROCESS_BENEFITS.map((benefit) => (
                      <div
                        key={benefit}
                        className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700"
                      >
                        <Check className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span>{benefit}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 3: HR SERVICES ==================== */}
        {activePage === ROUTES.services && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="rounded-3xl bg-[#0F243E] p-6 text-white sm:p-10">
              <div className="text-xs font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
                HR SERVICES
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                Recruitment, India Hiring &amp; RPO Services
              </h1>
              <p className="mt-3 max-w-2xl text-base text-slate-300">
                Scalable talent acquisition and recruitment process outsourcing designed to
                help organizations hire and grow teams across India.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <GlowButton
                  variant="teal"
                  trigger="always"
                  duration={5.2}
                  onClick={() => selectServiceForEnquiry('Multiple Areas')}
                  className="px-6 py-3 text-sm"
                >
                  Discuss Hiring Requirements
                  <ArrowRight className="h-4 w-4" />
                </GlowButton>
                <button
                  type="button"
                  onClick={() => navigateTo(ROUTES.consulting)}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  Explore HR Consulting
                </button>
              </div>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {serviceCapabilities.map((svc) => {
                const Icon = svc.icon;
                const active = svc.id === activeServiceItem.id;
                return (
                  <div
                    key={svc.id}
                    onClick={() => setSelectedServiceId(svc.id)}
                    className={`cursor-pointer rounded-2xl border p-6 transition ${
                      active
                        ? 'border-[#0F766E] bg-white shadow-md ring-1 ring-teal-500/20'
                        : 'border-slate-200 bg-white hover:border-teal-300'
                    }`}
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E]">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-lg font-bold text-[#0F243E]">{svc.title}</h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{svc.summary}</p>
                    <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                      {svc.deliverables.map((d) => (
                        <li key={d} className="flex items-start gap-2 text-xs text-slate-700">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectServiceForEnquiry(svc.enquiryArea);
                      }}
                      className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#0C615A]"
                    >
                      Request this service
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
              <h2 className="text-xl font-bold text-[#0F243E]">Flexible Engagement Options</h2>
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                {ENGAGEMENT_TYPES.map((type) => (
                  <div key={type} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                    <div className="text-sm font-bold text-[#0F243E]">{type}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {type === 'One-time consulting'
                        ? 'Targeted mandates for specific hiring drives, org restructuring, or policy rollouts.'
                        : type === 'Ongoing advisory'
                        ? 'Continuous HR partnership and embedded RPO support as your organization scales.'
                        : 'Unsure which model fits best? Our senior HR advisors help scope the right engagement.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEnquiry((prev) => ({ ...prev, engagementType: type }));
                        navigateTo(ROUTES.enquiry);
                        showToast(`Selected "${type}" in the enquiry form.`);
                      }}
                      className="mt-4 text-xs font-semibold text-[#0F766E] hover:underline"
                    >
                      Choose this option &rarr;
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 4: JOBS & CAREERS ==================== */}
        {activePage === ROUTES.careers && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="rounded-3xl bg-[#0F243E] p-6 text-white sm:p-10">
              <div className="text-xs font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
                JOBS &amp; CAREERS
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                Build Your Career with Virtus HR Solutions
              </h1>
              <p className="mt-3 max-w-2xl text-base text-slate-300">
                Explore opportunities across India or register your candidate profile for
                confidential role matching with our client organizations.
              </p>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {CAREER_PATHWAYS.map((path) => (
                <div
                  key={path.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div>
                    <h2 className="text-lg font-bold text-[#0F243E]">{path.title}</h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {path.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCandidateModal(path.id)}
                    className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F766E] hover:text-[#0C615A]"
                  >
                    {path.cta}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-10 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs font-bold tracking-[0.16em] text-[#0F766E] uppercase">
                    DIRECT REGISTRATION
                  </div>
                  <h2 className="mt-1 text-2xl font-bold text-[#0F243E]">
                    Candidate Registration Form
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-[#0F766E]">
                  <Lock className="h-3.5 w-3.5" />
                  Confidential Profile Review
                </span>
              </div>

              {candidateSubmitted ? (
                <div className="py-8 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <h3 className="mt-4 text-xl font-bold text-[#0F243E]">
                    Candidate Profile Registered
                  </h3>
                  <p className="mt-2 text-sm text-slate-600">
                    Thank you, <span className="font-semibold">{candidateSubmitted.fullName}</span>.
                    Reference <span className="font-mono text-[#0F766E]">{candidateSubmitted.regId}</span> has
                    been logged for <span className="font-semibold">{candidateSubmitted.role}</span>.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCandidateSubmitted(null);
                      setCandidateForm(INITIAL_CANDIDATE);
                    }}
                    className="mt-5 rounded-xl bg-[#0F243E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17355A]"
                  >
                    Register Another Profile
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCandidateSubmit} noValidate className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Full Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={candidateForm.fullName}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, fullName: e.target.value }))
                      }
                      placeholder="Your full name"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.fullName && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.fullName}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Email <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="email"
                      value={candidateForm.email}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, email: e.target.value }))
                      }
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.email && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.email}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Phone <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      value={candidateForm.phone}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, phone: e.target.value }))
                      }
                      placeholder="+91 98XXX XXXXX"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.phone && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.phone}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Target Role / Function <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={candidateForm.role}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, role: e.target.value }))
                      }
                      placeholder="e.g., HRBP, Talent Acquisition"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.role && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.role}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Preferred Location
                    </label>
                    <input
                      type="text"
                      value={candidateForm.preferredLocation}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, preferredLocation: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Experience Level
                    </label>
                    <select
                      value={candidateForm.experience}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, experience: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    >
                      <option>Entry Level (0-2 years)</option>
                      <option>Mid-Level (3-7 years)</option>
                      <option>Senior (8-12 years)</option>
                      <option>Leadership (12+ years)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Brief Profile Summary
                    </label>
                    <textarea
                      rows={3}
                      value={candidateForm.summary}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, summary: e.target.value }))
                      }
                      placeholder="Key skills, notice period, or preferred industries..."
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <div className="flex justify-end pt-2 sm:col-span-2">
                    <GlowButton
                      type="submit"
                      variant="teal"
                      trigger="hover"
                      duration={4.6}
                      className="px-6 py-3 text-sm"
                    >
                      Submit Candidate Profile
                      <ArrowRight className="h-4 w-4" />
                    </GlowButton>
                  </div>
                </form>
              )}
            </div>
          </section>
        )}

        {/* ==================== PAGE 5: ABOUT ==================== */}
        {activePage === ROUTES.about && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-[#EAF5F3] via-white to-white p-6 sm:p-10">
              <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                ABOUT VIRTUS HR SOLUTIONS
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0F243E] sm:text-4xl">
                Strength in People. Built for Sustainable Growth.
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-600">
                Strategic HR Consulting for Sustainable Growth. We partner with organizations
                to create efficient HR systems, evolve people practices, and grow talent
                across India.
              </p>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <h2 className="text-xl font-bold text-[#0F243E]">Our Advisory Principles</h2>
                <ul className="mt-5 space-y-4">
                  {PROCESS_BENEFITS.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[#0F766E]">
                        <Check className="h-4 w-4" />
                      </span>
                      <div className="font-semibold text-[#0F243E]">{item}</div>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
                <h2 className="text-xl font-bold text-[#0F243E]">Our Presence in West Bengal</h2>
                <p className="mt-2 text-sm text-slate-600">
                  Serving organizations across India from our regional offices in West Bengal.
                </p>
                <div className="mt-5 space-y-4">
                  {OFFICES.map((office) => (
                    <div
                      key={office.city}
                      className="rounded-xl border border-slate-200 bg-slate-50/80 p-4"
                    >
                      <div className="flex items-center gap-2 font-bold text-[#0F243E]">
                        <MapPin className="h-4 w-4 text-[#0F766E]" />
                        {office.city}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{office.focus}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <GlowButton
                    variant="teal"
                    trigger="hover"
                    duration={4.8}
                    onClick={() => navigateTo(ROUTES.enquiry)}
                    className="px-5 py-2.5 text-sm"
                  >
                    Start Consulting Enquiry
                  </GlowButton>
                  <button
                    type="button"
                    onClick={() => navigateTo(ROUTES.contact)}
                    className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-[#0F243E] hover:bg-slate-50"
                  >
                    Contact Our Team
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== PAGE 6: HR CONSULTING ENQUIRY ==================== */}
        {activePage === ROUTES.enquiry && (
          <section id="enquiry" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => navigateTo(ROUTES.consulting)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F766E] transition hover:text-[#0C615A]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to HR Consulting
            </button>

            <div className="mt-5 max-w-3xl">
              <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                GET STARTED
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0F243E] sm:text-4xl">
                HR Consulting Enquiry
              </h1>
              <p className="mt-3 text-base text-slate-600">
                Share your requirements with Virtus HR Solutions and our consulting team will
                connect with you to understand your business needs.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50/70 px-3.5 py-1.5 text-xs font-medium text-[#0F766E]">
                <Lock className="h-3.5 w-3.5" />
                All enquiries are treated with strict confidentiality
              </div>
            </div>

            <div className="mt-8 grid items-start gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  {submittedEnquiry ? (
                    <div className="py-6 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                        <CheckCircle2 className="h-8 w-8" />
                      </div>
                      <h2 className="mt-4 text-2xl font-bold text-[#0F243E]">
                        Enquiry Received
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                        Thank you,{' '}
                        <span className="font-semibold text-[#0F243E]">
                          {submittedEnquiry.fullName}
                        </span>
                        . Your HR consulting enquiry for{' '}
                        <span className="font-semibold text-[#0F243E]">
                          {submittedEnquiry.companyName}
                        </span>{' '}
                        has been recorded under reference{' '}
                        <span className="font-mono font-semibold text-[#0F766E]">
                          {submittedEnquiry.refCode}
                        </span>
                        .
                      </p>
                      <div className="mx-auto mt-6 max-w-lg rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-sm">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <span className="text-xs text-slate-500">Area of Interest</span>
                            <div className="font-semibold text-[#0F243E]">
                              {submittedEnquiry.areaOfInterest}
                            </div>
                          </div>
                          <div>
                            <span className="text-xs text-slate-500">Engagement Type</span>
                            <div className="font-semibold text-[#0F243E]">
                              {submittedEnquiry.engagementType}
                            </div>
                          </div>
                          <div>
                            <span className="text-xs text-slate-500">Organization Size</span>
                            <div className="font-semibold text-[#0F243E]">
                              {submittedEnquiry.organizationSize}
                            </div>
                          </div>
                          <div>
                            <span className="text-xs text-slate-500">Location</span>
                            <div className="font-semibold text-[#0F243E]">
                              {submittedEnquiry.location}
                            </div>
                          </div>
                        </div>
                      </div>
                      <p className="mt-4 text-xs font-medium text-slate-500">
                        Our consulting team will respond within 1-2 business days.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedEnquiry(null);
                          setEnquiry(INITIAL_ENQUIRY);
                          setEnquiryErrors({});
                        }}
                        className="mt-6 rounded-xl bg-[#0F243E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#17355A]"
                      >
                        Submit Another Enquiry
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleEnquirySubmit} noValidate className="space-y-8">
                      <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                          <span>Enquiry Completion</span>
                          <span className="text-[#0F766E]">{progressPct}%</span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Section 1: Organization Details */}
                      <div>
                        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                          <Building2 className="h-5 w-5 text-[#0F766E]" />
                          <h2 className="text-base font-bold text-[#0F243E]">
                            1. Organization Details
                          </h2>
                        </div>

                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="companyName"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Company Name <span className="text-rose-600">*</span>
                            </label>
                            <input
                              ref={companyInputRef}
                              id="companyName"
                              type="text"
                              value={enquiry.companyName}
                              onChange={(e) => handleEnquiryChange('companyName', e.target.value)}
                              placeholder="e.g., Acme Manufacturing Pvt. Ltd."
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.companyName
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.companyName && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.companyName}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="industry"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Industry <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="industry"
                              type="text"
                              value={enquiry.industry}
                              onChange={(e) => handleEnquiryChange('industry', e.target.value)}
                              placeholder="e.g., IT Services, Healthcare, Retail"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.industry
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.industry && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.industry}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="organizationSize"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Organization Size <span className="text-rose-600">*</span>
                            </label>
                            <select
                              id="organizationSize"
                              value={enquiry.organizationSize}
                              onChange={(e) =>
                                handleEnquiryChange('organizationSize', e.target.value)
                              }
                              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.organizationSize
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            >
                              <option value="">Select organization size</option>
                              {ORGANIZATION_SIZES.map((size) => (
                                <option key={size} value={size}>
                                  {size}
                                </option>
                              ))}
                            </select>
                            {enquiryErrors.organizationSize && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.organizationSize}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="location"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Location (City, State) <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="location"
                              type="text"
                              value={enquiry.location}
                              onChange={(e) => handleEnquiryChange('location', e.target.value)}
                              placeholder="e.g., Kolkata, West Bengal"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.location
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.location && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.location}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Contact Person Details */}
                      <div>
                        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                          <UserCheck className="h-5 w-5 text-[#0F766E]" />
                          <h2 className="text-base font-bold text-[#0F243E]">
                            2. Contact Person Details
                          </h2>
                        </div>

                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="fullName"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Full Name <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="fullName"
                              type="text"
                              value={enquiry.fullName}
                              onChange={(e) => handleEnquiryChange('fullName', e.target.value)}
                              placeholder="Your full name"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.fullName
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.fullName && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.fullName}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="designation"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Designation <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="designation"
                              type="text"
                              value={enquiry.designation}
                              onChange={(e) => handleEnquiryChange('designation', e.target.value)}
                              placeholder="e.g., Founder, CHRO, HR Manager"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.designation
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.designation && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.designation}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="workEmail"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Work Email <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="workEmail"
                              type="email"
                              value={enquiry.workEmail}
                              onChange={(e) => handleEnquiryChange('workEmail', e.target.value)}
                              placeholder="name@company.com"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.workEmail
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.workEmail && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.workEmail}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="phoneNumber"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Phone Number <span className="text-rose-600">*</span>
                            </label>
                            <input
                              id="phoneNumber"
                              type="tel"
                              value={enquiry.phoneNumber}
                              onChange={(e) => handleEnquiryChange('phoneNumber', e.target.value)}
                              placeholder="+91 98XXX XXXXX"
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.phoneNumber
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.phoneNumber && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.phoneNumber}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Section 3: Consulting Requirement */}
                      <div>
                        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                          <Compass className="h-5 w-5 text-[#0F766E]" />
                          <h2 className="text-base font-bold text-[#0F243E]">
                            3. Consulting Requirement
                          </h2>
                        </div>

                        <div className="mt-5 space-y-4">
                          <div>
                            <label
                              htmlFor="areaOfInterest"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Area of Interest <span className="text-rose-600">*</span>
                            </label>
                            <select
                              id="areaOfInterest"
                              value={enquiry.areaOfInterest}
                              onChange={(e) =>
                                handleEnquiryChange('areaOfInterest', e.target.value)
                              }
                              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.areaOfInterest
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            >
                              <option value="">Select area of interest</option>
                              {CONSULTING_AREAS.map((area) => (
                                <option key={area} value={area}>
                                  {area}
                                </option>
                              ))}
                            </select>
                            {enquiryErrors.areaOfInterest && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.areaOfInterest}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="description"
                              className="block text-sm font-medium text-slate-700"
                            >
                              Brief Requirement Description <span className="text-rose-600">*</span>
                            </label>
                            <textarea
                              id="description"
                              rows={4}
                              value={enquiry.description}
                              onChange={(e) => handleEnquiryChange('description', e.target.value)}
                              placeholder="Please describe your HR consulting needs, current challenges, or objectives..."
                              className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-teal-500/30 ${
                                enquiryErrors.description
                                  ? 'border-rose-400 bg-rose-50/30'
                                  : 'border-slate-300 focus:border-[#0F766E]'
                              }`}
                            />
                            {enquiryErrors.description && (
                              <p className="mt-1 text-xs text-rose-600">
                                {enquiryErrors.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Section 4: Engagement Preference & Submission */}
                      <div>
                        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                          <ShieldCheck className="h-5 w-5 text-[#0F766E]" />
                          <h2 className="text-base font-bold text-[#0F243E]">
                            4. Engagement Preference &amp; Submission
                          </h2>
                        </div>

                        <div className="mt-5">
                          <span className="block text-sm font-medium text-slate-700">
                            Preferred Engagement Type <span className="text-rose-600">*</span>
                          </span>
                          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                            {ENGAGEMENT_TYPES.map((type) => {
                              const selected = enquiry.engagementType === type;
                              return (
                                <label
                                  key={type}
                                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium transition ${
                                    selected
                                      ? 'border-[#0F766E] bg-teal-50/60 text-[#0F243E]'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name="engagementType"
                                    value={type}
                                    checked={selected}
                                    onChange={(e) =>
                                      handleEnquiryChange('engagementType', e.target.value)
                                    }
                                    className="h-4 w-4 accent-[#0F766E]"
                                  />
                                  <span>{type}</span>
                                </label>
                              );
                            })}
                          </div>
                          {enquiryErrors.engagementType && (
                            <p className="mt-1.5 text-xs text-rose-600">
                              {enquiryErrors.engagementType}
                            </p>
                          )}
                        </div>

                        <div
                          className={`mt-5 rounded-xl border p-4 ${
                            enquiryErrors.consent
                              ? 'border-rose-300 bg-rose-50/40'
                              : 'border-slate-200 bg-slate-50/80'
                          }`}
                        >
                          <label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-slate-600 sm:text-sm">
                            <input
                              type="checkbox"
                              checked={enquiry.consent}
                              onChange={(e) => handleEnquiryChange('consent', e.target.checked)}
                              className="mt-1 h-4 w-4 shrink-0 rounded accent-[#0F766E]"
                            />
                            <span>
                              I agree to be contacted by Virtus HR Solutions regarding this
                              enquiry. I understand that my information will be used only for
                              consulting purposes and will be kept confidential.
                            </span>
                          </label>
                          {enquiryErrors.consent && (
                            <p className="mt-1.5 text-xs text-rose-600">{enquiryErrors.consent}</p>
                          )}
                        </div>

                        <div className="mt-6 flex flex-col items-center">
                          <GlowButton
                            type="submit"
                            variant="teal"
                            trigger="always"
                            duration={5.2}
                            className="w-full px-8 py-3.5 text-sm sm:w-auto"
                          >
                            Submit Enquiry
                            <ArrowRight className="h-4 w-4" />
                          </GlowButton>
                          <p className="mt-3 text-xs text-slate-500">
                            Our consulting team will respond within 1-2 business days
                          </p>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              </div>

              <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="text-xs font-bold tracking-[0.16em] text-[#0F766E] uppercase">
                    ADVISORY STANDARD
                  </div>
                  <h2 className="mt-1.5 text-lg font-bold text-[#0F243E]">
                    Why This Process
                  </h2>
                  <ul className="mt-4 space-y-3.5">
                    {PROCESS_BENEFITS.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-3 text-sm text-slate-700">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[#0F766E]">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-[#0F243E]">Prefer to Talk?</h2>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Reach our consulting desk directly by email or phone.
                  </p>

                  <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Mail className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <a
                          href="mailto:hello@virtushrsolutions.com"
                          className="truncate text-sm font-medium text-[#0F243E] hover:text-[#0F766E]"
                        >
                          hello@virtushrsolutions.com
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyContact('hello@virtushrsolutions.com', 'Email')}
                        aria-label="Copy consulting email"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-[#0F766E]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Phone className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <a
                          href="tel:+919903986126"
                          className="truncate text-sm font-medium text-[#0F243E] hover:text-[#0F766E]"
                        >
                          +91 99039 86126
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyContact('+91 99039 86126', 'Phone number')}
                        aria-label="Copy phone number"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-[#0F766E]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </section>
        )}

        {/* ==================== PAGE 7: CONTACT US ==================== */}
        {activePage === ROUTES.contact && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <div className="text-xs font-bold tracking-[0.18em] text-[#0F766E] uppercase">
                CONTACT US
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#0F243E] sm:text-4xl">
                Connect with Virtus HR Solutions
              </h1>
              <p className="mt-3 text-base text-slate-600">
                Reach our offices in West Bengal, send a quick message, or head to the dedicated
                HR Consulting Enquiry page for detailed consulting briefs.
              </p>
            </div>

            <div className="mt-8 grid gap-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                {OFFICES.map((office) => (
                  <div
                    key={office.city}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 text-base font-bold text-[#0F243E]">
                      <MapPin className="h-5 w-5 text-[#0F766E]" />
                      {office.city}
                    </div>
                    <p className="mt-2 text-sm text-slate-600">{office.focus}</p>
                  </div>
                ))}

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-bold text-[#0F243E]">Direct Channels</h2>
                  <div className="mt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Mail className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span className="truncate font-medium text-[#0F243E]">
                          info@virtushrsolutions.com
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyContact('info@virtushrsolutions.com', 'General email')}
                        aria-label="Copy general email"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-[#0F766E]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Mail className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span className="truncate font-medium text-[#0F243E]">
                          hello@virtushrsolutions.com
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyContact('hello@virtushrsolutions.com', 'Advisory email')}
                        aria-label="Copy advisory email"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-[#0F766E]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Phone className="h-4 w-4 shrink-0 text-[#0F766E]" />
                        <span className="truncate font-medium text-[#0F243E]">+91 99039 86126</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyContact('+91 99039 86126', 'Phone number')}
                        aria-label="Copy phone number"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-[#0F766E]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                    <MessageSquare className="h-5 w-5 text-[#0F766E]" />
                    <h2 className="text-lg font-bold text-[#0F243E]">Send a Message</h2>
                  </div>

                  {contactSubmitted ? (
                    <div className="py-8 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                        <CheckCircle2 className="h-7 w-7" />
                      </div>
                      <h3 className="mt-4 text-xl font-bold text-[#0F243E]">Message Sent</h3>
                      <p className="mt-2 text-sm text-slate-600">
                        Thank you, <span className="font-semibold">{contactSubmitted.name}</span>.
                        Reference <span className="font-mono text-[#0F766E]">{contactSubmitted.ticketId}</span> has
                        been recorded.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setContactSubmitted(null);
                          setContactForm(INITIAL_CONTACT);
                        }}
                        className="mt-5 rounded-xl bg-[#0F243E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17355A]"
                      >
                        Send Another Message
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} noValidate className="mt-5 space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-sm font-medium text-slate-700">
                            Name <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={contactForm.name}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, name: e.target.value }))
                            }
                            placeholder="Your name"
                            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                          />
                          {contactErrors.name && (
                            <p className="mt-1 text-xs text-rose-600">{contactErrors.name}</p>
                          )}
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700">
                            Email <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="email"
                            value={contactForm.email}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, email: e.target.value }))
                            }
                            placeholder="you@company.com"
                            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                          />
                          {contactErrors.email && (
                            <p className="mt-1 text-xs text-rose-600">{contactErrors.email}</p>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-sm font-medium text-slate-700">
                            Phone Number
                          </label>
                          <input
                            type="tel"
                            value={contactForm.phone}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, phone: e.target.value }))
                            }
                            placeholder="+91 98XXX XXXXX"
                            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700">Topic</label>
                          <select
                            value={contactForm.topic}
                            onChange={(e) =>
                              setContactForm((p) => ({ ...p, topic: e.target.value }))
                            }
                            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                          >
                            <option>General Inquiry</option>
                            <option>HR Consulting</option>
                            <option>Recruitment &amp; Staffing</option>
                            <option>Careers &amp; Candidates</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700">
                          Message <span className="text-rose-600">*</span>
                        </label>
                        <textarea
                          rows={4}
                          value={contactForm.message}
                          onChange={(e) =>
                            setContactForm((p) => ({ ...p, message: e.target.value }))
                          }
                          placeholder="How can our team assist you?"
                          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                        />
                        {contactErrors.message && (
                          <p className="mt-1 text-xs text-rose-600">{contactErrors.message}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => navigateTo(ROUTES.enquiry)}
                          className="text-xs font-semibold text-[#0F766E] hover:underline"
                        >
                          Need a structured HR consulting brief instead? &rarr;
                        </button>
                        <GlowButton
                          type="submit"
                          variant="teal"
                          trigger="hover"
                          duration={4.6}
                          className="px-6 py-3 text-sm"
                        >
                          Send Message
                          <ArrowRight className="h-4 w-4" />
                        </GlowButton>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Dark Multi-Column Footer */}
      <footer id="contact" className="bg-[#0F243E] text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-8 md:flex-row md:items-center">
            <VirtusLogo dark />
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className="transition hover:text-teal-300"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigateTo(ROUTES.enquiry)}
                className="transition hover:text-teal-300"
              >
                Enquiry
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <h4 className="text-sm font-bold tracking-wider text-white uppercase">
                About Virtus HR Solutions
              </h4>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
                Strategic HR Consulting for Sustainable Growth. We partner with
                organizations to create efficient HR systems, evolve people practices,
                and grow talent across India.
              </p>
            </div>

            <div>
              <h4 className="text-sm font-bold tracking-wider text-white uppercase">
                HR Consulting
              </h4>
              <ul className="mt-3 space-y-2 text-sm">
                {CONSULTING_AREAS.slice(0, 5).map((area) => (
                  <li key={area}>
                    <button
                      type="button"
                      onClick={() => selectServiceForEnquiry(area)}
                      className="text-left text-slate-400 transition hover:text-teal-300"
                    >
                      {area}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-bold tracking-wider text-white uppercase">
                HR Services
              </h4>
              <ul className="mt-3 space-y-2 text-sm">
                {['Recruitment & Staffing', 'Hire from India', 'RPO Services'].map((svc) => (
                  <li key={svc}>
                    <button
                      type="button"
                      onClick={() => navigateTo(ROUTES.services)}
                      className="text-left text-slate-400 transition hover:text-teal-300"
                    >
                      {svc}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-bold tracking-wider text-white uppercase">
                Contact Us
              </h4>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                  <span>Siliguri, West Bengal</span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                  <span>Kolkata, West Bengal</span>
                </li>
                <li className="flex items-center gap-2">
                  <Mail className="h-4 w-4 shrink-0 text-teal-400" />
                  <a
                    href="mailto:info@virtushrsolutions.com"
                    className="transition hover:text-teal-300"
                  >
                    info@virtushrsolutions.com
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <Phone className="h-4 w-4 shrink-0 text-teal-400" />
                  <a href="tel:+919903986126" className="transition hover:text-teal-300">
                    +91 99039 86126
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>&copy; {new Date().getFullYear()} Virtus HR Solutions. All rights reserved.</span>
            <span>Strength in People &middot; West Bengal, India</span>
          </div>
        </div>
      </footer>

      {/* Candidate Registration Modal */}
      {candidateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="candidate-modal-title"
        >
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-bold tracking-[0.16em] text-[#0F766E] uppercase">
                  JOBS &amp; CAREERS
                </div>
                <h3
                  id="candidate-modal-title"
                  className="mt-1 text-xl font-bold text-[#0F243E]"
                >
                  {candidateForm.pathway}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCandidateModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {candidateSubmitted ? (
              <div className="py-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h4 className="mt-4 text-lg font-bold text-[#0F243E]">
                  Profile Submitted
                </h4>
                <p className="mt-2 text-sm text-slate-600">
                  Thank you, <span className="font-semibold">{candidateSubmitted.fullName}</span>.
                  Your registration (
                  <span className="font-mono text-[#0F766E]">{candidateSubmitted.regId}</span>)
                  for <span className="font-semibold">{candidateSubmitted.role}</span> has been
                  recorded.
                </p>
                <button
                  type="button"
                  onClick={() => setCandidateModalOpen(false)}
                  className="mt-5 rounded-xl bg-[#0F243E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#17355A]"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleCandidateSubmit} noValidate className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={candidateForm.fullName}
                    onChange={(e) =>
                      setCandidateForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                    placeholder="Your full name"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                  />
                  {candidateErrors.fullName && (
                    <p className="mt-1 text-xs text-rose-600">{candidateErrors.fullName}</p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Email <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="email"
                      value={candidateForm.email}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, email: e.target.value }))
                      }
                      placeholder="you@example.com"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.email && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.email}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Phone <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      value={candidateForm.phone}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, phone: e.target.value }))
                      }
                      placeholder="+91 98XXX XXXXX"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.phone && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.phone}</p>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Target Role / Function <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={candidateForm.role}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, role: e.target.value }))
                      }
                      placeholder="e.g., HRBP, Talent Acquisition"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    />
                    {candidateErrors.role && (
                      <p className="mt-1 text-xs text-rose-600">{candidateErrors.role}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Experience Level
                    </label>
                    <select
                      value={candidateForm.experience}
                      onChange={(e) =>
                        setCandidateForm((p) => ({ ...p, experience: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                    >
                      <option>Entry Level (0-2 years)</option>
                      <option>Mid-Level (3-7 years)</option>
                      <option>Senior (8-12 years)</option>
                      <option>Leadership (12+ years)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Preferred Location
                  </label>
                  <input
                    type="text"
                    value={candidateForm.preferredLocation}
                    onChange={(e) =>
                      setCandidateForm((p) => ({ ...p, preferredLocation: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Brief Profile Summary
                  </label>
                  <textarea
                    rows={3}
                    value={candidateForm.summary}
                    onChange={(e) =>
                      setCandidateForm((p) => ({ ...p, summary: e.target.value }))
                    }
                    placeholder="Key skills, notice period, or preferred industries..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setCandidateModalOpen(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <GlowButton
                    type="submit"
                    variant="teal"
                    trigger="hover"
                    duration={4.6}
                    className="px-5 py-2.5 text-sm"
                  >
                    Submit Profile
                  </GlowButton>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
