// The languages malkochen's strings, Changelog and Datenschutz exist in
// (#317). German stays the source the others are translated from.
export const LANGUAGES = ['de', 'en', 'it'] as const
export type Language = typeof LANGUAGES[number]

// The ones anyone can get. Italian was taken out of reach (#535): its texts
// are kept complete in the code, but nobody can choose it and no browser
// asking for it is answered in it.
export const OFFERED_LANGUAGES = ['de', 'en'] as const satisfies readonly Language[]
export type OfferedLanguage = typeof OFFERED_LANGUAGES[number]

// What a user picks under Sprache in Your Settings, stored on the user:
// a language, or "auto" (Automatisch, the default), which follows the
// browser's languages.
export const LANGUAGE_CHOICES = ['auto', ...OFFERED_LANGUAGES] as const
export type LanguageChoice = typeof LANGUAGE_CHOICES[number]

// What anyone gets whose browser asks for no language malkochen offers.
export const FALLBACK_LANGUAGE: OfferedLanguage = 'en'

export function isOfferedLanguage(value: unknown): value is OfferedLanguage {
  return (OFFERED_LANGUAGES as readonly unknown[]).includes(value)
}

// A stored choice as the app takes it: anything it doesn't offer is "auto",
// so also Italian, chosen while it was offered.
export function languageChoice(value: unknown): LanguageChoice {
  return isOfferedLanguage(value) ? value : 'auto'
}

// The language malkochen shows: the user's stored choice; for "auto" (or
// nothing stored, before sign-in) the first of the browser's preferred
// languages it offers, else English. `preferred` is the Accept-Language
// header (on the server) or navigator.languages (in the browser).
export function chooseLanguage(choice: string | null | undefined, preferred: string | readonly string[] | null | undefined): OfferedLanguage {
  if (isOfferedLanguage(choice)) return choice
  const tags = typeof preferred === 'string' ? acceptedLanguages(preferred) : preferred ?? []
  for (const tag of tags) {
    const primary = tag.split('-')[0]!.trim().toLowerCase()
    if (isOfferedLanguage(primary)) return primary
  }
  return FALLBACK_LANGUAGE
}

// An Accept-Language header's languages, the most wanted first ("en-GB;q=0.8,
// de" gives de, then en-GB); those weighted 0 left out.
function acceptedLanguages(header: string): string[] {
  return header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.split(';').map(p => p.trim())
      const weight = params.find(p => /^q=/i.test(p))
      return { tag, index, q: weight ? Number(weight.slice(2)) : 1 }
    })
    .filter(({ tag, q }) => tag !== '' && q > 0)
    .toSorted((a, b) => b.q - a.q || a.index - b.index)
    .map(({ tag }) => tag)
}
