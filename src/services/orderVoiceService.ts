import { Order, OrderStatus } from '../types';
import { storage } from './storageService';
import { voiceBiometrics } from './voiceBiometricsService';
import { receptionistBackend } from './receptionistBackendService';

export type OrderVoiceIntent =
  | 'accept_order'
  | 'reject_order'
  | 'start_preparing'
  | 'ready_for_handover'
  | 'waiting_for_partner'
  | 'assign_partner'
  | 'handover_shipped'
  | 'handover_to_customer'
  | 'switch_tab'
  | 'control_pause'
  | 'control_stop'
  | 'unknown';

export interface ParsedOrderVoiceCommand {
  intent: OrderVoiceIntent;
  intentSequence: OrderVoiceIntent[];
  confidence: number;
  prepMinutes?: number;
  rejectReason?: string;
  partnerNameHint?: string;
  targetTab?: 'new' | 'active' | 'completed';
  rawText: string;
  normalizedText: string;
}

export interface OrderResolutionResult {
  order: Order | null;
  matchedBy:
    | 'order_number'
    | 'product_item'
    | 'customer_name'
    | 'order_detail'
    | 'ordinal'
    | 'focused_order'
    | 'context_stage'
    | 'none';
}

export interface OrderVoiceExecutionResult {
  success: boolean;
  intent: OrderVoiceIntent;
  intentSequence: OrderVoiceIntent[];
  order: Order | null;
  matchedBy: OrderResolutionResult['matchedBy'];
  actionSummary: string;
  spokenConfirmation: string;
  recommendedTab?: 'new' | 'active' | 'completed';
  controlAction?: 'pause' | 'stop' | 'switch_tab';
  blockedReason?: string;
}

const DIGIT_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  o: '0',
  one: '1',
  two: '2',
  to: '2',
  too: '2',
  three: '3',
  four: '4',
  for: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

const TENS_WORDS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/**
 * Normalizes common speech-to-text misrecognitions and spoken numbers
 * so natural shopkeeper phrasing across accents matches accurately.
 */
