import type { QuestionDimension, QuizSlot, VocabKind } from "./types";

export interface SeedVocabEntry {
  term: string;
  kind: VocabKind;
}

export interface SeedMasteryRecord {
  term: string;
  attempts: number;
  correct: number;
  incorrect: number;
  lastTestedAt: string;
  lastResult: "Correct" | "Incorrect";
  lastDistractor: string | null;
  questionTypes: QuestionDimension[];
}

export interface SeedSessionRecord {
  sessionDate: string;
  slot: QuizSlot;
  label: string;
  totalQuestions: number;
  correctCount: number;
  summaryNotes: string;
}

// Seeded from Google Drive "Vocabulary List" (1XLNEHhM9QTHmrbbsDj8nK2KcUX3yVMhElb39FHzKZKM)
export const SEED_VOCAB_ENTRIES: SeedVocabEntry[] = [
  {
    "term": "husbandry",
    "kind": "word"
  },
  {
    "term": "internecine",
    "kind": "word"
  },
  {
    "term": "prophylactic",
    "kind": "word"
  },
  {
    "term": "dudgeon",
    "kind": "word"
  },
  {
    "term": "perfidious",
    "kind": "word"
  },
  {
    "term": "quondam",
    "kind": "word"
  },
  {
    "term": "interminable",
    "kind": "word"
  },
  {
    "term": "bridled",
    "kind": "word"
  },
  {
    "term": "filibuster",
    "kind": "word"
  },
  {
    "term": "“transports of desire”",
    "kind": "idiom"
  },
  {
    "term": "deportment",
    "kind": "word"
  },
  {
    "term": "doughty",
    "kind": "word"
  },
  {
    "term": "taciturn",
    "kind": "word"
  },
  {
    "term": "mouldering",
    "kind": "word"
  },
  {
    "term": "raffish",
    "kind": "word"
  },
  {
    "term": "baleful",
    "kind": "word"
  },
  {
    "term": "rubicund",
    "kind": "word"
  },
  {
    "term": "vim",
    "kind": "word"
  },
  {
    "term": "inveigh",
    "kind": "word"
  },
  {
    "term": "sublimate",
    "kind": "word"
  },
  {
    "term": "rapacious",
    "kind": "word"
  },
  {
    "term": "rend",
    "kind": "word"
  },
  {
    "term": "unctuous",
    "kind": "word"
  },
  {
    "term": "indignant",
    "kind": "word"
  },
  {
    "term": "lurid",
    "kind": "word"
  },
  {
    "term": "sordid",
    "kind": "word"
  },
  {
    "term": "precipitate",
    "kind": "word"
  },
  {
    "term": "priapism",
    "kind": "word"
  },
  {
    "term": "compunction",
    "kind": "word"
  },
  {
    "term": "indigent",
    "kind": "word"
  },
  {
    "term": "teleological",
    "kind": "word"
  },
  {
    "term": "“rogue's gallery”",
    "kind": "idiom"
  },
  {
    "term": "“bethlehem steel”",
    "kind": "idiom"
  },
  {
    "term": "lachrymose",
    "kind": "word"
  },
  {
    "term": "accrete",
    "kind": "word"
  },
  {
    "term": "protean",
    "kind": "word"
  },
  {
    "term": "motate",
    "kind": "word"
  },
  {
    "term": "malignant",
    "kind": "word"
  },
  {
    "term": "retinue",
    "kind": "word"
  },
  {
    "term": "cavalier",
    "kind": "word"
  },
  {
    "term": "frenetic",
    "kind": "word"
  },
  {
    "term": "cajole",
    "kind": "word"
  },
  {
    "term": "inured",
    "kind": "word"
  },
  {
    "term": "morose",
    "kind": "word"
  },
  {
    "term": "moribund",
    "kind": "word"
  },
  {
    "term": "iconoclast",
    "kind": "word"
  },
  {
    "term": "“limbic friction”",
    "kind": "idiom"
  },
  {
    "term": "eschew",
    "kind": "word"
  },
  {
    "term": "picayune",
    "kind": "word"
  },
  {
    "term": "beleaguered",
    "kind": "word"
  },
  {
    "term": "fleshpot",
    "kind": "word"
  },
  {
    "term": "derogation",
    "kind": "word"
  },
  {
    "term": "reify",
    "kind": "word"
  },
  {
    "term": "“10000 watts”",
    "kind": "idiom"
  },
  {
    "term": "“10000 amps”",
    "kind": "idiom"
  },
  {
    "term": "dissolution",
    "kind": "word"
  },
  {
    "term": "unencumbered",
    "kind": "word"
  },
  {
    "term": "diaphanous",
    "kind": "word"
  },
  {
    "term": "redound",
    "kind": "word"
  },
  {
    "term": "begrimed",
    "kind": "word"
  },
  {
    "term": "simony",
    "kind": "word"
  },
  {
    "term": "grievous",
    "kind": "word"
  },
  {
    "term": "avarice",
    "kind": "word"
  },
  {
    "term": "“element of irreducible rascality”",
    "kind": "idiom"
  },
  {
    "term": "extirpate",
    "kind": "word"
  },
  {
    "term": "“good judgment comes from experience, but experience comes from bad judgment.”",
    "kind": "idiom"
  },
  {
    "term": "“caveat emptor”",
    "kind": "idiom"
  },
  {
    "term": "gumption",
    "kind": "word"
  },
  {
    "term": "demurely",
    "kind": "word"
  },
  {
    "term": "slovenly",
    "kind": "word"
  },
  {
    "term": "licentious",
    "kind": "word"
  },
  {
    "term": "risque",
    "kind": "word"
  },
  {
    "term": "crux",
    "kind": "word"
  },
  {
    "term": "“loosen the bolts”",
    "kind": "idiom"
  },
  {
    "term": "“the worm that rots every core”",
    "kind": "idiom"
  },
  {
    "term": "“saber rattling”",
    "kind": "idiom"
  },
  {
    "term": "“everything to the left of this moment… and everything to the right of this moment”",
    "kind": "idiom"
  },
  {
    "term": "“the world is shaking with excitement”",
    "kind": "idiom"
  },
  {
    "term": "“x is a dinosaur model”",
    "kind": "idiom"
  },
  {
    "term": "“exchange dollars for hardware”",
    "kind": "idiom"
  },
  {
    "term": "bromide",
    "kind": "word"
  },
  {
    "term": "dereliction",
    "kind": "word"
  },
  {
    "term": "“pyrrhic victory”",
    "kind": "idiom"
  },
  {
    "term": "eclipsed",
    "kind": "word"
  },
  {
    "term": "“be a man who plants trees that other men will sit under.”",
    "kind": "idiom"
  },
  {
    "term": "molecular detail",
    "kind": "word"
  },
  {
    "term": "emoluments",
    "kind": "word"
  },
  {
    "term": "cantankerous",
    "kind": "word"
  },
  {
    "term": "\"i can calculate the movements of heavenly bodies but not the madness of people\"",
    "kind": "idiom"
  },
  {
    "term": "\"the buyer forgot to ask how much\"",
    "kind": "idiom"
  },
  {
    "term": "\"the pendulum swings between irrational exuberance to unjustifiable pessimism.\"",
    "kind": "idiom"
  },
  {
    "term": "“you can’t compete against someone who’s having fun.”",
    "kind": "idiom"
  },
  {
    "term": "spurious",
    "kind": "word"
  },
  {
    "term": "“it’s very hard to argue with running code”",
    "kind": "idiom"
  },
  {
    "term": "“anyone can tell the truth when the truth is easy. the test is do you tell the truth when the truth is hard?” — john hennesy",
    "kind": "idiom"
  },
  {
    "term": "“the chains of habit are too light to be felt until they are too heavy to be broken” — warren buffet",
    "kind": "idiom"
  },
  {
    "term": "albatross",
    "kind": "word"
  },
  {
    "term": "“it feels like i’m pulling 6gs”",
    "kind": "idiom"
  },
  {
    "term": "“he doesn’t know – in polite terms – one part of his anatomy from the other”",
    "kind": "idiom"
  },
  {
    "term": "“three things in life are certain: death, taxes, and <insert something corny>”",
    "kind": "idiom"
  },
  {
    "term": "harangue",
    "kind": "word"
  },
  {
    "term": "accede",
    "kind": "word"
  },
  {
    "term": "chicanery",
    "kind": "word"
  },
  {
    "term": "obsequious",
    "kind": "word"
  },
  {
    "term": "sycophant",
    "kind": "word"
  },
  {
    "term": "tractor beam",
    "kind": "word"
  },
  {
    "term": "dry powder",
    "kind": "word"
  },
  {
    "term": "“give it more mass”",
    "kind": "idiom"
  },
  {
    "term": "“the problem we all have is we can’t smell our own breath. who around you will offer you a mint?”",
    "kind": "idiom"
  },
  {
    "term": "“suffering only happens when you argue with reality”",
    "kind": "idiom"
  },
  {
    "term": "“if i don’t have a strategy for the problem that is, i will build a machine for the problem that isn’t.”",
    "kind": "idiom"
  },
  {
    "term": "“you’re describing oz. give me the yellow brick road.”",
    "kind": "idiom"
  },
  {
    "term": "“nothing can change until the unspoken is said.”",
    "kind": "idiom"
  },
  {
    "term": "“the greatest failure of leadership is a lack of courage.”",
    "kind": "idiom"
  },
  {
    "term": "“how you approach the small is how you approach the big.”",
    "kind": "idiom"
  },
  {
    "term": "miasma",
    "kind": "word"
  },
  {
    "term": "anodyne",
    "kind": "word"
  },
  {
    "term": "“carry water for x”",
    "kind": "idiom"
  },
  {
    "term": "kerfuffle",
    "kind": "word"
  },
  {
    "term": "“naval gazing”",
    "kind": "idiom"
  },
  {
    "term": "raiment",
    "kind": "word"
  },
  {
    "term": "remuneration",
    "kind": "word"
  },
  {
    "term": "recompense",
    "kind": "word"
  },
  {
    "term": "reverie",
    "kind": "word"
  },
  {
    "term": "niggardly",
    "kind": "word"
  },
  {
    "term": "effusive",
    "kind": "word"
  },
  {
    "term": "usury",
    "kind": "word"
  },
  {
    "term": "ejecta",
    "kind": "word"
  },
  {
    "term": "rarify",
    "kind": "word"
  },
  {
    "term": "adumbrate",
    "kind": "word"
  },
  {
    "term": "freegan",
    "kind": "word"
  },
  {
    "term": "incisive",
    "kind": "word"
  },
  {
    "term": "sagacious",
    "kind": "word"
  },
  {
    "term": "bivouac",
    "kind": "word"
  },
  {
    "term": "demagoguery",
    "kind": "word"
  },
  {
    "term": "inscrutable",
    "kind": "word"
  },
  {
    "term": "insouciant",
    "kind": "word"
  },
  {
    "term": "surfeit",
    "kind": "word"
  },
  {
    "term": "stichomythia",
    "kind": "word"
  },
  {
    "term": "consternation",
    "kind": "word"
  },
  {
    "term": "perseverate",
    "kind": "word"
  },
  {
    "term": "cannery",
    "kind": "word"
  },
  {
    "term": "crockery",
    "kind": "word"
  },
  {
    "term": "charger (plate)",
    "kind": "word"
  },
  {
    "term": "fumarole",
    "kind": "word"
  },
  {
    "term": "caldera",
    "kind": "word"
  },
  {
    "term": "accouterments",
    "kind": "word"
  },
  {
    "term": "discursive",
    "kind": "word"
  },
  {
    "term": "autoclave",
    "kind": "word"
  },
  {
    "term": "pansophia",
    "kind": "word"
  },
  {
    "term": "organon",
    "kind": "word"
  },
  {
    "term": "oblique",
    "kind": "word"
  },
  {
    "term": "apogee",
    "kind": "word"
  },
  {
    "term": "importune",
    "kind": "word"
  },
  {
    "term": "impetuous",
    "kind": "word"
  },
  {
    "term": "plenary",
    "kind": "word"
  },
  {
    "term": "brusque",
    "kind": "word"
  },
  {
    "term": "praxis",
    "kind": "word"
  },
  {
    "term": "recrudescence",
    "kind": "word"
  },
  {
    "term": "mnemosyne",
    "kind": "word"
  },
  {
    "term": "superfecundization",
    "kind": "word"
  },
  {
    "term": "impluvium",
    "kind": "word"
  },
  {
    "term": "aperture",
    "kind": "word"
  },
  {
    "term": "au fait",
    "kind": "word"
  },
  {
    "term": "panegyric",
    "kind": "word"
  },
  {
    "term": "parsimonious",
    "kind": "word"
  },
  {
    "term": "tranche",
    "kind": "word"
  },
  {
    "term": "miserly",
    "kind": "word"
  },
  {
    "term": "razor",
    "kind": "word"
  },
  {
    "term": "ignoble",
    "kind": "word"
  },
  {
    "term": "oily (unctuous)",
    "kind": "word"
  },
  {
    "term": "adjudicate",
    "kind": "word"
  },
  {
    "term": "warchest",
    "kind": "word"
  },
  {
    "term": "vin mariani",
    "kind": "word"
  },
  {
    "term": "florid",
    "kind": "word"
  },
  {
    "term": "mullion",
    "kind": "word"
  },
  {
    "term": "frieze rail",
    "kind": "word"
  },
  {
    "term": "apocryphal",
    "kind": "word"
  },
  {
    "term": "anachronistic",
    "kind": "word"
  },
  {
    "term": "genuflect",
    "kind": "word"
  },
  {
    "term": "gerrymander",
    "kind": "word"
  },
  {
    "term": "scurrilous",
    "kind": "word"
  },
  {
    "term": "paroxysm",
    "kind": "word"
  },
  {
    "term": "precipitous",
    "kind": "word"
  },
  {
    "term": "lewd",
    "kind": "word"
  },
  {
    "term": "pallid",
    "kind": "word"
  },
  {
    "term": "paladin",
    "kind": "word"
  },
  {
    "term": "squalor",
    "kind": "word"
  },
  {
    "term": "squalid",
    "kind": "word"
  },
  {
    "term": "mercenary",
    "kind": "word"
  },
  {
    "term": "detente",
    "kind": "word"
  },
  {
    "term": "rapprochement",
    "kind": "word"
  },
  {
    "term": "abrogation",
    "kind": "word"
  },
  {
    "term": "itinerant",
    "kind": "word"
  },
  {
    "term": "peripatetic",
    "kind": "word"
  },
  {
    "term": "“why eat hamburger out when you can have steak at home?”",
    "kind": "idiom"
  },
  {
    "term": "perishable skill",
    "kind": "word"
  },
  {
    "term": "normal marital sadism",
    "kind": "idiom"
  },
  {
    "term": "localize the affect",
    "kind": "idiom"
  },
  {
    "term": "“well-turned ankle”",
    "kind": "idiom"
  },
  {
    "term": "synecdoche",
    "kind": "word"
  },
  {
    "term": "allegory",
    "kind": "word"
  },
  {
    "term": "contrition",
    "kind": "word"
  },
  {
    "term": "penitent",
    "kind": "word"
  },
  {
    "term": "lugubrious",
    "kind": "word"
  },
  {
    "term": "flippant",
    "kind": "word"
  },
  {
    "term": "“meg ryan orgasim” → fake orgasim",
    "kind": "idiom"
  },
  {
    "term": "exsanguinate",
    "kind": "word"
  },
  {
    "term": "“you’re an incarnadine crayon”",
    "kind": "idiom"
  },
  {
    "term": "lionize",
    "kind": "word"
  },
  {
    "term": "idolatry",
    "kind": "word"
  },
  {
    "term": "abject",
    "kind": "word"
  },
  {
    "term": "transference",
    "kind": "word"
  },
  {
    "term": "countertransference",
    "kind": "word"
  },
  {
    "term": "streisand effect",
    "kind": "word"
  },
  {
    "term": "exigencies",
    "kind": "word"
  },
  {
    "term": "interloper",
    "kind": "word"
  },
  {
    "term": "gainsay",
    "kind": "word"
  },
  {
    "term": "blandishments",
    "kind": "word"
  },
  {
    "term": "functionary",
    "kind": "word"
  },
  {
    "term": "remittance",
    "kind": "word"
  },
  {
    "term": "remit",
    "kind": "word"
  },
  {
    "term": "full court press",
    "kind": "idiom"
  },
  {
    "term": "invective",
    "kind": "word"
  },
  {
    "term": "prevaricate",
    "kind": "word"
  },
  {
    "term": "equivocate",
    "kind": "word"
  },
  {
    "term": "dissemble",
    "kind": "word"
  },
  {
    "term": "impugn",
    "kind": "word"
  },
  {
    "term": "expatiate",
    "kind": "word"
  },
  {
    "term": "pusillanimous",
    "kind": "word"
  },
  {
    "term": "venal",
    "kind": "word"
  },
  {
    "term": "venality",
    "kind": "word"
  },
  {
    "term": "mendacious",
    "kind": "word"
  },
  {
    "term": "masticate",
    "kind": "word"
  },
  {
    "term": "catechism",
    "kind": "word"
  },
  {
    "term": "pedantic",
    "kind": "word"
  },
  {
    "term": "circumlocutory",
    "kind": "word"
  },
  {
    "term": "extricate",
    "kind": "word"
  },
  {
    "term": "explicate",
    "kind": "word"
  },
  {
    "term": "expound",
    "kind": "word"
  },
  {
    "term": "penumbra",
    "kind": "word"
  },
  {
    "term": "abrogate",
    "kind": "word"
  },
  {
    "term": "calumny",
    "kind": "word"
  },
  {
    "term": "saturnine",
    "kind": "word"
  },
  {
    "term": "unflagging",
    "kind": "word"
  },
  {
    "term": "stentorian",
    "kind": "word"
  },
  {
    "term": "fetid",
    "kind": "word"
  },
  {
    "term": "guns frowning down",
    "kind": "idiom"
  },
  {
    "term": "aegis",
    "kind": "word"
  },
  {
    "term": "drolly",
    "kind": "word"
  },
  {
    "term": "ramify",
    "kind": "word"
  },
  {
    "term": "implacable",
    "kind": "word"
  },
  {
    "term": "peculation",
    "kind": "word"
  },
  {
    "term": "barratry",
    "kind": "word"
  },
  {
    "term": "vexation",
    "kind": "word"
  },
  {
    "term": "crucible",
    "kind": "word"
  },
  {
    "term": "irascible",
    "kind": "word"
  },
  {
    "term": "prolix",
    "kind": "word"
  },
  {
    "term": "verve",
    "kind": "word"
  },
  {
    "term": "maverick",
    "kind": "word"
  },
  {
    "term": "dynamo",
    "kind": "word"
  },
  {
    "term": "luminary",
    "kind": "word"
  },
  {
    "term": "drivel",
    "kind": "word"
  },
  {
    "term": "punctilious",
    "kind": "word"
  },
  {
    "term": "glower",
    "kind": "word"
  },
  {
    "term": "fecund",
    "kind": "word"
  },
  {
    "term": "bucolic",
    "kind": "word"
  },
  {
    "term": "magnate",
    "kind": "word"
  },
  {
    "term": "munificence",
    "kind": "word"
  },
  {
    "term": "strident",
    "kind": "word"
  },
  {
    "term": "obloquy",
    "kind": "word"
  },
  {
    "term": "ignominy",
    "kind": "word"
  },
  {
    "term": "ignominious",
    "kind": "word"
  },
  {
    "term": "impudent",
    "kind": "word"
  },
  {
    "term": "imprudent",
    "kind": "word"
  },
  {
    "term": "encomium",
    "kind": "word"
  },
  {
    "term": "ensconced",
    "kind": "word"
  },
  {
    "term": "truculent",
    "kind": "word"
  },
  {
    "term": "sententious",
    "kind": "word"
  },
  {
    "term": "philippic",
    "kind": "word"
  },
  {
    "term": "inane",
    "kind": "word"
  },
  {
    "term": "recalcitrant",
    "kind": "word"
  },
  {
    "term": "deontological",
    "kind": "word"
  },
  {
    "term": "etiology",
    "kind": "word"
  },
  {
    "term": "ontology",
    "kind": "word"
  },
  {
    "term": "bellicose",
    "kind": "word"
  },
  {
    "term": "exculpate",
    "kind": "word"
  },
  {
    "term": "salutary",
    "kind": "word"
  },
  {
    "term": "salutary effect",
    "kind": "word"
  },
  {
    "term": "factious",
    "kind": "word"
  },
  {
    "term": "fractious",
    "kind": "word"
  },
  {
    "term": "expurgate",
    "kind": "word"
  },
  {
    "term": "hagiography",
    "kind": "word"
  },
  {
    "term": "bacchanal",
    "kind": "word"
  },
  {
    "term": "skein",
    "kind": "word"
  },
  {
    "term": "dirge",
    "kind": "word"
  },
  {
    "term": "epitome",
    "kind": "word"
  },
  {
    "term": "sclerotic",
    "kind": "word"
  },
  {
    "term": "lumbago",
    "kind": "word"
  },
  {
    "term": "unredoubting",
    "kind": "word"
  },
  {
    "term": "stolid",
    "kind": "word"
  },
  {
    "term": "languid",
    "kind": "word"
  },
  {
    "term": "juggernaut",
    "kind": "word"
  },
  {
    "term": "leviathan",
    "kind": "word"
  }
];

