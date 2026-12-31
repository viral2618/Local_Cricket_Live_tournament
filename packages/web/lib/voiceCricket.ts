import type { DismissalKind } from './scoring';

export type VoiceCommand =
  | { type: 'run'; runs: 0 | 1 | 2 | 3 | 4 | 6; label: string; autoCorrected?: boolean }
  | { type: 'wide'; extraRuns: number; label: string; dismissal?: DismissalKind; autoCorrected?: boolean }
  | { type: 'noball'; label: string; batRuns: number; dismissal?: DismissalKind; autoCorrected?: boolean }
  | { type: 'bye'; extraRuns: number; label: string; autoCorrected?: boolean }
  | { type: 'legbye'; extraRuns: number; label: string; autoCorrected?: boolean }
  | { type: 'wicket'; kind: DismissalKind; label: string; autoCorrected?: boolean }
  | { type: 'undo'; label: string; autoCorrected?: boolean }
  | { type: 'swap_strike'; label: string; autoCorrected?: boolean }
  | { type: 'skip_prompt'; label: string; autoCorrected?: boolean }
  | { type: 'unknown'; raw: string; reason?: string };

export interface VoiceParseOptions {
  /** Optional legacy flag; defaults to false (direct no-prefix commands). */
  requireWakeWord?: boolean;
}

export interface SttAlternative {
  transcript: string;
  confidence?: number;
}

