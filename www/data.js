// Built-in peptide info. General information only — not medical advice.
// Facts checked December 2026.
window.PEPTIDE_INFO = {
  nad: {
    name: "NAD+",
    fullName: "Nicotinamide adenine dinucleotide",
    whatItIs:
      "A coenzyme found in every cell. It carries electrons in the reactions that turn food into cellular energy, and it is used by enzymes involved in DNA repair (PARPs) and cell regulation (sirtuins). Levels tend to fall with age.",
    benefits: ["Energy and less fatigue", "Recovery", "Mental clarity", "Healthy ageing"],
    evidence:
      "Raising NAD+ levels is well shown with oral precursors (NR, NMN), but whether that gives noticeable benefits in healthy people is still uncertain, and human trials are mixed. Research on injected NAD+ is limited.",
    sideEffects:
      "Flushing, nausea, stomach cramps, chest tightness or pressure, headache, and stinging at the injection site. These are often worse when it goes in quickly.",
    getHelp: "Chest pain that doesn't settle, trouble breathing, or fainting."
  },
  ghk: {
    name: "GHK-Cu",
    fullName: "Copper peptide (glycyl-L-histidyl-L-lysine copper)",
    whatItIs:
      "A small copper-binding peptide that occurs naturally in blood plasma, saliva and urine. Levels drop with age. The solution is blue, which is normal.",
    benefits: ["Skin quality and collagen", "Wound and tissue healing", "Hair", "Recovery"],
    evidence:
      "Best supported for use on the skin: lab studies and small human cosmetic studies show effects on collagen and skin firmness. Human data on injected GHK-Cu is very limited.",
    sideEffects:
      "Stinging or burning at the injection site is common. Redness, bruising or a lump at the site can also happen.",
    getHelp: "Spreading redness, heat or swelling at the site, or fever (possible infection)."
  },
  semax: {
    name: "Semax",
    fullName: "Synthetic ACTH(4–10) analogue",
    whatItIs:
      "A synthetic peptide based on a fragment of the hormone ACTH, with an extra Pro-Gly-Pro tail for stability. It was developed in Russia, where it is registered as a medicine (usually nasal drops) for stroke recovery and some cognitive conditions. It isn't approved in Australia, the US or the EU.",
    benefits: ["Focus", "Memory", "Mental performance", "Neuroprotection"],
    evidence:
      "Mostly Russian clinical studies and animal research (for example, raised BDNF in animals). There are few independent trials outside Russia.",
    sideEffects:
      "Nasal irritation if taken as drops, headache, irritability or restlessness, and trouble sleeping if taken late in the day.",
    getHelp: "Severe headache, chest pain or a racing heart that doesn't settle."
  },
  reta: {
    name: "Retatrutide",
    fullName: "LY3437943 — GIP / GLP-1 / glucagon receptor agonist",
    whatItIs:
      "An investigational once-weekly injection from Eli Lilly that activates three hormone receptors: GIP, GLP-1 and glucagon. It isn't approved anywhere yet. Lilly plans to file with the US FDA in early 2027.",
    benefits: ["Weight loss", "Appetite control", "Blood sugar", "Liver fat and blood pressure"],
    evidence:
      "Strong and growing. Phase 3 trials reported in 2026 (the TRIUMPH program) showed average weight loss of roughly 21–28% over 80 weeks at the higher trial doses, with gradual dose increases under medical supervision.",
    sideEffects:
      "Nausea, diarrhoea, vomiting, constipation, reduced appetite and a raised heart rate. Stomach side effects were the most common in trials.",
    getHelp:
      "Severe stomach pain, especially spreading to the back (possible pancreatitis); pain under the right ribs (gallbladder); vomiting you can't stop or signs of dehydration; a racing or pounding heart."
  }
};

window.DEFAULT_PEPTIDES = [
  { code: "NJ500", name: "NAD+", infoKey: "nad", vialMg: 500, waterMl: 5, color: "#D97706" },
  { code: "CU100", name: "GHK-Cu", infoKey: "ghk", vialMg: 100, waterMl: 5, color: "#2563EB" },
  { code: "SX5", name: "Semax", infoKey: "semax", vialMg: 5, waterMl: 2, color: "#7C3AED" },
  { code: "RT20", name: "Retatrutide", infoKey: "reta", vialMg: 20, waterMl: 2, color: "#0F766E" }
];

window.SIDE_EFFECTS = [
  "Nausea", "Low appetite", "Headache", "Fatigue", "Poor sleep",
  "Injection site reaction", "Flushing", "Constipation", "Diarrhoea", "Racing heart", "Anxious"
];

window.SITES = [
  "Abdomen left", "Abdomen right", "Thigh left", "Thigh right",
  "Arm left", "Arm right", "Glute", "Nasal", "Other"
];

window.COLORS = ["#0F766E", "#2563EB", "#7C3AED", "#D97706", "#DB2777", "#DC2626", "#4D7C0F", "#475569"];
