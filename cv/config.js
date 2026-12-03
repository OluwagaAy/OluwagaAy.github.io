// CV Tailor settings.
// The project URL and the publishable ("anon") key are public by design: they only
// let the browser talk to Supabase, and the database's security rules decide what
// each signed-in student may read or change.
window.CVT_CONFIG = {
  supabaseUrl: "https://fxxnqdrmankpogtuiuqe.supabase.co",
  supabaseKey: "sb_publishable_gQV1yRqkXvhnqIzQOS8srQ_vHF7bGYS",
  googleSignIn: true    // Google sign-in is switched on in Supabase (Dec 2026)
};

// Prices and the current offer. Change the numbers here and every page updates.
window.CVT_PRICING = {
  offerName: "DECEMBER LAUNCH OFFER",
  offerPct: 50,                                  // % off while the offer runs
  offerUntil: "2026-12-31T23:59:00+01:00",       // end of the offer (Lagos time)
  pro:    { name: "CV Tailor Pro",            full: 3000,  per: "month" },
  review: { name: "CV review by Coach AY",    full: 12000, per: "" },
  // Paystack payment pages (live). Empty a link to fall back to an email to Coach AY.
  // NOTE: the Paystack Pro plan is fixed at ₦1,500/month. When the offer ends, update the plan price in Paystack too.
  bundle: { name: "Get Hired bundle", full: 25000, offer: 20000 },   // CV review + LinkedIn review + 30-min mock interview
  reviewSlots: 10,                               // CV reviews Coach AY takes per week
  payBundle: "",                                 // Paystack link for the bundle (empty = WhatsApp Coach AY)
  payPro: "https://paystack.shop/pay/coachay-cv-pro",
  payReview: "https://paystack.shop/pay/coachay-cv-review",
  contactEmail: "hello@coachay.ng"
};

// Partner communities: members who arrive with ?partner=<slug> get a free month of CV Tailor Pro.
window.CVT_PARTNERS = {
  shecodeafrica: "She Code Africa",
  cybersafe: "CyberSafe Foundation",
  dsn: "Data Science Nigeria",
  wicysng: "WiCyS Nigeria",
  nacos: "NACOS",
  devcareer: "DevCareer",
  awsug: "AWS Cloud Security User Group West Africa",
  isacalagos: "ISACA Lagos",
  tech4dev: "Tech4Dev",
  i4g: "Ingressive for Good",
  csean: "CSEAN",
  isc2ng: "(ISC)2 Nigeria Chapter"
};
