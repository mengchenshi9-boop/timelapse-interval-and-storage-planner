// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // toolStart: "Start",
  // toolErrorTooLarge: "This file is over {limit}. Trim it or pick a smaller one.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
export const chromeLabels={skip:'Skip to content',menu:'Menu',credit:'Made with ShipSite.ai',short:'Timelapse Planner'}
export const plannerWords={fields:['Clip length','Frame rate','Recording time','File size per photo'],units:['s','fps','h','MB'],positive:'Enter a positive number up to 1 billion.',range:'Too many photos. Reduce the duration.',mode:'Planning mode',targetMode:'Target clip',fixedMode:'Fixed interval',fixed:'Fixed interval',target:'Target',actual:'Actual photos',short:'short in this window',extra:'extra photos',playback:'Playback',duration:'Recording time unit',hours:'Hours',sec:'Seconds',window:'Recording window',met:'Target met',ideal:'Ideal interval',camera:'Camera interval',photos:'Photos',storage:'Storage',card:'Suggested card',time:'First to last frame',sample:'Try sample',undo:'Restore my settings',options:'More options',step:'Camera step (seconds)',seconds:'s',gb:'GB',over:'Split across cards',questions:'Frequently asked questions',copy:'Copy shot plan',copied:'Plan copied',failed:'Select the plan text to copy it manually.',sampleTitle:'Sample shoot',gaps:'gaps',sampleInputs:'20 s at 24 fps over 2 hours, 25 MB per photo',ready:'Fill in all fields'}
export const support={email:'Reply email',message:'Message',keep:'We keep your email and message only as long as needed to handle your request.',send:'Send message',busy:'Sending…',done:'Message stored. Thank you.',error:'Message not stored. Check your details and try again.',wait:'Too many requests. Wait one minute before trying again.',empty:'Enter your email and message',home:'Time lapse calculator',contact:'Contact'}
