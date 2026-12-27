# Notes: what works, what does not, and the numbers

State of 27 December 2026, version 0.1.0, not published. Everything here was measured on one Linux server (20 cores, no
graphics card, shared with other work) unless it says otherwise. Speech was synthetic throughout; nobody has used this
with their own voice yet.

## Install and first run, as seen

From the packed file, in an empty folder:

    npm init -y
    npm install ./pointsay-0.1.0.tgz        # 0.7 s, one package, no dependencies, 3.9 MB packed, 15 MB on disk
    npx pointsay http://localhost:3000

The terminal says:

      ● http://localhost:4747/  your page at http://localhost:3000, with a button to talk
        Press it or Alt+S, talk, and point at what you mean. Nothing you say leaves this computer.

        Fetching the speech model, only this once: 80 of 80 MB. Done.

The browser opens. The model comes in while the person looks at the page. A first review of 3 s, pressed 2 s after the
start, was on the screen 3.7 s after stop, model included (fast connection). If the model is not there by then, the page
shows how far it is. If it cannot be fetched, terminal and page say why, and pressing the button again tries once more with
what was already said.

After publishing, `npx pointsay http://localhost:3000` does it all. `npx pointsay` alone looks for a dev server on the
usual ports. For an agent:

    claude mcp add pointsay -- npx -y pointsay mcp
    # any other client: command "npx", arguments ["-y", "pointsay", "mcp"]

## Quality

`test/quality` has 28 spoken reviews with known answers: 23 English, 3 Norwegian, 2 German. 23 voices, 7 of them of people
whose first language is not English, speeds from 0.85 to 1.3, five reviews with noise (12 to 18 dB). Phrases were
synthesised one by one, so the moment of each "this" is known. 14 reviews on one page are for tuning, 14 on another page
are held out, with other voices except the one Norwegian and the one German.

The number to quote, held out, in a real browser with a simulated microphone and pointer, 42 things pointed at:

| | right element | also at the exact word | within one word | marks too many |
|---|---|---|---|---|
| Chromium | 97.6 % | 76.2 % | 95.2 % | 3 |
| Firefox | 97.6 % | 78.6 % | 92.9 % | 3 |
| WebKit | 97.6 % | 81.0 % | 95.2 % | 3 |

The Firefox and WebKit rows are from before the last change to how sound is sent (numbered pieces); Chromium was repeated
after it: 97.6 %, 78.6 %, 95.2 %, 3 too many.

**It is not a clean number.** The very first held-out run gave 92.9 %, 71.4 %, 88.1 % and 19 marks too many. It showed
three faults in choosing elements (empty background counted as a thing, badges and text in spans did not), which were then
fixed. The placing of marks was tuned on the tuning part only. A new held-out part would settle it.

The same movements with small changes, ten performances of each review (`replay.mjs`, takes a second):

| | right element | exact word | within one word | too many |
|---|---|---|---|---|
| tuning, 430 | 98.8 % | 63.7 % | 84.7 % | 6.0 % |
| held out, 420 | 97.6 % | 68.6 % | 89.8 % | 5.7 % |

**What this rests on.** How people move while they talk is an assumption (`make.py`, `movement.mjs`): most arrive 50 to
500 ms before the word, some with it, a few up to half a second later; 30 % wiggle or underline; some wander off. Nobody
has measured this for talk about web pages. Real recordings will differ, and the reviews were written by the same author as
the code. 42 things is also few: one more or less is 2.4 %.

Words: 6.5 % wrong in the tuning part, 6.7 % held out, most of them in Norwegian, with strong accents or in noise.

What helped the exact word most, from 40 % to 63 % on the tuning part: whatever a person says while pointing comes back at
one mark after the other, so a word that is near several marks and nowhere else draws them. No word list, any language. It
does nothing for a review with one mark.

To measure again:

    python -m venv venv && venv/bin/pip install piper-tts        # and the voices named in make.py
    venv/bin/python test/quality/make.py VOICES SOUNDS
    node test/quality/hear.mjs SOUNDS                            # speech recognition, two minutes
    node test/quality/replay.mjs held-out                        # placing marks, a second
    node test/quality/browser.mjs SOUNDS held-out firefox        # everything, a minute

## Speed

- 55 s of speech at the speed of talking: words complete 1.1 and 1.8 s after stop (two runs). Text is made at pauses while the person talks,
  so only the last piece is left. Up to 6.5 s was seen with three reviews going on at once on a busy computer.
- Where Whisper runs, 47 s of speech in one go: 11 s in Node with 4 threads, 13 s with one, 19 s in a Chromium or WebKit
  tab. The one try in Firefox ended without a result after at most 110 s and was not looked into. That is why it runs in the local server. WebGPU was not measured: no graphics
  card here.
- Sound and pointer agree within about 20 ms in all three browsers.
- At a page load 15 to 37 ms of sound are lost in Chromium with its simulated microphone. A real one may take longer.
  Firefox and WebKit did not let sound start again on the new page before somebody touched it, so there everything said
  until the next click or key is lost; the page asks for that click at once in Firefox and after 1.5 s in WebKit. By their
  own rules both are easier on pages that use a real microphone. That could not be tried here.

## Frameworks

Small real apps, each run behind the proxy: right file and line for four elements, hot reload, a quiet console.
`node test/apps/run.mjs NAME`.

| | file | line | component | hot reload |
|---|---|---|---|---|
| React 19.3, Vite 8 | yes | yes | yes | yes |
| React 18, Vite 6 | yes | yes | yes | yes |
| Next.js 16.5, Turbopack and webpack, server and client components | yes | yes | yes | yes |
| Vue 3, Vite 8 | yes | when only one tag in the file can be it | yes | yes |
| Svelte 5, Vite 8 | yes | yes | no | yes |
| Astro 5 and 7 | yes | yes | no | yes (Astro loads the page again) |

These runs were also made before that change. All in Chromium. React 19 and Next.js also in Firefox, fully, and in WebKit, where Next.js gives only the component:
Safari leaves the place out of its stacks for server components and for the outermost element of a component.

Production builds have no traces, so there only the element is known. Not tried: Nuxt, SvelteKit, Remix, Angular (no
source), Solid (no source), monorepos.

## Weak or missing

- **Real people, real microphones, real Safari: untested.** WebKit here is Playwright's on Linux. Safari may ask for
  the microphone on each page.
- Permission prompts, Bluetooth headsets (which can be late by 100 ms and more) and noisy rooms: untested.
- Windows and macOS: unit tests and the installed command run in CI, a whole review does not.
- A modal `<dialog>` covers the button and the panel. Alt+S still works, and pointing in the dialog does too.
- Things inside an `<iframe>` are seen as the iframe.
- One recording at a time. A second tab that starts one ends the first.
- A sign-in that sends the browser back to the dev server's own address leaves pointsay behind; go back to its address.
- A policy in a `<meta>` tag is not changed, only those in headers.
- Drifting to rest on something while talking about something else makes a mark. It can be removed in the panel.
- With `--model small` (252 MB) nothing was measured, nor with tiny.
- The test that nothing leaves the computer watches the page's requests, not those of the server process. In the code, the
  server asks only the dev server and, for the model, Hugging Face.
- Reviews are kept in memory only and end with the command.