// Seeded from Google Drive "Vocabulary Analytics & Mastery Tracker" (1lckzYNw7-PSwpfhWIse_2HI2WWtFIcU43MvGVCTQBdE)
export const SEED_MASTERY_RECORDS: SeedMasteryRecord[] = [
  {
    "term": "invective",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-11-26",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context"
    ]
  },
  {
    "term": "adumbrate",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-08",
    "lastResult": "Correct",
    "lastDistractor": "reify",
    "questionTypes": [
      "nuanced_context"
    ]
  },
  {
    "term": "gainsay",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-08",
    "lastResult": "Correct",
    "lastDistractor": "impugn",
    "questionTypes": [
      "nuanced_context",
      "subtle_distractors"
    ]
  },
  {
    "term": "perfidious",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-07",
    "lastResult": "Correct",
    "lastDistractor": "mercurial : constancy",
    "questionTypes": [
      "analogies",
      "nuanced_context"
    ]
  },
  {
    "term": "recrudescence",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-11-26",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "analogies"
    ]
  },
  {
    "term": "simony",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-09",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context",
      "analogies"
    ]
  },
  {
    "term": "perseverate",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-09",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context",
      "analogies"
    ]
  },
  {
    "term": "surfeit",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-10",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context",
      "analogies"
    ]
  },
  {
    "term": "teleological",
    "attempts": 2,
    "correct": 1,
    "incorrect": 1,
    "lastTestedAt": "2026-12-07",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context",
      "analogies"
    ]
  },
  {
    "term": "internecine",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-12-07",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "subtle_distractors"
    ]
  },
  {
    "term": "parsimonious",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-12-07",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context"
    ]
  },
  {
    "term": "obloquy",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-12-08",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "analogies"
    ]
  },
  {
    "term": "truculent",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-12-08",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context"
    ]
  },
  {
    "term": "pusillanimous",
    "attempts": 2,
    "correct": 2,
    "incorrect": 0,
    "lastTestedAt": "2026-12-12",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "nuanced_context",
      "analogies"
    ]
  },
  {
    "term": "anodyne",
    "attempts": 3,
    "correct": 1,
    "incorrect": 2,
    "lastTestedAt": "2026-12-12",
    "lastResult": "Correct",
    "lastDistractor": "innocuous",
    "questionTypes": [
      "nuanced_context",
      "subtle_distractors"
    ]
  },
  {
    "term": "recalcitrant",
    "attempts": 1,
    "correct": 1,
    "incorrect": 0,
    "lastTestedAt": "2026-12-10",
    "lastResult": "Correct",
    "lastDistractor": null,
    "questionTypes": [
      "analogies"
    ]
  },
  {
    "term": "panegyric",
    "attempts": 2,
    "correct": 0,
    "incorrect": 2,
    "lastTestedAt": "2026-12-12",
    "lastResult": "Incorrect",
    "lastDistractor": "philippic",
    "questionTypes": [
      "subtle_distractors"
    ]
  },
  {
    "term": "extirpate",
    "attempts": 1,
    "correct": 0,
    "incorrect": 1,
    "lastTestedAt": "2026-12-12",
    "lastResult": "Incorrect",
    "lastDistractor": "extricate",
    "questionTypes": [
      "nuanced_context"
    ]
  }
];

