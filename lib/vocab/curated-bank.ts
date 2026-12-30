import type { OptionKey, QuestionDimension, QuizOption, VocabDefinitionEntry } from "./types";

export interface CuratedQuestionItem {
  term: string;
  dimension: QuestionDimension;
  prompt: string;
  hint: string;
  options: QuizOption[];
  correctKey: OptionKey;
  usageNote: string;
  definitions: VocabDefinitionEntry[];
}

/**
 * Curated starter question bank covering active high-priority misses,
 * medium recovered words, and a broad cross-section of the Vocabulary List
 * (both vocabulary terms and idioms/aphorisms) across all 3 analytical dimensions.
 *
 * Used immediately in Hybrid mode as a zero-latency local cache and fallback
 * when GEMINI_API_KEY is not configured or unavailable.
 */
export const CURATED_QUESTION_BANK: CuratedQuestionItem[] = [
  // --- HIGH PRIORITY: panegyric ---
  {
    term: "panegyric",
    dimension: "nuanced_context",
    prompt:
      "What began as an objective retrospective on the retiring CEO quickly devolved into an uncritical __________, glossing over three failed acquisitions in favor of breathless tribute.",
    hint: "Think of a formal public speech or piece of writing devoted entirely to lavish praise — the polar opposite of a bitter denunciation.",
    correctKey: "C",
    usageNote:
      "Panegyric (Greek panegyrikos, 'for a public festival') denotes elaborate, formal praise — often carrying a faint implication of excess.",
    definitions: [
        {
            "term": "panegyric",
            "partOfSpeech": "noun",
            "definition": "A formal public speech or piece of writing devoted to lavish, elaborate praise."
        },
        {
            "term": "retrospective",
            "partOfSpeech": "noun",
            "definition": "A review or exhibition looking back on past events, work, or a career."
        }
    ],
    options: [
      {
        key: "A",
        text: "philippic",
        isCorrect: false,
        explanation:
          "A philippic is a bitter verbal attack or fierce denunciation — the exact opposite of breathless tribute.",
      },
      {
        key: "B",
        text: "elegy",
        isCorrect: false,
        explanation:
          "An elegy is a mournful poem or lament for the dead; it centers on grief and loss rather than lavish celebratory praise of a retiring executive.",
      },
      {
        key: "C",
        text: "panegyric",
        isCorrect: true,
        explanation:
          "Correct — a panegyric is a formal, elaborate speech or text of high praise, fitting an uncritical tribute that glosses over flaws.",
      },
      {
        key: "D",
        text: "diatribe",
        isCorrect: false,
        explanation:
          "A diatribe is a forceful, bitter harangue attacking someone or something, directly contradicting 'breathless tribute.'",
      },
    ],
  },
  {
    term: "panegyric",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  panegyric : philippic",
    hint: "Both are formal rhetorical genres directed at a subject, sitting at opposite poles of praise versus condemnation.",
    correctKey: "B",
    usageNote:
      "Panegyric (elaborate praise) and philippic (bitter denunciation) are rhetorical antonyms of matched formality.",
    definitions: [
        {
            "term": "panegyric",
            "partOfSpeech": "noun",
            "definition": "A formal speech or piece of writing delivering elaborate praise."
        },
        {
            "term": "philippic",
            "partOfSpeech": "noun",
            "definition": "A bitter, impassioned verbal attack or fierce denunciation."
        }
    ],
    options: [
      {
        key: "A",
        text: "elegy : requiem",
        isCorrect: false,
        explanation:
          "Both elegy and requiem are mournful tributes for the dead (near-synonyms, not opposites).",
      },
      {
        key: "B",
        text: "encomium : invective",
        isCorrect: true,
        explanation:
          "Correct — an encomium is glowing formal praise while invective is harsh abusive attack, mirroring panegyric : philippic exactly.",
      },
      {
        key: "C",
        text: "hagiography : biography",
        isCorrect: false,
        explanation:
          "Hagiography is an idealized subtype of biography rather than its direct opposite.",
      },
      {
        key: "D",
        text: "apologia : confession",
        isCorrect: false,
        explanation:
          "An apologia is a formal defense of one's beliefs/actions, not the antonym of a confession in praise-vs-attack terms.",
      },
    ],
  },
  // --- HIGH PRIORITY: extirpate ---
  {
    term: "extirpate",
    dimension: "subtle_distractors",
    prompt:
      "Which sentence uses the precise verb meaning 'to root out and destroy completely' rather than 'to free from entanglement' or 'to remove offensive passages'?",
    hint: "Latin ex- ('out') + stirps ('stem/root'): think of pulling a weed or systemic rot out by the roots so it cannot regrow.",
    correctKey: "A",
    usageNote:
      "Do not confuse extirpate (eradicate root-and-branch) with extricate (disentangle/free) or expurgate (censor/remove offensive text).",
    definitions: [
        {
            "term": "extirpate",
            "partOfSpeech": "verb",
            "definition": "To root out and destroy completely; eradicate thoroughly."
        },
        {
            "term": "extricate",
            "partOfSpeech": "verb",
            "definition": "To free or disentangle someone or something from a constraint or difficulty."
        },
        {
            "term": "expurgate",
            "partOfSpeech": "verb",
            "definition": "To remove objectionable or offensive passages from a written text."
        },
        {
            "term": "patronage",
            "partOfSpeech": "noun",
            "definition": "The power to control appointments to office or grant privileges in return for political support."
        }
    ],
    options: [
      {
        key: "A",
        text: "The reform commission vowed to extirpate patronage networks from the procurement office.",
        isCorrect: true,
        explanation:
          "Correct — 'extirpate' means to eradicate completely by the roots, matching the total elimination of entrenched patronage networks.",
      },
      {
        key: "B",
        text: "The reform commission vowed to extricate patronage networks from the procurement office.",
        isCorrect: false,
        explanation:
          "'Extricate' means to free someone/something from a tangle or difficulty (e.g., extricate oneself from a bad contract), not destroy it root-and-branch.",
      },
      {
        key: "C",
        text: "The reform commission vowed to expurgate patronage networks from the procurement office.",
        isCorrect: false,
        explanation:
          "'Expurgate' specifically applies to removing objectionable passages from a text or publication, not dismantling institutional corruption.",
      },
      {
        key: "D",
        text: "The reform commission vowed to exculpate patronage networks from the procurement office.",
        isCorrect: false,
        explanation:
          "'Exculpate' means to clear from blame or guilt — the opposite of eradicating corrupt networks.",
      },
    ],
  },
  {
    term: "extirpate",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  extirpate : weed",
    hint: "Think of the intensity and completeness of the removal action applied to an unwanted target.",
    correctKey: "D",
    usageNote:
      "Extirpate implies total, root-level eradication — not partial trimming or temporary suppression.",
    definitions: [
        {
            "term": "extirpate",
            "partOfSpeech": "verb",
            "definition": "To pull up by the roots; eradicate or destroy completely."
        }
    ],
    options: [
      {
        key: "A",
        text: "prune : hedge",
        isCorrect: false,
        explanation:
          "Pruning trims a hedge to maintain and shape it, whereas extirpating destroys a target completely.",
      },
      {
        key: "B",
        text: "extricate : knot",
        isCorrect: false,
        explanation:
          "Extricate means to disentangle or free someone from a knot/predicament, not eradicate it.",
      },
      {
        key: "C",
        text: "abate : storm",
        isCorrect: false,
        explanation:
          "Abate means to lessen in intensity, whereas extirpate is a deliberate act of total elimination.",
      },
      {
        key: "D",
        text: "eradicate : pathogen",
        isCorrect: true,
        explanation:
          "Correct — just as extirpate means to root out a weed completely, eradicate (literally 'pull up by the roots') means to wipe out a pathogen entirely.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: anodyne ---
  {
    term: "anodyne",
    dimension: "subtle_distractors",
    prompt:
      "Critics dismissed the senator's statement as deliberately __________: calculatedly bland, soothing, and engineered to offend no faction while saying nothing of substance.",
    hint: "Distinguish 'merely harmless by accident' from 'deliberately bland/placating to avoid causing distress or controversy.'",
    correctKey: "B",
    usageNote:
      "Unlike 'innocuous' (simply harmless), 'anodyne' carries the nuance of deliberately soothing, dull, or watered-down to avoid provoking offense.",
    definitions: [
        {
            "term": "anodyne",
            "partOfSpeech": "adj.",
            "definition": "Deliberately bland, inoffensive, or soothing so as not to provoke disagreement or distress."
        },
        {
            "term": "innocuous",
            "partOfSpeech": "adj.",
            "definition": "Simply harmless or unlikely to cause injury or offense (without implying calculated blandness)."
        }
    ],
    options: [
      {
        key: "A",
        text: "innocuous",
        isCorrect: false,
        explanation:
          "'Innocuous' simply means harmless or inoffensive; it lacks the specific critical nuance of being deliberately bland and soporific to placate an audience.",
      },
      {
        key: "B",
        text: "anodyne",
        isCorrect: true,
        explanation:
          "Correct — 'anodyne' (originally a pain-relieving drug) describes remarks intentionally stripped of edge so they soothe without provoking anyone.",
      },
      {
        key: "C",
        text: "inane",
        isCorrect: false,
        explanation:
          "'Inane' means silly or stupidly empty, missing the calculated, conflict-avoiding blandness described here.",
      },
      {
        key: "D",
        text: "taciturn",
        isCorrect: false,
        explanation:
          "'Taciturn' describes a person who speaks very little, not a smoothly worded, bland public statement.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: adumbrate ---
  {
    term: "adumbrate",
    dimension: "nuanced_context",
    prompt:
      "In the opening chapter, the architect does not specify every beam load; instead, she __________ the structural philosophy that later chapters will formalize in detail.",
    hint: "Latin ad- + umbra ('shadow'): to give a faint outline, sketch in advance, or foreshadow without full detail.",
    correctKey: "A",
    usageNote:
      "Adumbrate means to sketch faintly in outline or foreshadow — distinct from reify (make concrete) or expound (explain thoroughly).",
    definitions: [
        {
            "term": "adumbrate",
            "partOfSpeech": "verb",
            "definition": "To report or represent in faint outline; to foreshadow or sketch vaguely in advance."
        }
    ],
    options: [
      {
        key: "A",
        text: "adumbrates",
        isCorrect: true,
        explanation:
          "Correct — 'adumbrate' means to outline faintly or foreshadow an idea that will be developed more fully later.",
      },
      {
        key: "B",
        text: "reifies",
        isCorrect: false,
        explanation:
          "'Reify' means to treat an abstract concept as a concrete material thing — the opposite of sketching it only in shadow/outline.",
      },
      {
        key: "C",
        text: "expounds",
        isCorrect: false,
        explanation:
          "'Expound' means to explain systematically and in full detail, contradicting 'does not specify every beam load.'",
      },
      {
        key: "D",
        text: "obfuscates",
        isCorrect: false,
        explanation:
          "'Obfuscate' means to deliberately confuse or muddy, rather than previewing a framework clearly in outline.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: gainsay ---
  {
    term: "gainsay",
    dimension: "subtle_distractors",
    prompt:
      "Even the auditor's sharpest rivals could not __________ the ledger's arithmetic, though they still questioned her policy conclusions.",
    hint: "Pick the formal verb meaning strictly 'to deny or contradict a fact' — not 'to attack someone's integrity or motive.'",
    correctKey: "D",
    usageNote:
      "Gainsay means to deny or contradict (often used in the negative: 'cannot be gainsaid'). Impugn means to cast doubt on honor, integrity, or validity.",
    definitions: [
        {
            "term": "gainsay",
            "partOfSpeech": "verb",
            "definition": "To deny, dispute, or contradict a statement or fact directly."
        },
        {
            "term": "impugn",
            "partOfSpeech": "verb",
            "definition": "To challenge the truth, honesty, integrity, or validity of a person or claim."
        }
    ],
    options: [
      {
        key: "A",
        text: "impugn",
        isCorrect: false,
        explanation:
          "'Impugn' attacks honesty, integrity, or legitimacy (e.g., impugn someone's motives), rather than simply contradicting plain arithmetic.",
      },
      {
        key: "B",
        text: "prevaricate",
        isCorrect: false,
        explanation:
          "'Prevaricate' means to speak evasively to avoid telling the truth — an intransitive verb that does not take 'the arithmetic' as an object.",
      },
      {
        key: "C",
        text: "inveigh",
        isCorrect: false,
        explanation:
          "'Inveigh' (always 'inveigh against') means to rail bitterly against something, not to deny a factual calculation.",
      },
      {
        key: "D",
        text: "gainsay",
        isCorrect: true,
        explanation:
          "Correct — 'gainsay' (Old English gegn 'against' + say) means to deny or contradict directly, idiomatic in 'could not gainsay.'",
      },
    ],
  },
  // --- MEDIUM RECOVERED: perfidious ---
  {
    term: "perfidious",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  perfidious : fidelity",
    hint: "Look for an adjective defined specifically by treacherous violation of the paired virtue — not mere changeability.",
    correctKey: "C",
    usageNote:
      "Perfidious implies deliberate betrayal of trust (faithlessness), whereas mercurial merely implies volatile mood shifts.",
    definitions: [
        {
            "term": "perfidious",
            "partOfSpeech": "adj.",
            "definition": "Deceitful and untrustworthy; willfully betraying faith or loyalty."
        },
        {
            "term": "fidelity",
            "partOfSpeech": "noun",
            "definition": "Faithfulness to a person, cause, or belief demonstrated by steadfast loyalty."
        }
    ],
    options: [
      {
        key: "A",
        text: "mercurial : constancy",
        isCorrect: false,
        explanation:
          "'Mercurial' means unpredictably changeable in mood, lacking the moral treachery inherent in 'perfidious.'",
      },
      {
        key: "B",
        text: "taciturn : eloquence",
        isCorrect: false,
        explanation:
          "A taciturn person speaks little, which is not a moral violation of eloquence (one can be brief and eloquent).",
      },
      {
        key: "C",
        text: "venal : incorruptibility",
        isCorrect: true,
        explanation:
          "Correct — just as perfidious denotes a treacherous betrayal of fidelity, venal denotes a corrupt willingness to sell out incorruptibility.",
      },
      {
        key: "D",
        text: "parsimonious : poverty",
        isCorrect: false,
        explanation:
          "Parsimonious (stingy) does not contradict poverty; it contradicts generosity or munificence.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: simony ---
  {
    term: "simony",
    dimension: "nuanced_context",
    prompt:
      "Medieval reformers condemned __________ not merely as ordinary bribery, but as a sacrilege that turned sacred ecclesiastical offices into commodities for the highest bidder.",
    hint: "Named after Simon Magus, who tried to buy spiritual power with money.",
    correctKey: "B",
    usageNote:
      "Simony specifically denotes the buying or selling of ecclesiastical privileges, pardons, or church offices.",
    definitions: [
        {
            "term": "simony",
            "partOfSpeech": "noun",
            "definition": "The buying or selling of ecclesiastical privileges, pardons, or sacred church offices."
        },
        {
            "term": "ecclesiastical",
            "partOfSpeech": "adj.",
            "definition": "Relating to the Christian Church or its clergy and institutional offices."
        },
        {
            "term": "sacrilege",
            "partOfSpeech": "noun",
            "definition": "Violation or misuse of what is regarded as sacred."
        }
    ],
    options: [
      {
        key: "A",
        text: "usury",
        isCorrect: false,
        explanation:
          "'Usury' is lending money at exorbitant or unlawful interest rates, not selling church offices.",
      },
      {
        key: "B",
        text: "simony",
        isCorrect: true,
        explanation:
          "Correct — 'simony' specifically means the buying or selling of sacred offices or ecclesiastical privileges.",
      },
      {
        key: "C",
        text: "peculation",
        isCorrect: false,
        explanation:
          "'Peculation' is embezzlement of public funds entrusted to one's care, without the religious/ecclesiastical dimension.",
      },
      {
        key: "D",
        text: "barratry",
        isCorrect: false,
        explanation:
          "'Barratry' refers to vexatious incitement of lawsuits (or maritime fraud by a ship's master), not trading church posts.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: perseverate ---
  {
    term: "perseverate",
    dimension: "subtle_distractors",
    prompt:
      "Which sentence distinguishes 'perseverate' accurately from admirable persistence ('persevere')?",
    hint: "Watch the extra syllable: 'perseverate' is involuntary, repetitive stuckness beyond the point of usefulness.",
    correctKey: "C",
    usageNote:
      "Persevere = persist purposefully despite difficulty. Perseverate = repeat or fixate uncontrollably on a thought, word, or action after the stimulus has passed.",
    definitions: [
        {
            "term": "perseverate",
            "partOfSpeech": "verb",
            "definition": "To repeat or fixate uncontrollably on a thought, word, or behavior after it is no longer useful."
        },
        {
            "term": "persevere",
            "partOfSpeech": "verb",
            "definition": "To continue steadily in a purposeful course of action despite difficulty or delay."
        }
    ],
    options: [
      {
        key: "A",
        text: "Despite three funding rejections, the founder perseverated until the clinical trial succeeded.",
        isCorrect: false,
        explanation:
          "That describes purposeful grit ('persevered'), not compulsive or unproductive looping.",
      },
      {
        key: "B",
        text: "The orator perseverated at length to unpack every nuance of the treaty.",
        isCorrect: false,
        explanation:
          "Speaking or writing at length to elaborate is 'expatiated' or 'prolix,' not 'perseverated.'",
      },
      {
        key: "C",
        text: "Long after the team resolved the outage, the stressed analyst continued to perseverate over the same log line.",
        isCorrect: true,
        explanation:
          "Correct — 'perseverate' means to uncontrollably repeat or obsessively loop on a single thought or action after it is no longer useful.",
      },
      {
        key: "D",
        text: "The committee perseverated on the vote to stall the bill until midnight.",
        isCorrect: false,
        explanation:
          "Deliberately stalling a legislative vote is 'filibustering,' not 'perseverating.'",
      },
    ],
  },
  // --- MEDIUM RECOVERED: surfeit ---
  {
    term: "surfeit",
    dimension: "nuanced_context",
    prompt:
      "Far from starving the market for telemetry, the new sensor array created a __________ of low-signal alerts that dulled operators' attention to genuine faults.",
    hint: "Not just 'a lot,' but an excessive oversupply to the point of satiety, nausea, or fatigue.",
    correctKey: "D",
    usageNote:
      "Surfeit carries a negative excess connotation — too much of something until it cloys or overwhelms.",
    definitions: [
        {
            "term": "surfeit",
            "partOfSpeech": "noun",
            "definition": "An excessive amount or oversupply, especially to the point of satiety, fatigue, or disgust."
        },
        {
            "term": "telemetry",
            "partOfSpeech": "noun",
            "definition": "Automated collection and transmission of measurements or status data from remote systems."
        }
    ],
    options: [
      {
        key: "A",
        text: "dearth",
        isCorrect: false,
        explanation:
          "'Dearth' means a scarcity or lack — the exact opposite of overwhelming the market with alerts.",
      },
      {
        key: "B",
        text: "tranche",
        isCorrect: false,
        explanation:
          "'Tranche' means a sliced portion or installment of funds/securities, not an excessive glut.",
      },
      {
        key: "C",
        text: "praxis",
        isCorrect: false,
        explanation:
          "'Praxis' is the practical application of a theory or accepted practice, unrelated to oversupply.",
      },
      {
        key: "D",
        text: "surfeit",
        isCorrect: true,
        explanation:
          "Correct — a 'surfeit' is an excessive amount that produces weariness or oversaturation, matching operators dulled by too many alerts.",
      },
    ],
  },
  // --- MEDIUM RECOVERED: teleological ---
  {
    term: "teleological",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  teleological : purpose",
    hint: "Greek telos ('end/goal') — match an ethical or philosophical adjective to its defining root concept.",
    correctKey: "A",
    usageNote:
      "Teleological explanations explain phenomena by their end goal/purpose; deontological ethics centers on duty/rules; etiology on cause/origin; ontology on being.",
    definitions: [
        {
            "term": "teleological",
            "partOfSpeech": "adj.",
            "definition": "Explaining phenomena by the purpose or end goal they serve rather than solely by prior causes."
        }
    ],
    options: [
      {
        key: "A",
        text: "deontological : duty",
        isCorrect: true,
        explanation:
          "Correct — teleological centers on telos (purpose/end), just as deontological centers on deon (duty/obligation).",
      },
      {
        key: "B",
        text: "anachronistic : precision",
        isCorrect: false,
        explanation:
          "Anachronistic means out of its proper historical period — the opposite of chronological precision.",
      },
      {
        key: "C",
        text: "apocryphal : authenticity",
        isCorrect: false,
        explanation:
          "Apocryphal means of doubtful authenticity — an antonymic rather than definitional relationship.",
      },
      {
        key: "D",
        text: "discursive : brevity",
        isCorrect: false,
        explanation:
          "Discursive means rambling from subject to subject, contradicting brevity.",
      },
    ],
  },
  // --- BACKLOG DISCOVERY WORDS (broadly sampled across early, mid, late list) ---
  {
    term: "dudgeon",
    dimension: "nuanced_context",
    prompt:
      "When his seat was reassigned two rows back, the visiting diplomat stalked out in high __________, treating the clerical mix-up as a calculated insult.",
    hint: "Almost always paired with the adjective 'high' to describe puffed-up, offended resentment.",
    correctKey: "B",
    usageNote:
      "Dudgeon means a feeling of offense or deep resentment, famously idiomatic in 'in high dudgeon.'",
    definitions: [
        {
            "term": "dudgeon",
            "partOfSpeech": "noun",
            "definition": "A feeling of offense or huffy, indignant resentment (most often in 'in high dudgeon')."
        }
    ],
    options: [
      {
        key: "A",
        text: "reverie",
        isCorrect: false,
        explanation:
          "'Reverie' is a pleasant daydream or state of being lost in thought, opposite to offended outrage.",
      },
      {
        key: "B",
        text: "dudgeon",
        isCorrect: true,
        explanation:
          "Correct — 'in high dudgeon' precisely denotes huffy, offended indignation.",
      },
      {
        key: "C",
        text: "compunction",
        isCorrect: false,
        explanation:
          "'Compunction' is a pang of guilt or moral scruple about doing wrong, not offended anger at a slight.",
      },
      {
        key: "D",
        text: "contrition",
        isCorrect: false,
        explanation:
          "'Contrition' is sincere remorse and penitence for one's own wrongdoing.",
      },
    ],
  },
  {
    term: "quondam",
    dimension: "subtle_distractors",
    prompt:
      "At the summit, the chancellor exchanged chilly pleasantries with his __________ ally, who had defected to the opposition coalition two winters earlier.",
    hint: "Latin quondam ('at one time, formerly') — an adjective meaning 'former' or 'erstwhile,' without implying decay or fraud.",
    correctKey: "C",
    usageNote:
      "Quondam = former, sometime, erstwhile (always attributive before a noun: 'a quondam rival').",
    definitions: [
        {
            "term": "quondam",
            "partOfSpeech": "adj.",
            "definition": "That once was; former or erstwhile."
        }
    ],
    options: [
      {
        key: "A",
        text: "moribund",
        isCorrect: false,
        explanation:
          "'Moribund' means at the point of death or in terminal decline, not 'formerly holding a role.'",
      },
      {
        key: "B",
        text: "spurious",
        isCorrect: false,
        explanation:
          "'Spurious' means false or counterfeit, whereas the ally was genuinely an ally in the past before defecting.",
      },
      {
        key: "C",
        text: "quondam",
        isCorrect: true,
        explanation:
          "Correct — 'quondam' means 'former' or 'that once was,' fitting an ex-ally who defected earlier.",
      },
      {
        key: "D",
        text: "itinerant",
        isCorrect: false,
        explanation:
          "'Itinerant' means traveling from place to place, unrelated to being a former ally.",
      },
    ],
  },
  {
    term: "unctuous",
    dimension: "subtle_distractors",
    prompt:
      "The concierge's __________ flattery—all silky smiles and exaggerated deference—made the guests feel handled rather than welcomed.",
    hint: "Literally 'oily' (Latin unguentum, ointment): excessively ingratiating in a slick, insincere way.",
    correctKey: "A",
    usageNote:
      "Unctuous adds a slimy, oily insincerity beyond mere politeness or even timid servility.",
    definitions: [
        {
            "term": "unctuous",
            "partOfSpeech": "adj.",
            "definition": "Excessively or ingratiatingly flattering in a slick, oily, insincere manner."
        },
        {
            "term": "deference",
            "partOfSpeech": "noun",
            "definition": "Humble submission and polite respect yielded to another's status or judgment."
        }
    ],
    options: [
      {
        key: "A",
        text: "unctuous",
        isCorrect: true,
        explanation:
          "Correct — 'unctuous' describes excessively flattering, oily, insincerely smooth behavior.",
      },
      {
        key: "B",
        text: "effusive",
        isCorrect: false,
        explanation:
          "'Effusive' means gushingly enthusiastic or emotional, which can be completely sincere rather than oily and manipulative.",
      },
      {
        key: "C",
        text: "brusque",
        isCorrect: false,
        explanation:
          "'Brusque' means abrupt or curt in manner — the opposite of silky, exaggerated deference.",
      },
      {
        key: "D",
        text: "insouciant",
        isCorrect: false,
        explanation:
          "'Insouciant' means casually unconcerned or breezy, not ingratiatingly flattering.",
      },
    ],
  },
  {
    term: "protean",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  protean : rigid",
    hint: "Named after Proteus, the shape-shifting sea god — look for an exact antonym pair contrasting adaptability with inflexibility.",
    correctKey: "D",
    usageNote:
      "Protean means tending or able to change frequently or easily; versatile and shape-shifting.",
    definitions: [
        {
            "term": "protean",
            "partOfSpeech": "adj.",
            "definition": "Tending or able to change frequently or easily; versatile and shape-shifting."
        },
        {
            "term": "rigid",
            "partOfSpeech": "adj.",
            "definition": "Unable to bend, adapt, or be forced out of shape; inflexible."
        }
    ],
    options: [
      {
        key: "A",
        text: "stolid : impassive",
        isCorrect: false,
        explanation:
          "Stolid and impassive are near-synonyms (both describe calm, unemotional steadiness), not antonyms.",
      },
      {
        key: "B",
        text: "languid : lethargic",
        isCorrect: false,
        explanation:
          "Languid and lethargic are synonyms describing slowness and low energy.",
      },
      {
        key: "C",
        text: "frenetic : hectic",
        isCorrect: false,
        explanation:
          "Frenetic and hectic are synonyms for frantic, fast-paced energy.",
      },
      {
        key: "D",
        text: "mercurial : stolid",
        isCorrect: true,
        explanation:
          "Correct — mercurial (rapidly shifting) vs. stolid (unyielding, unchanging) mirrors the adaptability-vs-rigidity contrast of protean : rigid.",
      },
    ],
  },
  {
    term: "picayune",
    dimension: "nuanced_context",
    prompt:
      "While the launch timeline slipped by six weeks, the review board spent forty minutes arguing over __________ font-kerning adjustments on an internal appendix.",
    hint: "Originating from a tiny 19th-century coin (the half-real): petty, trivial, of almost zero value.",
    correctKey: "B",
    usageNote:
      "Picayune means petty, worthless, or trivially small — sharper and more dismissive than merely 'compact.'",
    definitions: [
        {
            "term": "picayune",
            "partOfSpeech": "adj.",
            "definition": "Petty, worthless, or trivially insignificant."
        }
    ],
    options: [
      {
        key: "A",
        text: "grievous",
        isCorrect: false,
        explanation:
          "'Grievous' means severe or gravely serious, contradicting the contrast with a 6-week launch slip.",
      },
      {
        key: "B",
        text: "picayune",
        isCorrect: true,
        explanation:
          "Correct — 'picayune' means petty or trivially insignificant, fitting minor font tweaks debated during a major delay.",
      },
      {
        key: "C",
        text: "plenary",
        isCorrect: false,
        explanation:
          "'Plenary' means unqualified, absolute, or attended by all members of an assembly.",
      },
      {
        key: "D",
        text: "salutary",
        isCorrect: false,
        explanation:
          "'Salutary' means producing a beneficial or wholesome effect, especially as a corrective.",
      },
    ],
  },
  {
    term: "bromide",
    dimension: "nuanced_context",
    prompt:
      "Facing anxious engineers after the layoff, leadership offered only the tired __________ that 'every setback is an opportunity in disguise.'",
    hint: "Originally a chemical sedative, now used for a trite, dull remark meant to soothe but worn completely smooth.",
    correctKey: "C",
    usageNote:
      "A bromide is a trite, unoriginal platitude — especially one offered to calm or reassure someone.",
    definitions: [
        {
            "term": "bromide",
            "partOfSpeech": "noun",
            "definition": "A trite, unoriginal remark or cliché intended to soothe or placate."
        }
    ],
    options: [
      {
        key: "A",
        text: "harangue",
        isCorrect: false,
        explanation:
          "A 'harangue' is a lengthy, aggressive lecture or tirade — not a soothing cliché.",
      },
      {
        key: "B",
        text: "calumny",
        isCorrect: false,
        explanation:
          "'Calumny' is a false, malicious statement intended to damage someone's reputation.",
      },
      {
        key: "C",
        text: "bromide",
        isCorrect: true,
        explanation:
          "Correct — a 'bromide' is a stale, sedating platitude offered in place of real substance.",
      },
      {
        key: "D",
        text: "catechism",
        isCorrect: false,
        explanation:
          "A 'catechism' is a structured series of doctrinal questions and answers, not a single worn-out cliché.",
      },
    ],
  },
  {
    term: "chicanery",
    dimension: "subtle_distractors",
    prompt:
      "The judge ruled that routing the bid through three shell subsidiaries was not creative compliance, but outright __________ designed to disguise the true owner.",
    hint: "Deception achieved through slick procedural trickery, legalistic sleight-of-hand, or subterfuge.",
    correctKey: "A",
    usageNote:
      "Chicanery highlights clever procedural/legal trickery — distinct from brute force, simple negligence (dereliction), or open hostility.",
    definitions: [
        {
            "term": "chicanery",
            "partOfSpeech": "noun",
            "definition": "The use of trickery, legalistic quibbling, or subterfuge to achieve a political, financial, or legal end."
        }
    ],
    options: [
      {
        key: "A",
        text: "chicanery",
        isCorrect: true,
        explanation:
          "Correct — 'chicanery' means the use of trickery, legalistic quibbling, or subterfuge to achieve a political, financial, or legal purpose.",
      },
      {
        key: "B",
        text: "dereliction",
        isCorrect: false,
        explanation:
          "'Dereliction' is shameful neglect of duty — passive abandonment rather than active shell-company deception.",
      },
      {
        key: "C",
        text: "obloquy",
        isCorrect: false,
        explanation:
          "'Obloquy' is strong public condemnation or disgrace, not the trickery that earns it.",
      },
      {
        key: "D",
        text: "demagoguery",
        isCorrect: false,
        explanation:
          "'Demagoguery' appeals to popular prejudices and passions in politics, rather than hidden shell-company maneuvering.",
      },
    ],
  },
  {
    term: "insouciant",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  insouciant : anxiety",
    hint: "French in- ('not') + soucier ('to care/worry'): defined by a breezy absence of the second noun.",
    correctKey: "B",
    usageNote:
      "Insouciant means casually unconcerned, carefree, or nonchalant — showing an absence of worry.",
    definitions: [
        {
            "term": "insouciant",
            "partOfSpeech": "adj.",
            "definition": "Showing a casual, breezy lack of concern; carefree and nonchalant."
        }
    ],
    options: [
      {
        key: "A",
        text: "lachrymose : tears",
        isCorrect: false,
        explanation:
          "'Lachrymose' means tearful or given to weeping — characterized by tears, not lacking them.",
      },
      {
        key: "B",
        text: "imperturbable : panic",
        isCorrect: true,
        explanation:
          "Correct — just as an insouciant person is untouched by anxiety, an imperturbable person is untouched by panic.",
      },
      {
        key: "C",
        text: "lugubrious : gloom",
        isCorrect: false,
        explanation:
          "'Lugubrious' means mournful and dismal — full of gloom, not free of it.",
      },
      {
        key: "D",
        text: "irascible : anger",
        isCorrect: false,
        explanation:
          "'Irascible' means easily provoked to anger — prone to it rather than devoid of it.",
      },
    ],
  },
  {
    term: "importune",
    dimension: "nuanced_context",
    prompt:
      "Despite polite refusals all week, the lobbyist continued to __________ committee staffers in hallways and elevators until security intervened.",
    hint: "Do not confuse with 'important' or 'opportune' — this verb means to harass or press persistently with requests.",
    correctKey: "D",
    usageNote:
      "Importune means to approach someone persistently or annoyingly with demands or pleas.",
    definitions: [
        {
            "term": "importune",
            "partOfSpeech": "verb",
            "definition": "To harass or press someone persistently and annoyingly with requests or demands."
        }
    ],
    options: [
      {
        key: "A",
        text: "accede",
        isCorrect: false,
        explanation:
          "'Accede' means to agree to a demand or request — the opposite of relentlessly pressing someone who refused.",
      },
      {
        key: "B",
        text: "eschew",
        isCorrect: false,
        explanation:
          "'Eschew' means to deliberately avoid or abstain from something.",
      },
      {
        key: "C",
        text: "lionize",
        isCorrect: false,
        explanation:
          "'Lionize' means to treat someone as a celebrity, not hound them with persistent requests.",
      },
      {
        key: "D",
        text: "importune",
        isCorrect: true,
        explanation:
          "Correct — 'importune' means to press or harass someone persistently with requests to the point of nuisance.",
      },
    ],
  },
  {
    term: "abrogate",
    dimension: "subtle_distractors",
    prompt:
      "By unilateral decree, the regime moved to __________ the bilateral fishing treaty ten years before its scheduled expiration.",
    hint: "Distinguish formally repealing/annulling a law or treaty ('abrogate') from avoiding responsibility ('abdicate') or arrogantly seizing ('arrogate').",
    correctKey: "B",
    usageNote:
      "Abrogate = repeal/do away with a formal law, right, or agreement. Arrogate = seize/claim without justification.",
    definitions: [
        {
            "term": "abrogate",
            "partOfSpeech": "verb",
            "definition": "To repeal, revoke, or formally do away with a law, right, or agreement."
        },
        {
            "term": "unilateral",
            "partOfSpeech": "adj.",
            "definition": "Performed by or affecting only one party without the agreement of others."
        }
    ],
    options: [
      {
        key: "A",
        text: "arrogate",
        isCorrect: false,
        explanation:
          "'Arrogate' means to claim or seize power/privilege without right, not to formally annul a treaty.",
      },
      {
        key: "B",
        text: "abrogate",
        isCorrect: true,
        explanation:
          "Correct — 'abrogate' means to repeal, revoke, or formally do away with a law, right, or formal agreement.",
      },
      {
        key: "C",
        text: "adjudicate",
        isCorrect: false,
        explanation:
          "'Adjudicate' means to make a formal judgment on a disputed matter, not unilaterally cancel a treaty.",
      },
      {
        key: "D",
        text: "accrete",
        isCorrect: false,
        explanation:
          "'Accrete' means to grow by gradual accumulation or adhesion.",
      },
    ],
  },
  {
    term: "peripatetic",
    dimension: "nuanced_context",
    prompt:
      "Her __________ research fellowship carried her across four coastal observatories in eighteen months, never leaving her in one port long enough to unpack a desk.",
    hint: "Named after Aristotle's habit of teaching while walking about the Lyceum: traveling from place to place.",
    correctKey: "A",
    usageNote:
      "Peripatetic means traveling from place to place, especially working or living in various locations for short periods.",
    definitions: [
        {
            "term": "peripatetic",
            "partOfSpeech": "adj.",
            "definition": "Traveling from place to place, especially working or living in various places for short periods."
        }
    ],
    options: [
      {
        key: "A",
        text: "peripatetic",
        isCorrect: true,
        explanation:
          "Correct — 'peripatetic' describes an itinerant, traveling mode of work or life moving frequently from place to place.",
      },
      {
        key: "B",
        text: "ensconced",
        isCorrect: false,
        explanation:
          "'Ensconced' means comfortably and firmly settled in one place — the exact opposite.",
      },
      {
        key: "C",
        text: "sclerotic",
        isCorrect: false,
        explanation:
          "'Sclerotic' means rigid, hardened, and unable to adapt or move.",
      },
      {
        key: "D",
        text: "bucolic",
        isCorrect: false,
        explanation:
          "'Bucolic' describes pleasant rural countryside life, not constant travel across stations.",
      },
    ],
  },
  {
    term: "mendacious",
    dimension: "subtle_distractors",
    prompt:
      "The investigation proved the prospectus was not merely optimistic but deliberately __________: every revenue figure had been fabricated from whole cloth.",
    hint: "Latin mendax ('lying'): specifically dishonest and untruthful, not merely greedy ('venal') or stingy ('parsimonious').",
    correctKey: "C",
    usageNote:
      "Mendacious means lying / untruthful. Do not confuse with mendicant (begging) or venal (corruptible for money).",
    definitions: [
        {
            "term": "mendacious",
            "partOfSpeech": "adj.",
            "definition": "Not telling the truth; deliberately lying or deceitful."
        },
        {
            "term": "prospectus",
            "partOfSpeech": "noun",
            "definition": "A formal printed document outlining the financial details and terms of an investment offering."
        }
    ],
    options: [
      {
        key: "A",
        text: "mercenary",
        isCorrect: false,
        explanation:
          "'Mercenary' means motivated primarily by money, which does not directly mean fabricating facts.",
      },
      {
        key: "B",
        text: "prolix",
        isCorrect: false,
        explanation:
          "'Prolix' means tediously wordy or long-winded, not deliberately false.",
      },
      {
        key: "C",
        text: "mendacious",
        isCorrect: true,
        explanation:
          "Correct — 'mendacious' means lying or intentionally untruthful, fitting fabricated revenue figures.",
      },
      {
        key: "D",
        text: "sententious",
        isCorrect: false,
        explanation:
          "'Sententious' means given to pompous moralizing, not fabricating numbers.",
      },
    ],
  },
  {
    term: "stentorian",
    dimension: "analogies",
    prompt: "Choose the pair that best mirrors the relationship:  stentorian : voice",
    hint: "Named after Stentor, the Greek herald in the Iliad whose voice matched fifty men — loud and booming.",
    correctKey: "A",
    usageNote:
      "Stentorian specifically modifies a loud, powerful voice; match an adjective to its hallmark sensory domain.",
    definitions: [
        {
            "term": "stentorian",
            "partOfSpeech": "adj.",
            "definition": "Extremely loud, booming, and powerful (especially of a person's voice)."
        }
    ],
    options: [
      {
        key: "A",
        text: "fetid : odor",
        isCorrect: true,
        explanation:
          "Correct — just as stentorian specifically characterizes a powerful, booming voice, fetid specifically characterizes a foul, rotting odor.",
      },
      {
        key: "B",
        text: "pallid : volume",
        isCorrect: false,
        explanation:
          "'Pallid' describes pale, bloodless color/appearance rather than acoustic volume.",
      },
      {
        key: "C",
        text: "rubicund : silence",
        isCorrect: false,
        explanation:
          "'Rubicund' means ruddy or reddish in complexion, unrelated to silence.",
      },
      {
        key: "D",
        text: "diaphanous : weight",
        isCorrect: false,
        explanation:
          "'Diaphanous' describes light, translucent fabric (visual/sheer texture), not heaviness.",
      },
    ],
  },
  {
    term: "factious",
    dimension: "subtle_distractors",
    prompt:
      "Choose the option that correctly distinguishes 'factious' from its near-homophone 'fractious.'",
    hint: "Look inside the roots: 'factious' comes from 'faction' (splintering into rival cliques); 'fractious' comes from 'fracture' (irritable, unruly, hard to control).",
    correctKey: "D",
    usageNote:
      "Factious = prone to forming divisive factions/cliques. Fractious = irritable, quarrelsome, unruly.",
    definitions: [
        {
            "term": "factious",
            "partOfSpeech": "adj.",
            "definition": "Relating or inclined to dissension and splintering into rival cliques or factions."
        },
        {
            "term": "fractious",
            "partOfSpeech": "adj.",
            "definition": "Irritable, quarrelsome, peevish, and difficult to control."
        }
    ],
    options: [
      {
        key: "A",
        text: "'Factious' means verifiable by empirical evidence, while 'fractious' means divided into political parties.",
        isCorrect: false,
        explanation:
          "'Factual' means based on facts — not 'factious.' And 'factious' (not 'fractious') is the one rooted in political factions.",
      },
      {
        key: "B",
        text: "'Factious' means irritable and cranky, while 'fractious' means splitting an institution into rival sects.",
        isCorrect: false,
        explanation:
          "This swaps the two definitions: 'fractious' is irritable/unruly, while 'factious' is faction-ridden.",
      },
      {
        key: "C",
        text: "The two words are exact synonyms used interchangeably in formal prose.",
        isCorrect: false,
        explanation:
          "Although often confused, they carry distinct meanings rooted in 'faction' vs. 'fracture/unruliness.'",
      },
      {
        key: "D",
        text: "'Factious' describes a group splintered into competing cliques, while 'fractious' describes someone irritable, peevish, or unruly.",
        isCorrect: true,
        explanation:
          "Correct — 'factious' relates to partisan cliques/factions, whereas 'fractious' describes cranky, hard-to-manage behavior.",
      },
    ],
  },
  {
    term: "hagiography",
    dimension: "nuanced_context",
    prompt:
      "Readers expecting a forensic critique of the inventor's mistakes got a glossy __________ instead—every setback reframed as prophetic genius.",
    hint: "Greek hagios ('saint') + graphein ('write'): originally lives of the saints, now an overly reverent, uncritical biography.",
    correctKey: "B",
    usageNote:
      "Hagiography denotes adulatory, worshipful biographical writing that omits flaws.",
    definitions: [
        {
            "term": "hagiography",
            "partOfSpeech": "noun",
            "definition": "A biography that treats its subject with uncritical, overly reverent, saint-like adulation."
        },
        {
            "term": "forensic",
            "partOfSpeech": "adj.",
            "definition": "Relating to rigorous, evidence-based investigation or methodical scrutiny."
        }
    ],
    options: [
      {
        key: "A",
        text: "dirge",
        isCorrect: false,
        explanation:
          "A 'dirge' is a mournful song for the dead, not a worshipful biography.",
      },
      {
        key: "B",
        text: "hagiography",
        isCorrect: true,
        explanation:
          "Correct — 'hagiography' is a biography that treats its subject with uncritical, saint-like reverence.",
      },
      {
        key: "C",
        text: "skein",
        isCorrect: false,
        explanation:
          "A 'skein' is a coiled length of yarn or a tangled, complex succession of things.",
      },
      {
        key: "D",
        text: "crucible",
        isCorrect: false,
        explanation:
          "A 'crucible' is a severe test or melting vessel that transforms what enters it.",
      },
    ],
  },
  {
    term: "salutary",
    dimension: "nuanced_context",
    prompt:
      "Though humiliating in the short run, the early audit failure had a __________ effect, forcing the engineering org to harden its deployment checks before launch.",
    hint: "Latin salus ('health'): producing a beneficial, healthy, or corrective outcome — often from an unwelcome experience.",
    correctKey: "C",
    usageNote:
      "Salutary frequently describes a tough lesson or unpleasant event that nonetheless produces a healthy, constructive improvement.",
    definitions: [
        {
            "term": "salutary",
            "partOfSpeech": "adj.",
            "definition": "Producing good, healthy, or corrective results—especially arising from an unwelcome experience."
        }
    ],
    options: [
      {
        key: "A",
        text: "baleful",
        isCorrect: false,
        explanation:
          "'Baleful' means threatening harm or menacing — opposite to producing a beneficial corrective effect.",
      },
      {
        key: "B",
        text: "ignominious",
        isCorrect: false,
        explanation:
          "'Ignominious' means deserving public shame or disgrace; it describes the humiliation itself, not the beneficial outcome.",
      },
      {
        key: "C",
        text: "salutary",
        isCorrect: true,
        explanation:
          "Correct — 'salutary' means producing good or healthy results, especially via an initially unpleasant corrective.",
      },
      {
        key: "D",
        text: "squalid",
        isCorrect: false,
        explanation:
          "'Squalid' means dirty, wretched, or morally sordid.",
      },
    ],
  },
  // --- IDIOMS & APHORISMS FROM THE VOCABULARY LIST ---
  {
    term: "“pyrrhic victory”",
    dimension: "nuanced_context",
    prompt:
      "Winning the patent lawsuit bankrupted the startup's R&D budget and drove away its lead engineers—a textbook __________ that left the company weaker than before.",
    hint: "Named after King Pyrrhus of Epirus, whose victory over Rome cost so many soldiers that another such win would ruin him.",
    correctKey: "A",
    usageNote:
      "A Pyrrhic victory is a win won at such ruinous cost that it is tantamount to defeat.",
    definitions: [
        {
            "term": "pyrrhic victory",
            "partOfSpeech": "idiom",
            "definition": "A victory won at such devastating cost to the victor that it is tantamount to defeat."
        }
    ],
    options: [
      {
        key: "A",
        text: "pyrrhic victory",
        isCorrect: true,
        explanation:
          "Correct — a Pyrrhic victory is a triumph whose devastating cost effectively undoes the winner.",
      },
      {
        key: "B",
        text: "streisand effect",
        isCorrect: false,
        explanation:
          "The Streisand effect occurs when attempting to suppress information inadvertently draws massive public attention to it.",
      },
      {
        key: "C",
        text: "full court press",
        isCorrect: false,
        explanation:
          "A full court press describes an all-out, relentless effort across every front — not a ruinously costly victory.",
      },
      {
        key: "D",
        text: "philosophical razor",
        isCorrect: false,
        explanation:
          "A philosophical razor is a rule of thumb that shaves away unlikely explanations or unnecessary actions.",
      },
    ],
  },
  {
    term: "“caveat emptor”",
    dimension: "subtle_distractors",
    prompt:
      "Which scenario best illustrates the principle of 'Caveat emptor' in its strictest commercial sense?",
    hint: "Latin for 'let the buyer beware' — placing the burden of due diligence on the purchaser rather than the seller.",
    correctKey: "C",
    usageNote:
      "Caveat emptor assigns inspection and risk responsibility to the buyer when purchasing goods 'as-is' without warranty.",
    definitions: [
        {
            "term": "caveat emptor",
            "partOfSpeech": "Latin maxim",
            "definition": "'Let the buyer beware' — the principle that the buyer alone bears responsibility for checking the quality and suitability of goods before purchasing."
        }
    ],
    options: [
      {
        key: "A",
        text: "A manufacturer issues a voluntary recall after discovering a battery defect post-launch.",
        isCorrect: false,
        explanation:
          "A voluntary recall reflects seller accountability and warranty responsibility, the opposite of 'buyer beware.'",
      },
      {
        key: "B",
        text: "A founder keeps excess cash reserves ready to deploy during a market downturn.",
        isCorrect: false,
        explanation:
          "Holding unallocated cash reserves for future opportunities is 'dry powder,' not caveat emptor.",
      },
      {
        key: "C",
        text: "An auction house sells vintage industrial equipment strictly 'as-is,' leaving bidders solely responsible for inspecting hidden wear before bidding.",
        isCorrect: true,
        explanation:
          "Correct — 'caveat emptor' ('let the buyer beware') places the duty of verification and risk of undisclosed defects squarely on the buyer.",
      },
      {
        key: "D",
        text: "A regulator blocks a merger to prevent a monopoly from raising consumer prices.",
        isCorrect: false,
        explanation:
          "That is antitrust intervention, not shifting inspection risk onto individual buyers.",
      },
    ],
  },
  {
    term: "“carry water for x”",
    dimension: "nuanced_context",
    prompt:
      "Rather than evaluating the proposal independently, the columnist spent three paragraphs __________ the telecom lobby, repeating its talking points almost verbatim.",
    hint: "Idiomatic metaphor for doing subservient legwork, defending, or advancing someone else's agenda.",
    correctKey: "B",
    usageNote:
      "'Carry water for [someone]' implies acting as a willing proxy, apologist, or errand-runner for another party's interests.",
    definitions: [
        {
            "term": "carry water for x",
            "partOfSpeech": "idiom",
            "definition": "To do subservient legwork, act as an apologist, or repeat talking points to advance another party's agenda."
        }
    ],
    options: [
      {
        key: "A",
        text: "saber rattling for",
        isCorrect: false,
        explanation:
          "'Saber rattling' means making aggressive, ostentatious threats of force or conflict, not echoing a lobby's talking points.",
      },
      {
        key: "B",
        text: "carrying water for",
        isCorrect: true,
        explanation:
          "Correct — 'carrying water for X' means doing the rhetorical or practical legwork to advance and defend X's agenda.",
      },
      {
        key: "C",
        text: "navel gazing over",
        isCorrect: false,
        explanation:
          "'Navel gazing' means excessive self-absorbed introspection, not defending an external lobby.",
      },
      {
        key: "D",
        text: "loosening the bolts on",
        isCorrect: false,
        explanation:
          "'Loosening the bolts' suggests subtly destabilizing or dismantling something, not defending it.",
      },
    ],
  },
  {
    term: "“if i don’t have a strategy for the problem that is, i will build a machine for the problem that isn’t.”",
    dimension: "analogies",
    prompt:
      "Which real-world failure mode best exemplifies the aphorism: “If I don’t have a strategy for the problem that is, I will build a machine for the problem that isn’t”?",
    hint: "Look for elaborate, well-engineered execution directed at a comfortable imaginary problem while avoiding the hard real bottleneck.",
    correctKey: "D",
    usageNote:
      "This mental model warns against substituting complex tooling or busywork for confronting the true, often uncomfortable core problem.",
    definitions: [
        {
            "term": "build a machine for the problem that isn't",
            "partOfSpeech": "aphorism",
            "definition": "Warning against substituting elaborate execution or tooling on an imaginary problem when one lacks a real strategy for the actual bottleneck."
        }
    ],
    options: [
      {
        key: "A",
        text: "An engineer tests a minimal prototype with five customers before writing production code.",
        isCorrect: false,
        explanation:
          "That directly tests reality ('running code' / validating the real problem) rather than avoiding it.",
      },
      {
        key: "B",
        text: "A team pauses feature work for a week to pay down a critical database lock causing live outages.",
        isCorrect: false,
        explanation:
          "Fixing a live production bottleneck directly addresses the problem that actually is.",
      },
      {
        key: "C",
        text: "A leader asks a trusted peer for blunt feedback on blind spots.",
        isCorrect: false,
        explanation:
          "That aligns with 'who around you will offer you a mint?' — seeking candid feedback, not misdirected engineering.",
      },
      {
        key: "D",
        text: "Unsure why users churn in week one, a startup spends four months building an ornate multi-region analytics pipeline instead of interviewing churned users.",
        isCorrect: true,
        explanation:
          "Correct — lacking a strategy for the real problem (why users leave), the team builds an elaborate machine for a phantom infrastructure problem.",
      },
    ],
  },
  {
    term: "dry powder",
    dimension: "nuanced_context",
    prompt:
      "While rival funds deployed aggressively at peak valuations, the partners preserved 40% of their capital as __________ to acquire distressed assets once credit tightened.",
    hint: "Originally gunpowder kept dry and ready to fire; in finance/strategy, liquid reserves held back for the decisive moment.",
    correctKey: "C",
    usageNote:
      "Dry powder denotes liquid cash or uncalled capital reserves kept ready for opportunistic deployment.",
    definitions: [
        {
            "term": "dry powder",
            "partOfSpeech": "idiom",
            "definition": "Liquid cash reserves or uncalled capital kept ready to deploy opportunistically when favorable conditions arise."
        }
    ],
    options: [
      {
        key: "A",
        text: "emoluments",
        isCorrect: false,
        explanation:
          "'Emoluments' are salaries, fees, or profits arising from holding an office or employment.",
      },
      {
        key: "B",
        text: "blandishments",
        isCorrect: false,
        explanation:
          "'Blandishments' are flattering statements or coaxing promises used to persuade someone.",
      },
      {
        key: "C",
        text: "dry powder",
        isCorrect: true,
        explanation:
          "Correct — 'dry powder' refers to liquid reserves held in readiness for strategic deployment when opportunities arise.",
      },
      {
        key: "D",
        text: "limbic friction",
        isCorrect: false,
        explanation:
          "'Limbic friction' refers to the psychological resistance/strain needed to overcome inertia or anxiety to take action.",
      },
    ],
  },
  {
    term: "“you’re describing oz. give me the yellow brick road.”",
    dimension: "subtle_distractors",
    prompt:
      "An executive responds to a sweeping five-year vision deck with: “You’re describing Oz. Give me the yellow brick road.” What specific critique is being made?",
    hint: "Oz is the glittering destination; the yellow brick road is the concrete, step-by-step path to get there.",
    correctKey: "A",
    usageNote:
      "This aphorism calls out grand end-state visions that lack a concrete, executable sequence of steps.",
    definitions: [
        {
            "term": "describing oz vs. the yellow brick road",
            "partOfSpeech": "aphorism",
            "definition": "Critiquing a pitch that vividly portrays an idealized end destination ('Oz') without providing the concrete step-by-step execution roadmap ('the yellow brick road')."
        }
    ],
    options: [
      {
        key: "A",
        text: "The pitch vividly paints an ideal end state but omits the concrete, actionable execution path to reach it.",
        isCorrect: true,
        explanation:
          "Correct — describing 'Oz' is painting the destination, whereas asking for 'the yellow brick road' demands the concrete step-by-step roadmap.",
      },
      {
        key: "B",
        text: "The proposed destination is too modest and lacks ambition.",
        isCorrect: false,
        explanation:
          "The critique is not that the vision is too small; it's that the execution path is missing.",
      },
      {
        key: "C",
        text: "The team is over-indexing on tiny tactical details at the expense of strategy.",
        isCorrect: false,
        explanation:
          "That is the exact inverse — 'describing Oz' is all vision and zero tactical execution.",
      },
      {
        key: "D",
        text: "The market opportunity is completely fictional and cannot exist.",
        isCorrect: false,
        explanation:
          "Asking for the 'yellow brick road' implies willingness to pursue the goal if a credible path is laid out.",
      },
    ],
  },
];
