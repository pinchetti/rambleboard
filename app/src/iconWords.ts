/**
 * Icons instead of words (slice 13): with the Icons switch on, the map and canvas show a word or
 * phrase as its emoji. Only a way of showing the board; the board keeps the words.
 *
 * Each entry: the forms that mean it ("|" between them) and its icon. Plurals are added for you.
 */
const DICT: Record<string, string> = {
  // Paths and feelings
  'happy path|good path|golden path': '😊',
  'sad path|unhappy path|error path|bad path': '😠',
  'happy|glad|joy': '😊',
  'sad|unhappy': '😢',
  'angry|anger|annoyed|annoying': '😠',
  'frustrated|frustration|frustrating': '😤',
  'worry|worried|anxiety|anxious|nervous': '😟',
  'stress|stressed|stressful': '😫',
  'overwhelm|overwhelmed|overwhelming|too much': '🌊',
  'tired|exhausted|fatigue': '😴',
  'burnout|burned out|burnt out': '🔥',
  'calm|relaxed|relief': '😌',
  'excited|exciting|excitement': '🤩',
  'confused|confusion|confusing': '😕',
  'fear|scared|afraid': '😨',
  'love|heart': '❤️',
  // Templates' headings
  strength: '💪',
  weakness: '🩹',
  opportunity: '🌱',
  threat: '⛈️',
  pro: '👍',
  con: '👎',
  'priority|must have': '⭐',
  'nice to have': '✨',
  'quick win': '⚡',
  'urgent|emergency': '🚨',
  'important': '❗',
  // Thinking
  'idea|insight': '💡',
  'goal|target|aim|focus': '🎯',
  'problem|issue|challenge': '🧩',
  'question': '❓',
  'decision|trade off|trade-off': '⚖️',
  'risk|warning|danger': '⚠️',
  'bug|defect': '🐛',
  'fix|tool|repair': '🔧',
  'plan|roadmap': '🗺️',
  'strategy': '♟️',
  'step|next step': '👣',
  'process|workflow|cycle': '🔄',
  'habit|routine|loop': '🔁',
  'brain|memory|mental load|thinking': '🧠',
  'blocker|obstacle|roadblock|barrier': '🚧',
  'journey|direction': '🧭',
  'experiment|test|trial': '🧪',
  'review|search|research|investigate': '🔍',
  'feedback|message|chat|conversation|comment': '💬',
  'help|rescue': '🆘',
  'support|partnership|agreement|meeting': '🤝',
  'success|win|achievement|award': '🏆',
  'failure|crash|breakdown': '💥',
  'launch|rocket|release': '🚀',
  'quality|polish': '✨',
  'fast|speed|quick|quickly': '⚡',
  'slow|delay|delayed': '🐢',
  'wait|waiting|queue': '⏳',
  'growth|increase|grow': '📈',
  'decline|decrease': '📉',
  // Time
  'deadline|alarm': '⏰',
  'time|hour|minute': '⏱️',
  'schedule|calendar|appointment': '📅',
  'morning|sunrise': '🌅',
  'night|evening': '🌙',
  'weekend|holiday|vacation': '🏖️',
  // Work
  'task|to do|todo|note|list': '📝',
  'checklist|done|complete|finished': '✅',
  'call|phone call': '📞',
  'phone|mobile|app|smartphone': '📱',
  'email|e-mail|mail|inbox': '📧',
  'money|budget|cash|fund|funding': '💰',
  'cost|expense|spend|spending': '💸',
  'price|pricing': '🏷️',
  'revenue|income|profit|salary|pay': '💵',
  'sale|shop|shopping|purchase': '🛒',
  'customer|client': '🧑‍💼',
  'user|person|member': '👤',
  'people|team|group|staff|community': '👥',
  'family|parent': '👨‍👩‍👧',
  'friend': '🧑‍🤝‍🧑',
  'kid|child|children': '🧒',
  'manager|boss|leader|leadership': '👔',
  'home|house': '🏠',
  'office|company|business': '🏢',
  'work|job|career': '💼',
  'school': '🏫',
  'learning|learn|study|course|training|education': '📚',
  'book|reading': '📖',
  'data|chart|graph|metric|stats': '📊',
  'report|document|doc|paper': '📄',
  'file|folder': '📁',
  'database|storage': '🗄️',
  'website|web|internet|online|site': '🌐',
  'computer|laptop|screen|desktop': '💻',
  'ai|robot|bot|chatbot|agent': '🤖',
  'automation|automate|automatic|settings|system|machine': '⚙️',
  'security|privacy|lock': '🔒',
  'password|access': '🔑',
  'link|connection|integration': '🔗',
  'contract|agreement document': '📜',
  'law|legal|lawyer|policy|rule': '⚖️',
  'marketing|social media|announcement|advert': '📣',
  'video|film|movie': '🎬',
  'photo|picture|image|camera': '📷',
  'music|song|podcast': '🎵',
  // Life
  'energy|battery|motivation': '🔋',
  'health|doctor|medical|wellbeing|wellness': '🩺',
  'sleep|nap': '😴',
  'exercise|running|walk|gym|sport': '🏃',
  'food|meal|lunch|dinner|breakfast|cooking': '🍽️',
  'coffee|tea': '☕',
  'water|drink': '💧',
  'travel|flight|trip': '✈️',
  'car|driving|commute': '🚗',
  'party|celebration|celebrate|fun': '🎉',
  'gift|reward|bonus': '🎁',
  'nature|environment|garden|tree': '🌳',
  'weather|rain': '🌦️',
  'world|global|international': '🌍',
}

/** Each form, with its plurals, pointing at its icon. */
const FORMS = new Map<string, string>()
for (const [forms, icon] of Object.entries(DICT))
  for (const raw of forms.split('|')) {
    const w = raw.toLowerCase()
    const plural = /(?:s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's'
    for (const f of [w, plural])
      if (!FORMS.has(f)) FORMS.set(f, icon)
  }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Longest first, so "happy path" wins over "happy"; whole words only. */
const MATCH = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[...FORMS.keys()].sort((a, b) => b.length - a.length).map((f) => escape(f).replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
)
const iconOf = (m: string) => FORMS.get(m.toLowerCase().replace(/\s+/g, ' ')) ?? m

/** An item's text with every word or phrase that has an icon shown as that icon. */
export function iconize(text: string): string {
  return text.replace(MATCH, iconOf).replace(/\s+/g, ' ').trim()
}

/** A heading keeps its word: the icon of the first match, then the heading. */
export function iconHeading(text: string): string {
  MATCH.lastIndex = 0
  const m = text.match(new RegExp(MATCH.source, 'iu'))
  return m ? `${iconOf(m[0])} ${text}` : text
}