const CLEAN_PUNCT_RE = /[^\p{L}\p{M}\p{N}\s-]/gu;
const MULTI_SPACE_RE = /\s+/g;

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[।|.,!?؟]/g, ' ')
    .replace(CLEAN_PUNCT_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

/**
 * Optional wake-word & casual filler prefixes (stripped cleanly if spoken,
 * NEVER required so user can just say "Six", "Four", "Ek", "Chakka", "Wide", etc. directly).
 */
const OPTIONAL_WAKE_RE =
  /^(?:(?:hey|hi|ok|okay|yo|hello|bhai|sir|yaar|score)\s+)?(?:(?:gully|gali|galli|gulli|galley|golly)\s*(?:cast|cost|fast|score|mark)?|(?:hey|ok|okay)\s+(?:gully|gali|galli|score))\b[\s,:-]*/i;
const OPTIONAL_WAKE_HI_RE =
  /^(?:(?:हे|ओके|ओकेय|भाई|सर|यार|हेलो)\s+)?(?:गली\s*कास्ट|गली\s+स्कोर|गल्ली\s*कास्ट|हे\s+गली)\s*/;

const OPTIONAL_FILLER_PREFIX_EN_RE =
  /^(?:ok|okay|hey|bhai|bhaiya|yaar|sir|please|plz|score|ball|it's|its|that's|thats|ek|a|an|the|ye|yeh|vo|woh)\s+/i;
const OPTIONAL_FILLER_PREFIX_HI_RE =
  /^(?:ओके|भाई|भैया|यार|सर|प्लीज|प्लीज़|बॉल|स्कोर|यह|ये|वो)\s+/;
const OPTIONAL_FILLER_SUFFIX_EN_RE =
  /\s+(?:bhai|bhaiya|yaar|sir|please|hai|he|hain|ho|gaya|gayi|gaye|laga|lagi|lage|mara|maara|mar|pada|padi|ball|bol|bawl|run|runs|ran|rns|kar|karo|do|de|dena)$/;
const OPTIONAL_FILLER_SUFFIX_HI_RE =
  /\s+(?:भाई|भैया|यार|सर|प्लीज|है|हैं|हो|गया|गयी|गई|लगा|लगी|मारा|मार|पड़ा|पड़ी|बॉल|रन|करो|कर|दो|दे|देना)$/;

/** Valid dot-ball Hindi phrases that contain "nahi"/"नहीं" so negation guard won't block them. */
const VALID_DOT_HI_EN_RE =
  /^(?:koi\s+(?:run|ran|ball)\s+(?:nahi|nahin|ni)|कोई\s+(?:रन|बॉल)\s+(?:नहीं|नही)|run\s+nahi|रन\s+नहीं)$/;

/** Words indicating negation / retraction / dropped catch so we NEVER record a false event. */
const NEGATION_RE =
  /(?:^|\s)(?:not|no|nahi|nahin|nai|na|mat|dont|don't|drop|dropped|miss|missed|safe|cancel|wrong|wait|ruko|ruk|never|nope)(?=\s|$)/i;
const NEGATION_HI_RE = /नहीं|नही|मत|ड्रॉप|छूट|छुटा|सेफ|रुको|गलत|नहीँ/;
const VALID_NO_PHRASES_EN_RE = /\b(no ball|noball|no bawl|no bowl|no bol|nobol|no run|no runs|no wicket)\b/gi;
const VALID_NO_PHRASES_HI_RE = /नो\s*बॉल|नोबॉल|नो\s*बोल|नो\s*रन/g;

const QUESTION_EN_RE =
  /(?:^|\s)(?:kya|kitna|kitne|kitni|kab|hua|hui|bachi|bacha|batao|bata|kaise|kyun|kahan|baje|over)(?=\s|$)/;
const QUESTION_HI_RE = /क्या|कितना|कितने|कितनी|बताओ|बता|कैसे|कब|क्यों|कहां/;
const CHANT_RE = /^(six|four|6|4|chakka|chhakka|chauka|choka|out|wicket|छक्का|चौका|आउट|विकेट)(\s+\1)+$/;

const UNDO_EN_RE = /(?:^|\s)(?:undo|undo ball|undo last|revert|galti|galat|wapas|waapas|vapas|pichli ball|last ball|cancel last)(?=\s|$)/;
const UNDO_HI_RE = /अंडू|अन्डू|गलती|वापस|रद्द|पिछली\s*बॉल/;
const SKIP_EN_RE = /(?:^|\s)(?:skip|next|aage|continue|pass)(?=\s|$)/;
const SKIP_HI_RE = /स्किप|अगला|आगे/;
const SWAP_EN_RE = /(?:^|\s)(?:swap|swap strike|change strike|strike change|strike badlo)(?=\s|$)/;
const SWAP_HI_RE = /स्ट्राइक\s*बदल|स्वैप/;

const WIDE_EN_RE = /(?:^|\s)(?:wide|wide ball|waid|waide|vaid|vaide|wd|white ball|white|whide|wideball|wayid|waeed)(?=\s|$)/;
const WIDE_HI_RE = /वाइड|वाइट|वाईड|वाएड/;
const WIDE_CLEAN_RE = /(?:^|\s)(?:wide|wide ball|waid|waide|vaid|vaide|wd|white ball|white|whide|wideball|wayid|waeed|plus|aur|और|वाइड|वाइट|वाईड|वाएड)(?=\s|$)/g;

const NOBALL_EN_RE = /(?:^|\s)(?:no ball|noball|no bawl|no bowl|no bol|nobol|no bal|nb|overstep|free hit ball|freehit ball)(?=\s|$)/;
const NOBALL_HI_RE = /नो\s*बॉल|नोबॉल|नो\s*बोल|नो\s*बाल/;
const NOBALL_CLEAN_RE = /(?:^|\s)(?:no ball|noball|no bawl|no bowl|no bol|nobol|no bal|nb|overstep|free hit ball|freehit ball|plus|aur|और|नो\s*बॉल|नोबॉल|नो\s*बोल|नो\s*बाल)(?=\s|$)/g;

const LEGBYE_EN_RE = /(?:^|\s)(?:leg bye|legbye|leg by|legby|leg bai|legbai|lb)(?=\s|$)/;
const LEGBYE_HI_RE = /लेग\s*बाय|लेगबाई|लेग\s*बाई/;
const LEGBYE_CLEAN_RE = /(?:^|\s)(?:leg bye|legbye|leg by|legby|leg bai|legbai|lb|लेग\s*बाय|लेगबाई|लेग\s*बाई)(?=\s|$)/g;

const BYE_EN_RE = /(?:^|\s)(?:bye|byes|bai|bais)(?=\s|$)/;
const BYE_HI_RE = /(?:^|\s)(?:बाय|बाई)(?=\s|$)/;
const BYE_CLEAN_RE = /(?:^|\s)(?:bye|byes|bai|bais|बाय|बाई)(?=\s|$)/g;

const NUM_6_EN_RE =
  /(?:^|\s)(?:six|sixer|sixx|sixes|sixa|sixar|siks|sicks|sics|cix|syx|shix|maximum|chakka|chhakka|chhaka|chaka|cakka|chakkaa|chakaa|chakkha|chakha|chhak|chhe|che|chhey|cheh|chhai|chey|chhakk|6|६)(?=\s|$)/;
const NUM_6_HI_RE = /छक्का|छक्के|छका|चक्का|छह|छे|छः|छै|सिक्स|सिक्सर|सिख|सिक्सेज़/;
const NUM_6_HOMO_RE = /(?:^|\s)(?:sex|sick|sax|fix|sixt|sake|seek|chic|chicks|chips|checks|ticks|kicks|mix)(?=\s|$)/;

const NUM_4_EN_RE =
  /(?:^|\s)(?:four|fore|foor|fourr|fours|forr|boundary|boundry|chauka|choka|chauk|chawka|chaukha|chawkaa|chokaa|chaukaa|choke|chok|chouk|chouka|chokha|chhakaa|chaar|char|chhar|charr|4|४)(?=\s|$)/;
const NUM_4_HI_RE = /चौका|चौके|चौक|चोका|चौंका|चार|फोर|फ़ोर|बाउंड्री/;
const NUM_4_HOMO_RE = /(?:^|\s)(?:for|far|pore|poor|floor|door|bore|chore|shore|sore|core)(?=\s|$)/;

const NUM_3_EN_RE = /(?:^|\s)(?:three|triple|teen|tiin|tin|theen|tri|tree|3|३)(?=\s|$)/;
const NUM_3_HI_RE = /तीन|तिन|टिन|थ्री|ट्रिपल/;

const NUM_2_EN_RE = /(?:^|\s)(?:two|double|dabal|do|doo|dho|du|2|२)(?=\s|$)/;
const NUM_2_HI_RE = /दो|दोनों|डबल|टू|तू/;

const NUM_1_EN_RE = /(?:^|\s)(?:one|single|singal|singel|ek|eck|eek|ik|ak|yek|1|१)(?=\s|$)/;
const NUM_1_HI_RE = /एक|इक|एक\s*रन|सिंगल|वन|एक्/;

const NUM_0_EN_RE =
  /(?:^|\s)(?:no run|no runs|dot ball|dot|dart|zero|ziro|jeero|khali|khaali|khale|shunya|sunya|soona|khaalee|0|०)(?=\s|$)/;
const NUM_0_HI_RE = /डॉट|डाट|नो\s*रन|खाली|ख़ाली|शून्य|शुन्य|जीरो|ज़िरो|सूना/;

/** O(1) fast-path lookup for direct single-word commands in English, Hinglish, and Devanagari. */
const FAST_EXACT_COMMANDS: Record<string, VoiceCommand> = {
  // 0 — Dot ball
  dot: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  dart: { type: 'run', runs: 0, label: 'Dot Ball (0)', autoCorrected: true },
  zero: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  ziro: { type: 'run', runs: 0, label: 'Dot Ball (0)', autoCorrected: true },
  jeero: { type: 'run', runs: 0, label: 'Dot Ball (0)', autoCorrected: true },
  khali: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  khaali: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  khale: { type: 'run', runs: 0, label: 'Dot Ball (0)', autoCorrected: true },
  shunya: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  '0': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  '०': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'डॉट': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'डाट': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'खाली': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'ख़ाली': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'शून्य': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'जीरो': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  'ज़िरो': { type: 'run', runs: 0, label: 'Dot Ball (0)' },

  // 1 — Single / Ek
  one: { type: 'run', runs: 1, label: '1 Run' },
  single: { type: 'run', runs: 1, label: '1 Run' },
  singal: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  ek: { type: 'run', runs: 1, label: '1 Run' },
  eck: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  eek: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  ik: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  ak: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  yek: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  won: { type: 'run', runs: 1, label: '1 Run', autoCorrected: true },
  '1': { type: 'run', runs: 1, label: '1 Run' },
  '१': { type: 'run', runs: 1, label: '1 Run' },
  'एक': { type: 'run', runs: 1, label: '1 Run' },
  'इक': { type: 'run', runs: 1, label: '1 Run' },
  'एक रन': { type: 'run', runs: 1, label: '1 Run' },
  'सिंगल': { type: 'run', runs: 1, label: '1 Run' },
  'वन': { type: 'run', runs: 1, label: '1 Run' },

  // 2 — Double / Do
  two: { type: 'run', runs: 2, label: '2 Runs' },
  double: { type: 'run', runs: 2, label: '2 Runs' },
  dabal: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  to: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  too: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  tu: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  do: { type: 'run', runs: 2, label: '2 Runs' },
  doo: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  dho: { type: 'run', runs: 2, label: '2 Runs', autoCorrected: true },
  '2': { type: 'run', runs: 2, label: '2 Runs' },
  '२': { type: 'run', runs: 2, label: '2 Runs' },
  'दो': { type: 'run', runs: 2, label: '2 Runs' },
  'दो रन': { type: 'run', runs: 2, label: '2 Runs' },
  'डबल': { type: 'run', runs: 2, label: '2 Runs' },
  'टू': { type: 'run', runs: 2, label: '2 Runs' },
  'तू': { type: 'run', runs: 2, label: '2 Runs' },

  // 3 — Triple / Teen
  three: { type: 'run', runs: 3, label: '3 Runs' },
  triple: { type: 'run', runs: 3, label: '3 Runs' },
  teen: { type: 'run', runs: 3, label: '3 Runs' },
  tiin: { type: 'run', runs: 3, label: '3 Runs', autoCorrected: true },
  tin: { type: 'run', runs: 3, label: '3 Runs', autoCorrected: true },
  theen: { type: 'run', runs: 3, label: '3 Runs', autoCorrected: true },
  free: { type: 'run', runs: 3, label: '3 Runs', autoCorrected: true },
  tree: { type: 'run', runs: 3, label: '3 Runs', autoCorrected: true },
  '3': { type: 'run', runs: 3, label: '3 Runs' },
  '३': { type: 'run', runs: 3, label: '3 Runs' },
  'तीन': { type: 'run', runs: 3, label: '3 Runs' },
  'तीन रन': { type: 'run', runs: 3, label: '3 Runs' },
  'थ्री': { type: 'run', runs: 3, label: '3 Runs' },
  'टिन': { type: 'run', runs: 3, label: '3 Runs' },

  // 4 — Four / Chauka
  four: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  fore: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  for: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  far: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  foor: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  fourr: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  pore: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  floor: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  boundary: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  chauka: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  choka: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  chauk: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  chawka: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  chaukha: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  choke: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  chok: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  chouka: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  char: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  chaar: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  chhar: { type: 'run', runs: 4, label: 'FOUR! (4)', autoCorrected: true },
  '4': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  '४': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चौका': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चौके': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चौक': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चोका': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चार': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'चार रन': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'फोर': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  'फ़ोर': { type: 'run', runs: 4, label: 'FOUR! (4)' },

  // 6 — Six / Chakka
  six: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sixer: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sixx: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sixes: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sixa: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  maximum: { type: 'run', runs: 6, label: 'SIX! (6)' },
  chakka: { type: 'run', runs: 6, label: 'SIX! (6)' },
  chhakka: { type: 'run', runs: 6, label: 'SIX! (6)' },
  chhaka: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chaka: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  cakka: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chakkaa: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chakkha: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chhe: { type: 'run', runs: 6, label: 'SIX! (6)' },
  che: { type: 'run', runs: 6, label: 'SIX! (6)' },
  cheh: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chhey: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sick: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sex: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sax: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  fix: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  siks: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sicks: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  sics: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  cix: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  shix: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chips: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  chicks: { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },
  '6': { type: 'run', runs: 6, label: 'SIX! (6)' },
  '६': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छक्का': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छक्के': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छका': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'चक्का': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छह': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छह रन': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छे': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'छः': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'सिक्स': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'सिक्सर': { type: 'run', runs: 6, label: 'SIX! (6)' },
  'सिख': { type: 'run', runs: 6, label: 'SIX! (6)', autoCorrected: true },

  // Extras
  wide: { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  waid: { type: 'wide', extraRuns: 0, label: 'Wide ball', autoCorrected: true },
  vaid: { type: 'wide', extraRuns: 0, label: 'Wide ball', autoCorrected: true },
  white: { type: 'wide', extraRuns: 0, label: 'Wide ball', autoCorrected: true },
  whide: { type: 'wide', extraRuns: 0, label: 'Wide ball', autoCorrected: true },
  wd: { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  'वाइड': { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  'वाइट': { type: 'wide', extraRuns: 0, label: 'Wide ball', autoCorrected: true },
  'वाईड': { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  noball: { type: 'noball', batRuns: 0, label: 'No Ball' },
  nobol: { type: 'noball', batRuns: 0, label: 'No Ball', autoCorrected: true },
  nb: { type: 'noball', batRuns: 0, label: 'No Ball' },
  'नो बॉल': { type: 'noball', batRuns: 0, label: 'No Ball' },
  'नोबॉल': { type: 'noball', batRuns: 0, label: 'No Ball' },
  'नो बोल': { type: 'noball', batRuns: 0, label: 'No Ball', autoCorrected: true },
  bye: { type: 'bye', extraRuns: 1, label: 'Bye 1' },
  byes: { type: 'bye', extraRuns: 1, label: 'Bye 1' },
  'बाय': { type: 'bye', extraRuns: 1, label: 'Bye 1' },
  legbye: { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },
  lb: { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },
  'लेग बाय': { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },
  'लेगबाई': { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },

  // Wickets
  out: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  aut: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  aaut: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  ought: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  owt: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  wicket: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  viket: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  vicket: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  wiket: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)', autoCorrected: true },
  caught: { type: 'wicket', kind: 'caught', label: 'Catch Out' },
  catch: { type: 'wicket', kind: 'caught', label: 'Catch Out' },
  bowled: { type: 'wicket', kind: 'bowled', label: 'Bowled' },
  bold: { type: 'wicket', kind: 'bowled', label: 'Bowled', autoCorrected: true },
  bould: { type: 'wicket', kind: 'bowled', label: 'Bowled', autoCorrected: true },
  lbw: { type: 'wicket', kind: 'lbw', label: 'LBW' },
  stumped: { type: 'wicket', kind: 'stumped', label: 'Stumped' },
  stump: { type: 'wicket', kind: 'stumped', label: 'Stumped' },
  runout: { type: 'wicket', kind: 'run_out', label: 'Run Out' },
  'आउट': { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  'विकेट': { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  'बोल्ड': { type: 'wicket', kind: 'bowled', label: 'Bowled' },
  'कैच': { type: 'wicket', kind: 'caught', label: 'Catch Out' },
  'रन आउट': { type: 'wicket', kind: 'run_out', label: 'Run Out' },
  'रनआउट': { type: 'wicket', kind: 'run_out', label: 'Run Out' },
  'स्टंप': { type: 'wicket', kind: 'stumped', label: 'Stumped' },
  'एलबीडब्ल्यू': { type: 'wicket', kind: 'lbw', label: 'LBW' },
  'हिट विकेट': { type: 'wicket', kind: 'hit_wicket', label: 'Hit Wicket' },

  // Control
  undo: { type: 'undo', label: 'Undo last ball' },
  galti: { type: 'undo', label: 'Undo last ball' },
  wapas: { type: 'undo', label: 'Undo last ball' },
  'अंडू': { type: 'undo', label: 'Undo last ball' },
  'गलती': { type: 'undo', label: 'Undo last ball' },
  'वापस': { type: 'undo', label: 'Undo last ball' },
  skip: { type: 'skip_prompt', label: 'Skip prompt' },
  'स्किप': { type: 'skip_prompt', label: 'Skip prompt' },
  swap: { type: 'swap_strike', label: 'Swap strike' },
  'स्वैप': { type: 'swap_strike', label: 'Swap strike' },
};

/** Phonetic canonicalization for Hinglish & en-IN STT typos. */
function foldPhonetic(word: string): string {
  return word
    .toLowerCase()
    .replace(/chh/g, 'ch')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/sh/g, 's')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ck/g, 'k')
    .replace(/(.)\1+/g, '$1');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

type KnownVoiceCommand = Exclude<VoiceCommand, { type: 'unknown' }>;

interface FuzzyEntry {
  word: string;
  folded: string;
  cmd: KnownVoiceCommand;
}

/** Curated dictionary for conservative Levenshtein/phonetic auto-correction of misheard calls. */
const FUZZY_DICT: FuzzyEntry[] = [
  ['six', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['sixer', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['chakka', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['chhakka', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['maximum', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['four', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['chauka', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['choka', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['chaar', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['boundary', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['single', { type: 'run', runs: 1, label: '1 Run' }],
  ['double', { type: 'run', runs: 2, label: '2 Runs' }],
  ['triple', { type: 'run', runs: 3, label: '3 Runs' }],
  ['three', { type: 'run', runs: 3, label: '3 Runs' }],
  ['teen', { type: 'run', runs: 3, label: '3 Runs' }],
  ['khali', { type: 'run', runs: 0, label: 'Dot Ball (0)' }],
  ['shunya', { type: 'run', runs: 0, label: 'Dot Ball (0)' }],
  ['zero', { type: 'run', runs: 0, label: 'Dot Ball (0)' }],
  ['wide', { type: 'wide', extraRuns: 0, label: 'Wide ball' }],
  ['noball', { type: 'noball', batRuns: 0, label: 'No Ball' }],
  ['legbye', { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' }],
  ['wicket', { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' }],
  ['bowled', { type: 'wicket', kind: 'bowled', label: 'Bowled' }],
  ['caught', { type: 'wicket', kind: 'caught', label: 'Catch Out' }],
  ['catch', { type: 'wicket', kind: 'caught', label: 'Catch Out' }],
  ['stumped', { type: 'wicket', kind: 'stumped', label: 'Stumped' }],
  ['runout', { type: 'wicket', kind: 'run_out', label: 'Run Out' }],
  ['undo', { type: 'undo', label: 'Undo last ball' }],
  ['galti', { type: 'undo', label: 'Undo last ball' }],
  ['swap', { type: 'swap_strike', label: 'Swap strike' }],
  ['skip', { type: 'skip_prompt', label: 'Skip prompt' }],
  // Devanagari fuzzy targets
  ['छक्का', { type: 'run', runs: 6, label: 'SIX! (6)' }],
  ['चौका', { type: 'run', runs: 4, label: 'FOUR! (4)' }],
  ['सिंगल', { type: 'run', runs: 1, label: '1 Run' }],
  ['विकेट', { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' }],
  ['बोल्ड', { type: 'wicket', kind: 'bowled', label: 'Bowled' }],
  ['वाइड', { type: 'wide', extraRuns: 0, label: 'Wide ball' }],
  ['खाली', { type: 'run', runs: 0, label: 'Dot Ball (0)' }],
].map(([word, cmd]) => ({
  word: word as string,
  folded: foldPhonetic(word as string),
  cmd: cmd as KnownVoiceCommand,
}));

const COMMON_NON_COMMAND_WORDS = new Set([
  'ball', 'balls', 'good', 'nice', 'shot', 'well', 'play', 'played', 'come', 'stop', 'wait',
  'call', 'fall', 'wall', 'tall', 'bowl', 'bowler', 'bat', 'batter', 'field', 'keeper',
  'chal', 'chalo', 'check', 'sit', 'sin', 'sip', 'bit', 'hit', 'hat', 'cat', 'dog',
  'car', 'bar', 'star', 'tour', 'your', 'sour', 'hour', 'our', 'more', 'line', 'fine', 'mine',
  'nine', 'five', 'paanch', 'panch', 'saat', 'aath', 'dus', 'das', 'nau', 'bhai', 'yaar',
  'arre', 'are', 'kya', 'mar', 'maaro', 'bhag', 'bhaago', 'fast', 'slow', 'spin', 'time',
  'break', 'water', 'paani', 'hello', 'testing', 'mic', 'okay', 'yeah', 'yes', 'appeal',
  'umpire', 'yorker', 'bouncer', 'run', 'runs', 'ran',
]);

function fuzzyAutoCorrect(t: string): VoiceCommand | null {
  const words = t.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 2) return null;
  // Never fuzzy-coerce common cricket ground chatter into phantom runs, wickets, or no-balls
  if (words.length === 1 && COMMON_NON_COMMAND_WORDS.has(words[0])) return null;
  if (words.every((w) => COMMON_NON_COMMAND_WORDS.has(w))) return null;
  const candidate = words.length === 2 ? words.join('') : words[0];
  if (candidate.length < 3) return null;

  const candFolded = foldPhonetic(candidate);
  let best: { dist: number; entry: FuzzyEntry } | null = null;

  // Prefer checking the whole token first, then individual tokens if 2 words
  const probes = words.length === 2 ? [candidate, ...words] : [candidate];
  for (const probe of probes) {
    if (probe.length < 3 || COMMON_NON_COMMAND_WORDS.has(probe)) continue;
    const pFolded = foldPhonetic(probe);
    for (const entry of FUZZY_DICT) {
      // Exact match after phonetic folding (e.g. "chhaka" -> "chaka" == "chaka")
      if (pFolded === entry.folded && pFolded.length >= 3) {
        return { ...entry.cmd, autoCorrected: true };
      }
      // Require length >= 5 for fuzzy matching "noball" so short words like "ball" never trigger it
      if (entry.word === 'noball' && probe.length < 5) continue;
      const maxDist = entry.word.length >= 6 ? 2 : entry.word.length >= 4 ? 1 : 1;
      if (Math.abs(probe.length - entry.word.length) > maxDist && Math.abs(pFolded.length - entry.folded.length) > maxDist) {
        continue;
      }
      const rawDist = levenshtein(probe, entry.word);
      const foldDist = levenshtein(pFolded, entry.folded);
      const dist = Math.min(rawDist, foldDist);
      if (dist <= maxDist) {
        // Avoid matching very short unrelated 3-letter words like "six" <-> "sit"/"sin" when distance > 0?
        // Actually for 3-letter Latin words allow 1-char diff only when starting char matches or phonetic matches.
        if (entry.word.length === 3 && dist === 1) {
          const sameStart = probe[0] === entry.word[0];
          const sameEnd = probe[probe.length - 1] === entry.word[entry.word.length - 1];
          if (!sameStart && !sameEnd) continue;
        }
        if (!best || dist < best.dist) {
          best = { dist, entry };
        }
      }
    }
    if (best) break;
  }

  if (best && candFolded !== 'not' && candFolded !== 'nahi') {
    return { ...best.entry.cmd, autoCorrected: true };
  }
  return null;
}

/** Exact "no ball" / "no run" is valid even though it starts with "no". */
function hasNegationOutsideNoBall(t: string): boolean {
  const withoutValidPhrases = t
    .replace(VALID_NO_PHRASES_EN_RE, ' ')
    .replace(VALID_NO_PHRASES_HI_RE, ' ');
  return NEGATION_RE.test(withoutValidPhrases) || NEGATION_HI_RE.test(withoutValidPhrases);
}

function parseSmallNumber(t: string, allowZero = true, shortIsolated = false): number | null {
  if (
    NUM_6_EN_RE.test(t) ||
    NUM_6_HI_RE.test(t) ||
    (shortIsolated && NUM_6_HOMO_RE.test(t))
  ) {
    return 6;
  }
  if (NUM_4_EN_RE.test(t) || NUM_4_HI_RE.test(t) || (shortIsolated && NUM_4_HOMO_RE.test(t))) {
    return 4;
  }
  if (NUM_3_EN_RE.test(t) || NUM_3_HI_RE.test(t) || (shortIsolated && /^(?:free|tree)$/.test(t))) {
    return 3;
  }
  if (
    NUM_2_EN_RE.test(t) ||
    NUM_2_HI_RE.test(t) ||
    (shortIsolated && /^(?:to|too|tu)$/.test(t))
  ) {
    return 2;
  }
  if (NUM_1_EN_RE.test(t) || NUM_1_HI_RE.test(t) || (shortIsolated && t === 'won')) {
    return 1;
  }
  if (allowZero && (NUM_0_EN_RE.test(t) || NUM_0_HI_RE.test(t))) {
    return 0;
  }
  return null;
}

function parseCompositeDismissal(t: string): DismissalKind | undefined {
  if (/(?:^|\s)(?:run out|runout|run-out)(?=\s|$)/.test(t) || /रन\s*आउट|रनआउट/.test(t)) return 'run_out';
  if (/(?:^|\s)(?:stumped|stump out|stumping|stump)(?=\s|$)/.test(t) || /स्टंप|स्टम्प/.test(t)) return 'stumped';
  if (/(?:^|\s)(?:hit wicket)(?=\s|$)/.test(t) || /हिट\s*विकेट/.test(t)) return 'hit_wicket';
  return undefined;
}

function stripFillers(raw: string): string {
  let s = raw.trim();
  for (let i = 0; i < 2; i++) {
    // Only strip leading "ek" if another word follows (e.g. "ek chauka" -> "chauka", never strip standalone "ek")
    const nextEn = s.replace(OPTIONAL_FILLER_PREFIX_EN_RE, '').trim();
    if (nextEn && nextEn !== s) {
      s = nextEn;
      continue;
    }
    const nextHi = s.replace(OPTIONAL_FILLER_PREFIX_HI_RE, '').trim();
    if (nextHi && nextHi !== s) {
      s = nextHi;
      continue;
    }
    break;
  }
  for (let i = 0; i < 2; i++) {
    // Strip harmless trailing words like "chauka laga", "chakka gaya", "ek run", "do ran bhai"
    // Guard: don't strip trailing "do" if the whole phrase is literally "do" or "score do"
    if (/^(?:ek|do|teen|chaar|char|छह|दो|एक)$/.test(s)) break;
    const nextEn = s.replace(OPTIONAL_FILLER_SUFFIX_EN_RE, '').trim();
    if (nextEn && nextEn !== s && !/^(?:no|not|nahi)$/.test(nextEn)) {
      s = nextEn;
      continue;
    }
    const nextHi = s.replace(OPTIONAL_FILLER_SUFFIX_HI_RE, '').trim();
    if (nextHi && nextHi !== s && !/^(?:नो|नहीं)$/.test(nextHi)) {
      s = nextHi;
      continue;
    }
    break;
  }
  return s;
}

/**
 * Parses English + Hinglish + Hindi (Devanagari) spoken cricket scoring commands.
 * Direct no-prefix commands work out of the box ("Six", "Four", "Ek", "Chauka", "Chakka", "Wide", "Out"),
 * with homophone & Levenshtein phonetic auto-correct for misheard transcripts.
 */
export function parseVoiceCricketCommand(
  rawTranscript: string,
  options: VoiceParseOptions = {},
): VoiceCommand {
  let t = normalize(rawTranscript);
  if (!t) return { type: 'unknown', raw: rawTranscript };

  // Ultra-fast O(1) path for direct 1-word / 2-word commands (English + Hinglish + Devanagari)
  if (!options.requireWakeWord) {
    const exact = FAST_EXACT_COMMANDS[t];
    if (exact) return exact;
  }

  // Handle valid Hindi dot-ball phrases containing "nahi" / "नहीं" BEFORE negation guard
  if (VALID_DOT_HI_EN_RE.test(t)) {
    return { type: 'run', runs: 0, label: 'Dot Ball (0)' };
  }

  // 1) Strip optional wake-word prefix ("Gullycast six", "hey gullycast chauka", etc.)
  const wakeEn = OPTIONAL_WAKE_RE.exec(t);
  const wakeHi = !wakeEn ? OPTIONAL_WAKE_HI_RE.exec(t) : null;
  if (wakeEn || wakeHi) {
    t = t.slice((wakeEn?.[0] || wakeHi?.[0] || '').length).trim();
    if (!t) return { type: 'unknown', raw: rawTranscript, reason: 'empty_after_wake' };
    const afterWakeExact = FAST_EXACT_COMMANDS[t];
    if (afterWakeExact) return afterWakeExact;
  } else if (options.requireWakeWord) {
    const words = t.split(' ').filter(Boolean);
    const isShortUndo =
      (UNDO_EN_RE.test(t) || UNDO_HI_RE.test(t)) && words.length <= 2;
    if (!isShortUndo) {
      return { type: 'unknown', raw: rawTranscript, reason: 'no_wake_word' };
    }
  }

  // Guard negations / questions / chants BEFORE stripping fillers like "ek" or trailing words
  const preWords = t.split(' ').filter(Boolean);
  if ((UNDO_EN_RE.test(t) || UNDO_HI_RE.test(t)) && preWords.length <= 3) {
    return { type: 'undo', label: 'Undo last ball' };
  }
  if (QUESTION_EN_RE.test(t) || QUESTION_HI_RE.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'question_ignored' };
  }
  if (preWords.length > 5) {
    return { type: 'unknown', raw: rawTranscript, reason: 'too_long' };
  }
  if (CHANT_RE.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'chant_ignored' };
  }
  if (/\b(no wicket)\b/.test(t) || /नो\s*विकेट/.test(t) || hasNegationOutsideNoBall(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'negated' };
  }

  // 2) Handle explicit "ek chauka" / "ek chakka" / "एक चौका" / "एक छक्का" cleanly before filler strip
  const stripped = stripFillers(t);
  if (stripped && !options.requireWakeWord) {
    const postFillerExact = FAST_EXACT_COMMANDS[stripped];
    if (postFillerExact) return postFillerExact;
  }
  const active = stripped || t;
  const words = active.split(' ').filter(Boolean);
  const isShort = words.length <= 2;

  // 3) Skip batter / bowler prompt hands-free
  if (SKIP_EN_RE.test(t) || SKIP_HI_RE.test(t)) {
    return { type: 'skip_prompt', label: 'Skip prompt' };
  }

  // 4) Swap strike
  if (SWAP_EN_RE.test(t) || SWAP_HI_RE.test(t)) {
    return { type: 'swap_strike', label: 'Swap strike' };
  }

  // 5) Extras — Wide (supports "wide", "wide plus 2", "wide 4", "wide stumped", "wide run out", "वाइड 2")
  if (WIDE_EN_RE.test(t) || WIDE_HI_RE.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t.replace(WIDE_CLEAN_RE, ' ').trim();
    const hasPlus = /\bplus\b|\+|प्लस/.test(t);
    let extraRuns = 0;
    const n = parseSmallNumber(cleaned, false, cleaned.split(' ').filter(Boolean).length <= 1);
    if (n !== null && n > 0) {
      if (n === 1 && !hasPlus) extraRuns = 0;
      else extraRuns = Math.min(4, n);
    }
    return {
      type: 'wide',
      extraRuns,
      dismissal,
      label: dismissal
        ? `Wide + ${dismissal === 'run_out' ? 'Run Out' : 'Stumped'}`
        : extraRuns > 0
        ? `Wide +${extraRuns}`
        : 'Wide ball',
    };
  }

  // 6) Extras — No Ball (supports "no ball", "no ball 4", "no ball six", "नो बॉल चौका", "no ball run out")
  if (NOBALL_EN_RE.test(t) || NOBALL_HI_RE.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t.replace(NOBALL_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, true, cleaned.split(' ').filter(Boolean).length <= 1);
    const batRuns = n !== null && n > 0 ? Math.min(6, n) : 0;
    return {
      type: 'noball',
      batRuns,
      dismissal: dismissal === 'run_out' || dismissal === 'hit_wicket' ? dismissal : undefined,
      label: dismissal === 'run_out'
        ? 'No Ball + Run Out'
        : batRuns > 0
        ? `No Ball +${batRuns}`
        : 'No Ball',
    };
  }

  // 7) Extras — Leg Bye (must come before Bye)
  if (LEGBYE_EN_RE.test(t) || LEGBYE_HI_RE.test(t)) {
    const cleaned = t.replace(LEGBYE_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, false, true);
    const extraRuns = n !== null && n > 0 ? Math.min(4, n) : 1;
    return { type: 'legbye', extraRuns, label: `Leg Bye ${extraRuns}` };
  }

  // 8) Extras — Bye
  if (BYE_EN_RE.test(t) || BYE_HI_RE.test(t)) {
    const cleaned = t.replace(BYE_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, false, true);
    const extraRuns = n !== null && n > 0 ? Math.min(4, n) : 1;
    return { type: 'bye', extraRuns, label: `Bye ${extraRuns}` };
  }

  // 9) Wickets — specific dismissal modes first (all open WicketModal by default in VoiceScorerPanel)
  if (/(?:^|\s)(?:run out|runout|run-out)(?=\s|$)/.test(t) || /रन\s*आउट|रनआउट/.test(t)) {
    return { type: 'wicket', kind: 'run_out', label: 'Run Out' };
  }
  if (/(?:^|\s)(?:stumped|stump out|stumping|stump)(?=\s|$)/.test(t) || /स्टंप|स्टम्प/.test(t)) {
    return { type: 'wicket', kind: 'stumped', label: 'Stumped' };
  }
  if (/(?:^|\s)(?:bowled|clean bowled|bold|bould|bauld)(?=\s|$)/.test(t) || /बोल्ड/.test(t)) {
    return { type: 'wicket', kind: 'bowled', label: 'Bowled' };
  }
  if (/(?:^|\s)(?:lbw|leg before)(?=\s|$)/.test(t) || /एलबीडब्ल्यू|एलबीडब्लू/.test(t)) {
    return { type: 'wicket', kind: 'lbw', label: 'LBW' };
  }
  if (/(?:^|\s)(?:hit wicket)(?=\s|$)/.test(t) || /हिट\s*विकेट/.test(t)) {
    return { type: 'wicket', kind: 'hit_wicket', label: 'Hit Wicket' };
  }
  if (/(?:^|\s)(?:retired hurt|retire hurt)(?=\s|$)/.test(t) || /रिटायर्ड\s*हर्ट/.test(t)) {
    return { type: 'wicket', kind: 'retired_hurt', label: 'Retired Hurt' };
  }
  if (
    /(?:^|\s)(?:catch out|caught|catch|katch|wicket|viket|vicket|wiket|out|gone|howzat|aaut|aut|ought|owt)(?=\s|$)/.test(t) ||
    /कैच|विकेट|आउट/.test(t)
  ) {
    const isCatch = /(?:^|\s)(?:catch|caught|katch)(?=\s|$)/.test(t) || /कैच/.test(t);
    return { type: 'wicket', kind: 'caught', label: isCatch ? 'Catch Out' : 'Wicket (Out)' };
  }

  // 10) Dot ball / No run
  if (NUM_0_EN_RE.test(t) || NUM_0_HI_RE.test(t) || NUM_0_EN_RE.test(active) || NUM_0_HI_RE.test(active)) {
    return { type: 'run', runs: 0, label: 'Dot Ball (0)' };
  }

  // 11) Scoring shots (check 6 & 4 BEFORE 1 so "ek chakka" -> 6, "ek chauka" -> 4!)
  if (
    NUM_6_EN_RE.test(t) ||
    NUM_6_HI_RE.test(t) ||
    NUM_6_EN_RE.test(active) ||
    NUM_6_HI_RE.test(active) ||
    (isShort && (NUM_6_HOMO_RE.test(active) || NUM_6_HOMO_RE.test(t)))
  ) {
    const autoCorrected = isShort && !NUM_6_EN_RE.test(active) && !NUM_6_HI_RE.test(active);
    return { type: 'run', runs: 6, label: 'SIX! (6)', ...(autoCorrected ? { autoCorrected: true } : {}) };
  }
  if (
    NUM_4_EN_RE.test(t) ||
    NUM_4_HI_RE.test(t) ||
    NUM_4_EN_RE.test(active) ||
    NUM_4_HI_RE.test(active) ||
    (isShort && (NUM_4_HOMO_RE.test(active) || NUM_4_HOMO_RE.test(t)))
  ) {
    const autoCorrected = isShort && !NUM_4_EN_RE.test(active) && !NUM_4_HI_RE.test(active);
    return { type: 'run', runs: 4, label: 'FOUR! (4)', ...(autoCorrected ? { autoCorrected: true } : {}) };
  }
  if (NUM_3_EN_RE.test(t) || NUM_3_HI_RE.test(t) || NUM_3_EN_RE.test(active) || NUM_3_HI_RE.test(active) || (isShort && /^(?:free|tree)$/.test(active))) {
    return { type: 'run', runs: 3, label: '3 Runs' };
  }
  if (NUM_2_EN_RE.test(t) || NUM_2_HI_RE.test(t) || NUM_2_EN_RE.test(active) || NUM_2_HI_RE.test(active) || (isShort && /^(?:to|too|tu)$/.test(active))) {
    return { type: 'run', runs: 2, label: '2 Runs' };
  }
  if (NUM_1_EN_RE.test(t) || NUM_1_HI_RE.test(t) || NUM_1_EN_RE.test(active) || NUM_1_HI_RE.test(active) || (isShort && active === 'won')) {
    return { type: 'run', runs: 1, label: '1 Run' };
  }

  // 12) Conservative phonetic + Levenshtein fuzzy auto-correction for misheard transcripts
  const fuzzy = fuzzyAutoCorrect(active) ?? (active !== t ? fuzzyAutoCorrect(t) : null);
  if (fuzzy) {
    return fuzzy;
  }

  return { type: 'unknown', raw: rawTranscript };
}

/**
 * Inspects up to N SpeechRecognition alternatives so en-IN / hi-IN homophones
 * (e.g. "sick" -> "six", "choka" -> "chauka") resolve cleanly while honoring safety rejections.
 */
export function pickBestVoiceAlternative(
  alternatives: SttAlternative[],
  options: VoiceParseOptions = {},
): { transcript: string; confidence?: number; cmd: VoiceCommand } {
  if (!alternatives.length) {
    return { transcript: '', cmd: { type: 'unknown', raw: '' } };
  }

  const primary = alternatives[0];
  const primaryCmd = parseVoiceCricketCommand(primary.transcript, options);
  // Prefer an exact (non-auto-corrected) primary match immediately
  if (primaryCmd.type !== 'unknown' && !primaryCmd.autoCorrected) {
    return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
  }

  // Never bypass an explicit safety rejection via lower alternatives
  if (
    primaryCmd.type === 'unknown' &&
    (primaryCmd.reason === 'negated' ||
      primaryCmd.reason === 'question_ignored' ||
      primaryCmd.reason === 'chant_ignored')
  ) {
    return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
  }

  // If primary only auto-corrected, still check if a secondary alternative is an EXACT cricket command
  let fallbackAuto: { transcript: string; confidence?: number; cmd: VoiceCommand } | null =
    primaryCmd.type !== 'unknown'
      ? { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd }
      : null;

  for (let i = 1; i < alternatives.length; i++) {
    const alt = alternatives[i];
    const cmd = parseVoiceCricketCommand(alt.transcript, options);
    if (cmd.type !== 'unknown' && !cmd.autoCorrected) {
      return {
        transcript: alt.transcript,
        confidence: alt.confidence ?? primary.confidence,
        cmd,
      };
    }
    if (cmd.type !== 'unknown' && !fallbackAuto) {
      fallbackAuto = {
        transcript: alt.transcript,
        confidence: alt.confidence ?? primary.confidence,
        cmd,
      };
    }
  }

  if (fallbackAuto) return fallbackAuto;
  return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
}

let sharedToneCtx: AudioContext | null = null;

function getToneAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedToneCtx || sharedToneCtx.state === 'closed') {
    sharedToneCtx = new AudioCtx();
  }
  if (sharedToneCtx.state === 'suspended') {
    void sharedToneCtx.resume().catch(() => {});
  }
  return sharedToneCtx;
}

/** Plays crisp zero-dependency confirmation chimes using a single reused AudioContext. */
export function playVoiceTone(kind: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn') {
  try {
    const ctx = getToneAudioContext();
    if (!ctx) return;

    const playBeep = (freq: number, start: number, dur: number, vol = 0.14, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
      gain.gain.setValueAtTime(vol, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + dur);
    };

    if (kind === 'ok') {
      playBeep(720, 0, 0.09, 0.11);
    } else if (kind === 'boundary') {
      playBeep(660, 0, 0.08, 0.13);
      playBeep(880, 0.09, 0.14, 0.15);
    } else if (kind === 'wicket') {
      playBeep(440, 0, 0.12, 0.16, 'triangle');
      playBeep(280, 0.13, 0.22, 0.18, 'triangle');
    } else if (kind === 'undo') {
      playBeep(520, 0, 0.08, 0.12);
      playBeep(390, 0.09, 0.1, 0.12);
    } else {
      playBeep(240, 0, 0.16, 0.09, 'square');
    }
  } catch {
    // Audio playback blocked or unavailable
  }
}

/** Short spoken earbud confirmation via browser speechSynthesis (₹0, offline). */
export function speakVoiceFeedback(text: string, lang: 'en-IN' | 'hi-IN', onSpeakEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onSpeakEnd?.();
    return;
  }
  let finished = false;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    onSpeakEnd?.();
  };

  try {
    // Hard safety cap so mobile browsers that drop onend never lock the echo guard
    safetyTimer = setTimeout(finish, 1600);
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.25;
    u.volume = 1;
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
  } catch {
    finish();
  }
}

export interface PlayerMatchResult {
  name: string;
  score: number;
  fuzzy: boolean;
  matchedText: string;
}

/** Phonetic normalizer tuned for Indian player names misheard by SpeechRecognition (e.g. Hrutik/Ritik). */
export function foldIndianName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/^hr(?=[aeiouy])/, 'r')
    .replace(/^rh/, 'r')
    .replace(/^ksh/, 's')
    .replace(/^gn/, 'n')
    .replace(/^kn/, 'n')
    .replace(/chh?/g, '\u0001')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/jh/g, 'j')
    .replace(/sh/g, 's')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/\u0001/g, 'ch')
    .replace(/ee|ea|ie|ey|ei/g, 'i')
    .replace(/oo|ou|au/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ai|ay/g, 'e')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

/** Consonant-only skeleton for catching vowel swaps like Hrutik <-> Ritik or Saurabh <-> Sorabh. */
export function consonantSkeleton(raw: string): string {
  return foldIndianName(raw)
    .replace(/[aeiou]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function pairSimilarity(a: string, b: string): { score: number; dist: number; exact: boolean; skeletonMatch: boolean } {
  const aRaw = a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const bRaw = b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!aRaw || !bRaw) return { score: 0, dist: 99, exact: false, skeletonMatch: false };
  if (aRaw === bRaw) return { score: 1, dist: 0, exact: true, skeletonMatch: true };

  // Avoid false fuzzy matches for tiny 1-2 char names like "Om"
  const minLen = Math.min(aRaw.length, bRaw.length);
  const maxLen = Math.max(aRaw.length, bRaw.length);
  if (minLen < 3) return { score: 0, dist: levenshtein(aRaw, bRaw), exact: false, skeletonMatch: false };

  const rawDist = levenshtein(aRaw, bRaw);
  const rawSim = 1 - rawDist / maxLen;

  const aFold = foldIndianName(aRaw);
  const bFold = foldIndianName(bRaw);
  const foldMax = Math.max(aFold.length, bFold.length, 1);
  const foldDist = levenshtein(aFold, bFold);
  const foldSim = aFold === bFold ? 1 : 1 - foldDist / foldMax;

  if (aFold && aFold === bFold) {
    return { score: 0.92, dist: rawDist, exact: false, skeletonMatch: true };
  }

  const aSkel = consonantSkeleton(aRaw);
  const bSkel = consonantSkeleton(bRaw);
  const skelExact = aSkel.length >= 3 && aSkel === bSkel;
  if (skelExact && Math.max(rawSim, foldSim) >= 0.55) {
    const score = Math.min(0.91, 0.84 + Math.max(rawSim, foldSim) * 0.07);
    return { score, dist: Math.min(rawDist, foldDist), exact: false, skeletonMatch: true };
  }

  const skelMax = Math.max(aSkel.length, bSkel.length, 1);
  const skelSim = aSkel.length >= 3 && bSkel.length >= 3 ? 1 - levenshtein(aSkel, bSkel) / skelMax : 0;
  const bestSim = Math.max(rawSim, foldSim, skelSim * 0.92);
  return {
    score: bestSim,
    dist: Math.min(rawDist, foldDist),
    exact: false,
    skeletonMatch: skelExact,
  };
}

/**
 * Finds the closest matching player name from the roster across one or more STT alternatives.
 * Prefers exact matches, then phonetic/consonant-skeleton matches (e.g. "ritik" -> "Hrutik"),
 * then highest fuzzy similarity above a conservative length-aware threshold.
 */
export function findBestMatchingPlayer(
  input: string | SttAlternative[],
  names: string[],
): PlayerMatchResult | null {
  if (!names || names.length === 0) return null;
  const altList: SttAlternative[] =
    typeof input === 'string'
      ? [{ transcript: input, confidence: 1 }]
      : input;

  interface CandidateMatch {
    name: string;
    score: number;
    dist: number;
    skeletonMatch: boolean;
    altIdx: number;
    exact: boolean;
    matchedText: string;
  }

  let best: CandidateMatch | null = null;

  const isBetter = (cand: CandidateMatch, cur: CandidateMatch): boolean => {
    const scoreDiff = cand.score - cur.score;
    if (scoreDiff > 0.015) return true;
    if (Math.abs(scoreDiff) > 0.015) return false;
    if (cand.skeletonMatch !== cur.skeletonMatch) return cand.skeletonMatch;
    if (cand.dist !== cur.dist) return cand.dist < cur.dist;
    return cand.altIdx < cur.altIdx;
  };

  const consider = (
    name: string,
    candText: string,
    altIdx: number,
    res: { score: number; dist: number; exact: boolean; skeletonMatch: boolean },
    tokenLen: number,
  ) => {
    const threshold = res.exact ? 0.9 : tokenLen <= 3 ? 0.67 : 0.56;
    if (res.score < threshold) return;
    const cand: CandidateMatch = {
      name,
      score: res.score,
      dist: res.dist,
      skeletonMatch: res.skeletonMatch,
      altIdx,
      exact: res.exact,
      matchedText: candText,
    };
    if (best === null || isBetter(cand, best)) {
      best = cand;
    }
  };

  for (let altIdx = 0; altIdx < altList.length; altIdx++) {
    const rawAlt = (altList[altIdx]?.transcript || '').trim();
    const clean = rawAlt.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) continue;

    const words = clean.split(' ').filter((w) => w.length >= 2);
    const bigrams: string[] = [];
    for (let i = 0; i < words.length - 1; i++) {
      bigrams.push(`${words[i]}${words[i + 1]}`);
    }
    const candTokens: Array<{ norm: string; display: string }> = [
      { norm: clean.replace(/\s+/g, ''), display: rawAlt },
      ...bigrams.map((bg) => ({ norm: bg, display: bg })),
      ...words.map((w) => ({ norm: w, display: w })),
    ];

    for (const name of names) {
      const nameClean = name.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!nameClean) continue;
      // Direct full-name or substring hit
      if (clean === nameClean || (nameClean.length >= 3 && clean.includes(nameClean))) {
        consider(name, nameClean, altIdx, { score: 1, dist: 0, exact: true, skeletonMatch: true }, nameClean.length);
        continue;
      }
      const nameParts = nameClean.split(' ').filter((p) => p.length >= 2);
      const nameCompact = nameClean.replace(/\s+/g, '');

      for (const ct of candTokens) {
        // Exact word hit
        if (nameParts.some((p) => p === ct.norm)) {
          consider(name, ct.display, altIdx, { score: 0.95, dist: 0, exact: true, skeletonMatch: true }, ct.norm.length);
          continue;
        }
        // Full compact name similarity
        const fullRes = pairSimilarity(ct.norm, nameCompact);
        consider(name, ct.display, altIdx, fullRes, Math.min(ct.norm.length, nameCompact.length));
        // Individual part similarity (e.g. "ritik" -> "Hrutik Sharma")
        for (const part of nameParts) {
          const partRes = pairSimilarity(ct.norm, part);
          consider(name, ct.display, altIdx, partRes, Math.min(ct.norm.length, part.length));
        }
      }
    }
  }

  const finalHit = best as CandidateMatch | null;
  if (!finalHit) return null;
  return {
    name: finalHit.name,
    score: Number(finalHit.score.toFixed(3)),
    fuzzy: !finalHit.exact,
    matchedText: finalHit.matchedText,
  };
}