export const SEED_QUIZ_SESSIONS: SeedSessionRecord[] = [
  {
    "sessionDate": "2026-11-25",
    "slot": "morning",
    "label": "Baseline / Quiz #1",
    "totalQuestions": 4,
    "correctCount": 0,
    "summaryNotes": "Missed simony, perseverate, surfeit, teleological (Nuanced Context & Analogies)"
  },
  {
    "sessionDate": "2026-11-26",
    "slot": "morning",
    "label": "Morning Quiz #1",
    "totalQuestions": 5,
    "correctCount": 2,
    "summaryNotes": "Missed adumbrate, gainsay, perfidious; Mastered invective, recrudescence"
  },
  {
    "sessionDate": "2026-12-07",
    "slot": "evening",
    "label": "Evening Quiz",
    "totalQuestions": 4,
    "correctCount": 4,
    "summaryNotes": "Mastered perfidious (recovered), teleological (recovered), internecine (1/1), and parsimonious (1/1); 0 misses."
  },
  {
    "sessionDate": "2026-12-08",
    "slot": "morning",
    "label": "Morning Quiz #2",
    "totalQuestions": 4,
    "correctCount": 4,
    "summaryNotes": "Mastered adumbrate (recovered), gainsay (recovered), obloquy (1/1), and truculent (1/1); 0 misses."
  },
  {
    "sessionDate": "2026-12-09",
    "slot": "morning",
    "label": "Morning Quiz #3",
    "totalQuestions": 4,
    "correctCount": 3,
    "summaryNotes": "Mastered simony (recovered), perseverate (recovered), and pusillanimous (1/1); missed anodyne (chose distractor \"innocuous\" in Nuanced Context)."
  },
  {
    "sessionDate": "2026-12-10",
    "slot": "evening",
    "label": "Evening Quiz #2",
    "totalQuestions": 4,
    "correctCount": 2,
    "summaryNotes": "Mastered surfeit (recovered) and recalcitrant (1/1); missed anodyne (chose \"innocuous\" again) and panegyric (chose \"elegy\")."
  },
  {
    "sessionDate": "2026-12-12",
    "slot": "afternoon",
    "label": "Afternoon Quiz #1",
    "totalQuestions": 4,
    "correctCount": 2,
    "summaryNotes": "Mastered anodyne (recovered - 1/3) and pusillanimous (analogies); missed panegyric (chose \"philippic\") and extirpate (chose \"extricate\")."
  }
];
