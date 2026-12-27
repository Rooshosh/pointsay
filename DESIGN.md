# pointsay: design

Talk about your web page while you point at it. Your coding agent gets the words, with the exact element
behind every "this", "that one" and "over here".

    npx pointsay http://localhost:3000

## Who it is for, and what exists

Anyone who builds a web page with a coding agent and is tired of typing "the second button in the card on the left".
- Agentation (5,748 stars, January 2026, PolyForm Shield licence): click an element, type a note. No voice.
- Deiko (MIT, 2 stars): voice and pointing for the whole Mac. It sees pixels and text, not the page's elements.
- pointsay: voice, any browser, any system, real elements with their source file. MIT.
We never copy code, text or design from the first two.

## What a person does

1. Runs the command. The page opens as usual, with one small round button in a corner.
2. Presses the button (or Alt+S), talks and points. No clicking needed. The page still works: links open, menus fold out,
   and the recording carries on over page loads within the site.
3. Presses again. A few seconds later a panel shows the text with numbered marks, and the same numbers sit on the page.
   A wrong word can be corrected and a wrong mark removed.
4. Presses Copy and pastes it to the agent, or does nothing more, if the agent is waiting through MCP.

## What the agent gets

    # Spoken review of http://localhost:3000/ (1440 × 900), 27 s

    Okay, so I think we should make [1] this button a lot bigger, and then [2] this heading, that is way too heavy,
    can we move [3] that one down below the pictures?

    [1] button.order "Order for tomorrow"
        src/components/Hero.tsx:42 (Hero)
        main > section.hero > button.order   at 312,540, 148 × 36   font 14px/20px 500, padding 8px 14px

Markdown with everything in it, and the same as JSON. Short: an agent pays for every line. State what is missing
(no source file found) by leaving it out, never by guessing.

## How words meet elements

Proven on 27 December 2026: Whisper base with word times (`onnx-community/whisper-base_timestamped`, q8, 80 MB) puts words
0.1 to 0.25 s after their true start, in English and in Norwegian (synthetic speech). Numbers: docs/NOTES.md.

- No word lists. "This" is another word in every language, so marks come from the pointer: each place where it rests while
  somebody is talking (a fifth of a second or more), each click and each text selection. The mark goes before the word
  that starts nearest the moment the pointer settled. A sweep across the page gives no marks. Circling or underlining one
  small thing is resting on it.
- Time alone finds the exact word in 40 % of cases, because people do not arrive on the syllable. But whatever somebody
  says while pointing comes back at one mark after the other, so a word that is near several marks and hardly anywhere else
  draws them: 63 %. The review teaches the word by itself, in any language.
- Resting on the empty page, or on something that fills most of it, is resting on nothing.
- The element is the one a person would mean: from the pointer up to the nearest thing with a meaning of its own (button,
  link, picture, heading, field, badge, a card), not the innermost span. An icon in a button is the button, a picture in a
  linked card is the picture.
- The same element twice keeps its number. A circle drawn around several things marks what they share (later version).
- The source file: React (18 and 19), Vue, Svelte and Astro leave traces in development builds. Read those; test
  against real small apps, not only made-up pages. React 19 leaves a stack trace, which the server looks up in the source
  map of the dev server. React 18 under Vite counts lines wrongly, and the same map puts that right. Vue has no lines: one
  is given only when a single tag in the file can be the element. Astro's toolbar removes its traces, so the page script
  notes them as they go. Where Safari tells only the component, the review says only that.

## Parts

- `src/server`: Node 20+, no runtime dependencies. A proxy in front of the dev server that adds one script tag to HTML. It
  must be invisible: hot reload (WebSocket), streaming, compression, cookies, redirects, ranges, large files, a CSP that
  would block us. The dev server sees its own address in Host, Origin and Referer, or it would refuse form posts. Also
  `<script src="http://localhost:4747/pointsay.js">` for those who do not want a proxy; the command must run all the same.
  A recording lives here, not in the page: sound and gestures come in every quarter of a second, so a page load loses
  almost nothing.
- `src/page`: the button, panel, pointer and sound. In a shadow root, so neither the page's styles nor ours leak. No
  innerHTML and no style attributes, for pages with strict policies.
- `src/speech`: transformers.js with the WebAssembly build of ONNX Runtime, in a worker thread of the local server, shipped
  inside the package. **Not in the browser, as first planned.** A page may use only one thread unless it is cross-origin
  isolated: 19 s for 47 s of speech in Chromium, over 110 s in Firefox, against 11 s here. In the server it is also the same
  in every browser, needs nothing from the page's policy, and the model is fetched once per computer and not once per
  browser and port. WebGPU would be faster where there is a graphics card, but needs other and larger model files.
  Text is made at pauses while the person talks, so a minute of speech is ready about a second after stop.
  The model is pinned to one revision with checksums and kept in `~/.cache/pointsay`. It is fetched when the command starts;
  terminal and page show size and progress.
- transformers.js takes English for granted, so the language comes from asking the model for its first token, with some
  weight on the languages that the browser asks for.
- `src/mcp`: `pointsay mcp`: `wait_for_review` (waits, returns the next one) and `last_review`. Both MCP eras, as in
  shortwire. It finds the running server and its key in `~/.pointsay`. When an agent waits, the panel sends the review
  after 6 s unless the person touches it. A wait is 50 s by default, since many clients give up after a minute.
- `skills/pointsay/SKILL.md`: when to ask for a spoken review, how to read one.

## Promises

- Sound and page never leave the computer. The only request out is for the model. A test proves it.
- What is typed in fields is never recorded. Passwords and field values are left out of the element text too.
- The local server listens on 127.0.0.1 only, checks Host and Origin, and hands reviews out only to those with its key,
  so another web page cannot read them.
- No telemetry, no account.

## Done means

- [x] Works in Chromium, Firefox and WebKit through Playwright, with a synthetic microphone track: sound in, right marks out.
- [x] Works with real Vite+React, Next.js, Vue and Svelte apps, hot reload included.
- [x] A quality bar with numbers: a set of spoken reviews (synthetic voices, several speeds and accents, with noise) with known
  answers, and the share of marks on the right element and right word. The README gives that number and how it was measured.
- [x] Looks good. The panel and marks are the demo.
- [ ] Tried by real people with their own voice, and in real Safari.