export function normalizeVoiceTranscript(text: string): string {
  let s = text.toLowerCase().trim();

  // Fix frequent Web Speech API phonetic confusions in Indian English / mixed speech
  s = s
    .replace(/\b(?:except|accent|access)\s+(?:this\s+|the\s+)?order\b/g, 'accept this order')
    .replace(/\b(?:i\s+accept|let'?s\s+accept)\b/g, 'accept')
    .replace(/\b(?:start|begin|done|finish|finished|complete|completed)\s+(?:backing|parking|pecking)\b/g, (m) =>
      m.replace(/backing|parking|pecking/, 'packing')
    )
    .replace(/\b(?:backing|parking|pecking)\s+(?:completed|complete|done|finished|started)\b/g, (m) =>
      m.replace(/backing|parking|pecking/, 'packing')
    )
    .replace(/\bhand\s*over\b/g, 'handover')
    .replace(/\bhanded\s+over\b/g, 'handover')
    .replace(/\b(?:and|end)\s+over\s+to\b/g, 'handover to')
    .replace(/\bi\s*m\s*p\b/g, 'imp')
    .replace(/\bhashtag\s*/g, '#');

  // Collapse spaced digits like "9 2 5" -> "925"
  s = s.replace(/\b(\d)\s+(\d)\s+(\d)(?:\s+(\d))?\b/g, (_m, a, b, c, d) => `${a}${b}${c}${d || ''}`);

  // Convert spoken 3-digit sequences like "nine two five" or "nine twenty five"
  const tokens = s.split(/\s+/);
  const rebuilt: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t1 = tokens[i].replace(/[^a-z0-9]/g, '');
    const t2 = tokens[i + 1]?.replace(/[^a-z0-9]/g, '') || '';
    const t3 = tokens[i + 2]?.replace(/[^a-z0-9]/g, '') || '';

    // e.g. "nine two five" -> "925"
    if (
      DIGIT_WORDS[t1] &&
      DIGIT_WORDS[t2] &&
      DIGIT_WORDS[t3] &&
      t1 !== 'to' &&
      t1 !== 'for' &&
      t2 !== 'to' &&
      t2 !== 'for'
    ) {
      rebuilt.push(`${DIGIT_WORDS[t1]}${DIGIT_WORDS[t2]}${DIGIT_WORDS[t3]}`);
      i += 3;
      continue;
    }

    // e.g. "nine twenty five" -> "925"
    if (DIGIT_WORDS[t1] && TENS_WORDS[t2] !== undefined && TENS_WORDS[t2] >= 20 && DIGIT_WORDS[t3]) {
      const twoDigit = TENS_WORDS[t2] + Number(DIGIT_WORDS[t3]);
      rebuilt.push(`${DIGIT_WORDS[t1]}${twoDigit}`);
      i += 3;
      continue;
    }

    // e.g. "nine twenty" -> "920"
    if (DIGIT_WORDS[t1] && TENS_WORDS[t2] !== undefined && t1 !== 'to' && t1 !== 'for') {
      rebuilt.push(`${DIGIT_WORDS[t1]}${TENS_WORDS[t2]}`);
      i += 2;
      continue;
    }

    rebuilt.push(tokens[i]);
    i += 1;
  }

  return rebuilt.join(' ');
}

function findEarliestPatternIndex(text: string, patterns: Array<string | RegExp>): number {
  let best = -1;
  for (const pat of patterns) {
    let idx = -1;
    if (typeof pat === 'string') {
      idx = text.indexOf(pat);
    } else {
      const match = pat.exec(text);
      if (match) idx = match.index;
    }
    if (idx !== -1 && (best === -1 || idx < best)) {
      best = idx;
    }
  }
  return best;
}

function extractPrepMinutes(text: string): number | undefined {
  const numMatch = text.match(/(\d+)\s*(?:min|mins|minute|minutes|నిమిష|मिनट)/i);
  if (numMatch) {
    return Math.min(60, Math.max(1, parseInt(numMatch[1], 10)));
  }

  const wordMap: Array<[RegExp, number]> = [
    [/\b(?:two|rendu|do)\s*(?:min|mins|minute|minutes)\b/i, 2],
    [/\b(?:three|moodu|teen)\s*(?:min|mins|minute|minutes)\b/i, 3],
    [/\b(?:five|aidu|paanch)\s*(?:min|mins|minute|minutes)?\b/i, 5],
    [/\b(?:ten|padi|das)\s*(?:min|mins|minute|minutes)?\b/i, 10],
    [/\b(?:fifteen|padihenu|pandrah)\s*(?:min|mins|minute|minutes)?\b/i, 15],
    [/\b(?:twenty|iravai|bees)\s*(?:min|mins|minute|minutes)?\b/i, 20],
    [/\b(?:thirty|muppai|tees)\s*(?:min|mins|minute|minutes)?\b/i, 30],
  ];

  for (const [regex, mins] of wordMap) {
    if (regex.test(text) && /\b(?:min|mins|minute|minutes|pack|prepar)\b/i.test(text)) {
      return mins;
    }
  }
  return undefined;
}

function extractRejectReason(text: string): string | undefined {
  if (/\b(?:out of stock|no stock|stock finished|not available|unavailable|stock ledu|khatam)\b/i.test(text)) {
    return 'Out of stock items';
  }
  if (/\b(?:closed|shop closed|closing|busy|too busy)\b/i.test(text)) {
    return 'Store temporarily closed / busy';
  }
  if (/\b(?:no delivery|no driver|no partner|partner unavailable)\b/i.test(text)) {
    return 'Delivery partner unavailable';
  }
  if (/\b(?:customer cancel|customer asked)\b/i.test(text)) {
    return 'Customer requested cancellation';
  }
  return undefined;
}

/**
 * Parses a natural spoken utterance into one or more ordered shopkeeper intents.
 */
export function parseOrderVoiceCommand(rawText: string): ParsedOrderVoiceCommand {
  const normalizedText = normalizeVoiceTranscript(rawText);

  // Voice session controls (pause / stop)
  if (
    /\b(?:pause\s+(?:voice|mic|microphone|listening|session)|mute\s+(?:mic|microphone)|pause\s+voice\s+control)\b/i.test(
      normalizedText
    )
  ) {
    return {
      intent: 'control_pause',
      intentSequence: ['control_pause'],
      confidence: 0.96,
      rawText,
      normalizedText,
    };
  }

  if (
    /\b(?:stop\s+(?:voice|mic|microphone|listening|session)|turn\s+off\s+voice|stop\s+voice\s+control|close\s+voice\s+control)\b/i.test(
      normalizedText
    )
  ) {
    return {
      intent: 'control_stop',
      intentSequence: ['control_stop'],
      confidence: 0.96,
      rawText,
      normalizedText,
    };
  }

  // Tab navigation commands (only when not paired with an action verb)
  const tabMatch = normalizedText.match(
    /\b(?:show|open|go\s+to|switch\s+to|view)\s+(?:the\s+)?(new|active|completed|archive)\s*(?:orders?)?\b/i
  );
  if (tabMatch) {
    const tabWord = tabMatch[1].toLowerCase();
    const targetTab = tabWord === 'new' ? 'new' : tabWord === 'active' ? 'active' : 'completed';
    return {
      intent: 'switch_tab',
      intentSequence: ['switch_tab'],
      confidence: 0.92,
      targetTab,
      rawText,
      normalizedText,
    };
  }

  // Build ordered stage hits carefully so completion phrases never collide with "start packing"
  const stageHits: Array<{ pos: number; intent: OrderVoiceIntent }> = [];

  // Mask completion phrases before checking "start packing" so "packing completed" doesn't match "packing"
  const completionPatterns: Array<string | RegExp> = [
    /\bpacking\s+(?:is\s+)?(?:completed|complete|done|finished|over)\b/,
    /\b(?:completed|complete|finished|done)\s+(?:with\s+)?packing\b/,
    /\b(?:order|items?)\s+(?:is\s+|are\s+)?(?:packed|ready)\b/,
    /\bmark\s+(?:as\s+)?(?:packed|ready)\b/,
    /\bready\s+(?:for\s+(?:pickup|handover|delivery))\b/,
    /\bpacking\s+ho\s+gayi\b/,
    /\bpack\s+(?:ho\s+gaya|ayipoyindi|aipoindi|chesina|cheshna|chesesa)\b/,
    /\bready\s+(?:undi|ga\s+undi|hai)\b/,
    'ప్యాకింగ్ అయిపోయింది',
    'ప్యాక్ చేసేశాను',
    'ఆర్డర్ రెడీ',
    'पैकिंग हो गई',
    'पैक हो गया',
    'तैयार है',
  ];
  const readyPos = findEarliestPatternIndex(normalizedText, completionPatterns);
  if (readyPos !== -1) {
    stageHits.push({ pos: readyPos, intent: 'ready_for_handover' });
  }

  // Strip matched completion phrase from copy used to check "start packing"
  let textForStartPacking = normalizedText;
  for (const pat of completionPatterns) {
    textForStartPacking =
      typeof pat === 'string'
        ? textForStartPacking.split(pat).join(' ')
        : textForStartPacking.replace(new RegExp(pat.source, 'g'), ' ');
  }

  const rejectPos = findEarliestPatternIndex(normalizedText, [
    /\breject(?:\s+this|\s+the|\s+that)?\s*(?:order)?\b/,
    /\bdecline(?:\s+this|\s+the|\s+that)?\s*(?:order)?\b/,
    /\bcancel(?:\s+this|\s+the|\s+that)?\s*(?:order)?\b/,
    /\brefuse(?:\s+this|\s+the|\s+that)?\s*(?:order)?\b/,
    /\b(?:don'?t|do\s+not|can'?t|cannot|won'?t)\s+accept\b/,
    /\b(?:out\s+of\s+stock|no\s+stock|not\s+available|items?\s+unavailable)\b/,
    /\breject\s+(?:karo|chey|cheyi)\b/,
    /\bcancel\s+(?:karo|chey|cheyi)\b/,
    'రద్దు',
    'వద్దు',
    'रद्द',
    'कैंसिल',
  ]);
  if (rejectPos !== -1) {
    stageHits.push({ pos: rejectPos, intent: 'reject_order' });
  }

  // Only match accept if NOT negated ("don't accept")
  const textForAccept = normalizedText
    .replace(/\b(?:don'?t|do\s+not|can'?t|cannot|won'?t|not)\s+accept\b/g, ' ')
    .replace(/\breject\b/g, ' ');
  const acceptPos = findEarliestPatternIndex(textForAccept, [
    /\baccept(?:\s+this|\s+the|\s+that|\s+it)?(?:\s+order)?\b/,
    /\bconfirm(?:\s+this|\s+the|\s+that|\s+it)?\s+order\b/,
    /\bapprove(?:\s+this|\s+the|\s+that|\s+it)?\s+order\b/,
    /\btake(?:\s+this|\s+the|\s+that)?\s+order\b/,
    /\b(?:yes|ok|okay|sure),?\s*(?:accept|confirm|take\s+it)\b/,
    /\bitems?\s+(?:are\s+)?(?:available|in\s+stock)\b/,
    /\baccept\s+(?:karo|kardo|chey|cheyi)\b/,
    'యాక్సెప్ట్',
    'అంగీకరించ',
    'स्वीकार',
    'एक्सेप्ट',
  ]);
  if (acceptPos !== -1) {
    stageHits.push({ pos: acceptPos, intent: 'accept_order' });
  }

  const startPackPos = findEarliestPatternIndex(textForStartPacking, [
    /\b(?:start|begin|initiate|commence)\s+(?:the\s+)?(?:packing|preparing|preparation)\b/,
    /\bpacking\s+started\b/,
    /\b(?:i\s+am|i'm|we\s+are|started|starting)\s+(?:to\s+)?pack(?:ing)?\b/,
    /\bpack\s+(?:this|the|that|it)\s*(?:order)?\b/,
    /\b(?:minutes?|mins?)\s+(?:for\s+)?packing\b/,
    /\bpacking\s+(?:for\s+)?\d+\s*(?:min|mins|minute|minutes)\b/,
    /\bpack\s+(?:chestunna|chestha|chestanu|kar\s+raha)\b/,
    /\bpacking\s+(?:shuru|start)\b/,
    'ప్యాకింగ్ మొదలు',
    'ప్యాక్ చేస్తున్నా',
    'पैकिंग शुरू',
    'पैक कर रहा',
  ]);
  if (startPackPos !== -1) {
    stageHits.push({ pos: startPackPos, intent: 'start_preparing' });
  } else if (
    readyPos === -1 &&
    /\b(?:start\s+prep|preparing\s+order|packing\s+now)\b/i.test(textForStartPacking)
  ) {
    stageHits.push({ pos: 0, intent: 'start_preparing' });
  }

  const waitingPos = findEarliestPatternIndex(normalizedText, [
    /\bwaiting\s+(?:for\s+)?(?:the\s+|a\s+)?(?:delivery\s+)?(?:partner|rider|driver|boy)\b/,
    /\bwait\s+(?:for\s+)?(?:the\s+|a\s+)?(?:delivery\s+)?(?:partner|rider|driver|boy)\b/,
    /\bwaiting\s+for\s+delivery\b/,
    /\bready\s+for\s+delivery\s+partner\b/,
    /\bdelivery\s+partner\s+(?:kosam|ka\s+wait|waiting)\b/,
    'డెలివరీ పార్టనర్ కోసం',
    'डिलीवरी पार्टनर का इंतजार',
  ]);
  if (waitingPos !== -1) {
    stageHits.push({ pos: waitingPos, intent: 'waiting_for_partner' });
  }

  const handoverCustomerPos = findEarliestPatternIndex(normalizedText, [
    /\b(?:handover|handed|hand|give|given|deliver|delivered)\s+(?:over\s+)?(?:to\s+)?(?:the\s+)?customer\b/,
    /\bcustomer\s+(?:picked\s+up|received|took|collected)\b/,
    /\b(?:complete|completed|finalize|archive)\s+(?:this\s+|the\s+)?order\b/,
    /\bmark\s+(?:as\s+)?(?:delivered|completed)\b/,
    /\bcustomer\s+(?:ki\s+ichesanu|ki\s+ichanu|ko\s+de\s+diya)\b/,
    'కస్టమర్ కి ఇచ్చేశాను',
    'గ్రాహకుడికి ఇచ్చాము',
    'ग्राहक को दे दिया',
  ]);
  if (handoverCustomerPos !== -1) {
    stageHits.push({ pos: handoverCustomerPos, intent: 'handover_to_customer' });
  }

  const handoverPartnerPos =
    handoverCustomerPos === -1 && waitingPos === -1
      ? findEarliestPatternIndex(normalizedText, [
          /\b(?:handover|handed|give|given)\s+(?:over\s+)?(?:to\s+)?(?:the\s+)?(?:delivery\s+)?(?:partner|rider|driver|boy)\b/,
          /\b(?:partner|rider|driver)\s+(?:picked\s+up|took\s+the\s+order)\b/,
          /\bout\s+for\s+delivery\b/,
          /\bdispatched\b/,
        ])
      : -1;
  if (handoverPartnerPos !== -1) {
    stageHits.push({ pos: handoverPartnerPos, intent: 'handover_shipped' });
  }

  let partnerNameHint: string | undefined;
  for (const pName of ['rahul', 'vikram', 'sai kiran', 'anand']) {
    if (normalizedText.includes(pName)) {
      partnerNameHint = pName.charAt(0).toUpperCase() + pName.slice(1);
      break;
    }
  }
  const assignPos =
    waitingPos === -1 && handoverPartnerPos === -1
      ? findEarliestPatternIndex(normalizedText, [
          /\bassign\s+(?:delivery\s+)?(?:partner|driver|rider)\b/,
          /\bassign\s+(?:rahul|vikram|sai\s+kiran|anand)\b/,
        ])
      : -1;
  if (assignPos !== -1) {
    stageHits.push({ pos: assignPos, intent: 'assign_partner' });
  }

  stageHits.sort((a, b) => a.pos - b.pos);
  const intentSequence: OrderVoiceIntent[] = [];
  for (const hit of stageHits) {
    if (!intentSequence.includes(hit.intent)) {
      intentSequence.push(hit.intent);
    }
  }

  const intent: OrderVoiceIntent =
    intentSequence.length > 0 ? intentSequence[intentSequence.length - 1] : 'unknown';

  return {
    intent,
    intentSequence,
    confidence: intentSequence.length > 0 ? 0.9 : 0,
    prepMinutes: extractPrepMinutes(normalizedText),
    rejectReason: extractRejectReason(normalizedText),
    partnerNameHint,
    rawText,
    normalizedText,
  };
}

/**
 * Chooses the best SpeechRecognition alternative transcript that cleanly maps to an order command.
 */
export function selectBestAlternativeTranscript(
  alternatives: string[],
  orders: Order[],
  activeTab: 'new' | 'active' | 'completed',
  focusedOrderId?: string | null
): string {
  const cleaned = alternatives.map((a) => a.trim()).filter(Boolean);
  if (cleaned.length <= 1) return cleaned[0] || '';

  let bestText = cleaned[0];
  let bestScore = -1;

  for (const alt of cleaned) {
    const parsed = parseOrderVoiceCommand(alt);
    let score = 0;
    if (parsed.intent !== 'unknown') {
      score += parsed.intentSequence.length * 20 + 10;
      const res = identifyTargetOrder({
        normalizedText: parsed.normalizedText,
        intent: parsed.intentSequence[0] || parsed.intent,
        orders,
        activeTab,
        focusedOrderId,
      });
      if (res.matchedBy === 'order_number') score += 50;
      else if (res.matchedBy === 'product_item') score += 30;
      else if (res.matchedBy === 'customer_name') score += 20;
      else if (res.matchedBy === 'ordinal') score += 15;
    }
    if (score > bestScore) {
      bestScore = score;
      bestText = alt;
    }
  }

  return bestText;
}

function getStagePriority(status: OrderStatus, intent: OrderVoiceIntent): number {
  switch (intent) {
    case 'accept_order':
      return status === 'request_sent' ? 120 : 0;
    case 'reject_order':
      if (status === 'request_sent') return 120;
      if (status === 'shop_accepted') return 70;
      if (status === 'preparing') return 40;
      return 0;
    case 'start_preparing':
      if (status === 'shop_accepted') return 120;
      if (status === 'request_sent') return 85;
      return 0;
    case 'ready_for_handover':
      if (status === 'preparing') return 120;
      if (status === 'shop_accepted') return 80;
      if (status === 'request_sent') return 40;
      return 0;
    case 'waiting_for_partner':
      if (status === 'ready') return 120;
      if (status === 'preparing') return 90;
      if (status === 'shop_accepted') return 50;
      return 0;
    case 'assign_partner':
      if (status === 'waiting_for_partner') return 120;
      if (status === 'ready') return 110;
      if (status === 'preparing') return 70;
      return 0;
    case 'handover_shipped':
      if (status === 'partner_assigned') return 120;
      if (status === 'waiting_for_partner') return 105;
      if (status === 'ready') return 95;
      return 0;
    case 'handover_to_customer':
      if (status === 'waiting_for_partner') return 120;
      if (status === 'ready') return 120;
      if (status === 'partner_assigned') return 110;
      if (status === 'out_for_delivery') return 110;
      if (status === 'preparing') return 85;
      if (status === 'shop_accepted') return 65;
      return 0;
    default:
      return 0;
  }
}

const PRODUCT_HINT_ALIASES: Array<{ keywords: string[]; orderTerms: string[] }> = [
  { keywords: ['sunflower', 'oil'], orderTerms: ['oil', 'sunflower'] },
  { keywords: ['milk', 'toned', 'heritage'], orderTerms: ['milk', 'heritage'] },
  { keywords: ['rice', 'sona', 'masoori'], orderTerms: ['rice', 'sona'] },
  { keywords: ['soap', 'lifebuoy', 'lux'], orderTerms: ['soap', 'lifebuoy', 'lux'] },
  { keywords: ['salt', 'tata'], orderTerms: ['salt', 'tata'] },
  { keywords: ['tea', 'chai', 'red label'], orderTerms: ['tea', 'red label'] },
  { keywords: ['bulb', 'led', 'philips'], orderTerms: ['bulb', 'led'] },
  { keywords: ['tube', 'tubelight', 'light'], orderTerms: ['tube', 'light'] },
  { keywords: ['surf', 'detergent', 'washing'], orderTerms: ['surf', 'detergent'] },
  { keywords: ['biscuit', 'marie', 'britannia'], orderTerms: ['biscuit', 'marie'] },
];

/**
 * Identifies the exact target order using order number, item mentions, amount/address/type,
 * customer name, ordinal position, focused selection, active tab, and lifecycle stage.
 */
export function identifyTargetOrder(params: {
  normalizedText: string;
  intent: OrderVoiceIntent;
  orders: Order[];
  activeTab: 'new' | 'active' | 'completed';
  focusedOrderId?: string | null;
}): OrderResolutionResult {
  const { normalizedText, intent, orders, activeTab, focusedOrderId } = params;

  const candidateOrders = orders.filter(
    (o) => o.status !== 'completed' && o.status !== 'rejected' && o.status !== 'cancelled'
  );
  if (candidateOrders.length === 0) {
    return { order: null, matchedBy: 'none' };
  }

  // 1. Explicit order number digits (e.g. "925", "IMP-925", "#445")
  const digitMatches = normalizedText.match(/(?:#|imp[-\s]*)?(\d{3,5})\b/gi);
  if (digitMatches) {
    // Skip digits that are clearly prep minutes like "5 minutes" or rupee amounts preceded by "rs/rupees/₹"
    for (const rawMatch of digitMatches) {
      const digits = rawMatch.replace(/\D/g, '');
      if (!digits) continue;
      const numIdx = normalizedText.indexOf(rawMatch);
      const after = normalizedText.slice(numIdx + rawMatch.length, numIdx + rawMatch.length + 12);
      const before = normalizedText.slice(Math.max(0, numIdx - 10), numIdx);
      if (/^\s*(?:min|mins|minute|minutes)\b/i.test(after)) continue;
      if (/(?:₹|rs\.?|rupees?)\s*$/i.test(before) || /^\s*(?:rupees?|rs)\b/i.test(after)) continue;

      const byNum = candidateOrders.filter(
        (o) =>
          o.orderNumber.toLowerCase().endsWith(digits) ||
          o.orderNumber.toLowerCase().includes(digits) ||
          o.id.toLowerCase().includes(digits)
      );
      if (byNum.length > 0) {
        byNum.sort((a, b) => getStagePriority(b.status, intent) - getStagePriority(a.status, intent));
        return { order: byNum[0], matchedBy: 'order_number' };
      }
    }
  }

  // 2. Ordinal references ("first order", "second order", "third order", "last order")
  const tabFilteredForOrdinal =
    activeTab === 'new'
      ? candidateOrders.filter((o) => o.status === 'request_sent')
      : candidateOrders.filter((o) => o.status !== 'request_sent');
  const ordinalPool =
    tabFilteredForOrdinal.length > 0
      ? tabFilteredForOrdinal
      : candidateOrders.filter((o) => getStagePriority(o.status, intent) > 0);

  if (ordinalPool.length > 0) {
    if (/\b(?:first|1st|top|latest|newest)\s+(?:order|one)?\b/i.test(normalizedText)) {
      return { order: ordinalPool[0], matchedBy: 'ordinal' };
    }
    if (/\b(?:second|2nd|next)\s+(?:order|one)?\b/i.test(normalizedText) && ordinalPool[1]) {
      return { order: ordinalPool[1], matchedBy: 'ordinal' };
    }
    if (/\b(?:third|3rd)\s+(?:order|one)?\b/i.test(normalizedText) && ordinalPool[2]) {
      return { order: ordinalPool[2], matchedBy: 'ordinal' };
    }
    if (/\b(?:last|bottom|oldest)\s+(?:order|one)?\b/i.test(normalizedText)) {
      return { order: ordinalPool[ordinalPool.length - 1], matchedBy: 'ordinal' };
    }
  }

  // 3. Multi-signal scoring across items, amounts, orderType, address, customer name, focus, and stage
  let bestOrder: Order | null = null;
  let bestScore = -1;
  let bestReason: OrderResolutionResult['matchedBy'] = 'none';

  const tabOrdersSet = new Set(
    (activeTab === 'new'
      ? candidateOrders.filter((o) => o.status === 'request_sent')
      : candidateOrders.filter((o) => o.status !== 'request_sent')
    ).map((o) => o.id)
  );

  candidateOrders.forEach((order, index) => {
    const stageScore = getStagePriority(order.status, intent);
    if (stageScore === 0) return;

    let score = stageScore;
    let primaryReason: OrderResolutionResult['matchedBy'] = 'context_stage';

    // Item / product match
    const itemText = order.items.map((i) => i.productName.toLowerCase()).join(' ');
    let itemHits = 0;
    for (const alias of PRODUCT_HINT_ALIASES) {
      const spokenHas = alias.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(normalizedText));
      const orderHas = alias.orderTerms.some((term) => itemText.includes(term));
      if (spokenHas && orderHas) {
        itemHits += 1;
      }
    }
    if (itemHits > 0) {
      score += itemHits * 220;
      primaryReason = 'product_item';
    }

    // Order total / pickup vs delivery / address token match
    const totalRegex = new RegExp(`\\b${order.total}\\b`);
    if (totalRegex.test(normalizedText)) {
      score += 210;
      if (primaryReason === 'context_stage') primaryReason = 'order_detail';
    }
    if (
      (/\b(?:store\s+pickup|pickup\s+order)\b/i.test(normalizedText) && order.orderType === 'pickup') ||
      (/\bhome\s+delivery\b/i.test(normalizedText) && order.orderType === 'delivery')
    ) {
      score += 180;
      if (primaryReason === 'context_stage') primaryReason = 'order_detail';
    }
    if (order.deliveryAddress) {
      const addrTokens = order.deliveryAddress
        .toLowerCase()
        .split(/[\s,.-]+/)
        .filter((t) => t.length >= 4);
      if (addrTokens.some((t) => normalizedText.includes(t))) {
        score += 170;
        if (primaryReason === 'context_stage') primaryReason = 'order_detail';
      }
    }

    // Customer name match
    const nameTokens = order.customerName
      .toLowerCase()
      .split(/\s+/)
      .filter((p) => p.length >= 3);
    if (nameTokens.some((part) => new RegExp(`\\b${part}\\b`, 'i').test(normalizedText))) {
      score += 160;
      if (primaryReason === 'context_stage') primaryReason = 'customer_name';
    }

    // Focused / selected order on the dashboard
    if (focusedOrderId && order.id === focusedOrderId) {
      score += 250;
      if (primaryReason === 'context_stage') primaryReason = 'focused_order';
    }

    // Active tab visibility bonus
    if (tabOrdersSet.has(order.id)) {
      score += 80;
    }

    // Slight positional tie-breaker favoring topmost order
    score -= index * 0.1;

    if (score > bestScore) {
      bestScore = score;
      bestOrder = order;
      bestReason = primaryReason;
    }
  });

  return { order: bestOrder, matchedBy: bestOrder ? bestReason : 'none' };
}

/**
 * Executes a parsed voice command against storageService (backend persistence)
 * and produces concise confirmation details for UI & voice feedback.
 */
export function executeOrderVoiceCommand(params: {
  spokenText: string;
  alternatives?: string[];
  shopId: string;
  activeTab: 'new' | 'active' | 'completed';
  focusedOrderId?: string | null;
}): OrderVoiceExecutionResult {
  const { spokenText, alternatives, shopId, activeTab, focusedOrderId } = params;
  const orders = storage.getOrders(shopId);

  const chosenText =
    alternatives && alternatives.length > 1
      ? selectBestAlternativeTranscript(alternatives, orders, activeTab, focusedOrderId)
      : spokenText.trim();

  const parsed = parseOrderVoiceCommand(chosenText);

  if (parsed.intent === 'control_pause') {
    return {
      success: true,
      intent: 'control_pause',
      intentSequence: ['control_pause'],
      order: null,
      matchedBy: 'none',
      actionSummary: 'Voice control paused',
      spokenConfirmation: 'Voice control paused',
      controlAction: 'pause',
    };
  }

  if (parsed.intent === 'control_stop') {
    return {
      success: true,
      intent: 'control_stop',
      intentSequence: ['control_stop'],
      order: null,
      matchedBy: 'none',
      actionSummary: 'Voice control stopped',
      spokenConfirmation: 'Voice control stopped',
      controlAction: 'stop',
    };
  }

  if (parsed.intent === 'switch_tab' && parsed.targetTab) {
    return {
      success: true,
      intent: 'switch_tab',
      intentSequence: ['switch_tab'],
      order: null,
      matchedBy: 'none',
      actionSummary: `Switched to ${parsed.targetTab} orders`,
      spokenConfirmation: `Showing ${parsed.targetTab} orders`,
      recommendedTab: parsed.targetTab,
      controlAction: 'switch_tab',
    };
  }

  if (parsed.intent === 'unknown' || parsed.intentSequence.length === 0) {
    return {
      success: false,
      intent: 'unknown',
      intentSequence: [],
      order: null,
      matchedBy: 'none',
      actionSummary: 'No order command detected',
      spokenConfirmation: '',
    };
  }

  // Respect enrolled Shopkeeper Voice ID only when hardware acoustic verification actively flags a non-shopkeeper
  const profile = voiceBiometrics.getProfile(shopId);
  const metrics = voiceBiometrics.getLatestMetrics();
  const verification = voiceBiometrics.verifyLiveSpeaker(shopId);
  if (
    profile &&
    profile.strictMode &&
    metrics.monitorActive &&
    verification.framesAnalyzed >= 3 &&
    verification.speakerCategory === 'bystander_or_customer'
  ) {
    return {
      success: false,
      intent: parsed.intent,
      intentSequence: parsed.intentSequence,
      order: null,
      matchedBy: 'none',
      actionSummary: 'Speaker did not match enrolled shopkeeper voice',
      spokenConfirmation: '',
      blockedReason: `Voice verification blocked (${verification.confidenceScore}% match)`,
    };
  }

  const primaryIntent = parsed.intentSequence[0];
  const resolution = identifyTargetOrder({
    normalizedText: parsed.normalizedText,
    intent: primaryIntent,
    orders,
    activeTab,
    focusedOrderId,
  });

  if (!resolution.order) {
    return {
      success: false,
      intent: parsed.intent,
      intentSequence: parsed.intentSequence,
      order: null,
      matchedBy: 'none',
      actionSummary: 'No matching order found for this command',
      spokenConfirmation: 'No matching order found for that command.',
    };
  }

  let currentOrder = resolution.order;
  const voiceMeta = {
    verifiedByVoice: true,
    speakerConfidence: verification.confidenceScore,
    spokenText: chosenText,
  };

  const stepLabels: string[] = [];
  let recommendedTab: 'new' | 'active' | 'completed' | undefined;

  for (const step of parsed.intentSequence) {
    if (step === 'accept_order') {
      currentOrder = storage.acceptOrder(currentOrder.id, voiceMeta) || currentOrder;
      stepLabels.push('Accepted');
      // Stay on 'new' if other new orders still need quick review, otherwise move to 'active'
      const remainingNew = storage.getNewOrders(shopId).length;
      recommendedTab = remainingNew === 0 ? 'active' : activeTab;
    } else if (step === 'reject_order') {
      const reason = parsed.rejectReason || 'Rejected via shopkeeper voice command';
      currentOrder = storage.rejectOrder(currentOrder.id, reason, voiceMeta) || currentOrder;
      stepLabels.push('Rejected');
      recommendedTab = activeTab;
    } else if (step === 'start_preparing') {
      if (currentOrder.status === 'request_sent') {
        currentOrder = storage.acceptOrder(currentOrder.id, voiceMeta) || currentOrder;
      }
      const mins = parsed.prepMinutes || 5;
      currentOrder = storage.startPackingOrder(currentOrder.id, mins, voiceMeta) || currentOrder;
      stepLabels.push(`Packing (${mins}m)`);
      recommendedTab = 'active';
    } else if (step === 'ready_for_handover') {
      currentOrder = storage.markOrderReady(currentOrder.id, voiceMeta) || currentOrder;
      stepLabels.push('Packing Completed');
      recommendedTab = 'active';
    } else if (step === 'waiting_for_partner') {
      currentOrder = storage.markWaitingForPartner(currentOrder.id, voiceMeta) || currentOrder;
      stepLabels.push('Waiting for Delivery Partner');
      recommendedTab = 'active';
    } else if (step === 'assign_partner') {
      const partners = storage.getDeliveryPartners();
      const matchedPartner =
        (parsed.partnerNameHint &&
          partners.find((p) => p.name.toLowerCase().includes(parsed.partnerNameHint!.toLowerCase()))) ||
        partners.find((p) => p.status === 'available') ||
        partners[0];
      if (matchedPartner) {
        currentOrder = storage.assignDeliveryPartner(currentOrder.id, matchedPartner.id) || currentOrder;
        stepLabels.push(`Partner ${matchedPartner.name} Assigned`);
        recommendedTab = 'active';
      }
    } else if (step === 'handover_shipped') {
      currentOrder = storage.handOverOrder(currentOrder.id, voiceMeta) || currentOrder;
      stepLabels.push('Handed Over to Partner');
      recommendedTab = 'active';
    } else if (step === 'handover_to_customer') {
      currentOrder = storage.handOverToCustomer(currentOrder.id, voiceMeta) || currentOrder;
      stepLabels.push('Handed Over to Customer');
      const remainingActive = storage.getActiveOrders(shopId).length;
      recommendedTab = remainingActive === 0 ? 'completed' : activeTab;
    }
  }

  const summary = stepLabels.join(' → ');
  const spokenConfirmation = `Order ${currentOrder.orderNumber}, ${summary}.`;

  // Persist status change to Supabase Postgres & send customer notification if running in browser
  if (typeof fetch !== 'undefined') {
    void receptionistBackend.syncOrderStatusToCloud({
      orderId: currentOrder.id,
      status: currentOrder.status,
      spokenText: chosenText,
      prepMinutes: currentOrder.prepDurationMinutes,
      rejectReason: parsed.rejectReason,
    });
  }

  return {
    success: true,
    intent: parsed.intent,
    intentSequence: parsed.intentSequence,
    order: currentOrder,
    matchedBy: resolution.matchedBy,
    actionSummary: `#${currentOrder.orderNumber} (${currentOrder.customerName}) • ${summary}`,
    spokenConfirmation,
    recommendedTab,
  };
}
