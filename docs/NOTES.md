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
        Press it or Alt+S, talk, and click what you mean. Nothing you say leaves this computer.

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

### How people move the pointer

One person, about four hours of talk about pages, not told to point. The recordings are private; these are the totals.

- The pointer comes to rest (within 14 px) 29 times a minute for over 0.2 s, 11.6 times for over 0.5 s, 5.1 times for over
  1 s. Rests while talking last 0.28, 0.43 and 0.84 s (quartiles), one in ten over 2.1 s.
- Words like "this" and "here" come 8.6 times a minute, 48 % of them while the pointer has been still for over 3 s. A rest
  is followed by such a word 1.3 times as often as chance.
- With every rest a mark, as pointsay first had it, this movement gave 18 marks a minute.

So a rest is hardly ever a mark now, and a click always is (DESIGN.md).

The new rules on the same person's movement (one person, not told to point; 171 minutes in which the pointer moved, raw
page nodes instead of meaningful elements, nothing too large to circle, so an upper limit), with `test/quality/own.mjs`:

- 0.63 numbered marks a minute, 1.69 maybes, 2.57 long rests after a long way, 0.91 circles.
- So nearly all false marks were circles: ordinary going back and forth, with 1, 2 and 3 turns at the quartiles, through a
  space of 73, 150 and 296 px, over a way of 204, 385 and 779 px.
- A stricter circle, by how often the way is longer than the space: 2.5 times 0.91 a minute, 3 times 0.58, 3.5 times 0.36,
  4 times 0.25. With four turns or more as well: 0.34, 0.27 and 0.20 for 3, 3.5 and 4 times.

Now it is 4 times and four turns, 0.20 a minute. The price: of the synthetic people who wiggle over a thing for about a
second, 9 of 80 are still noticed, against more than half before. Whoever goes on for two seconds is. The numbers of the
held-out set below are from before this change.

### The set

`test/quality` has spoken reviews with known answers. Phrases are synthesised one by one, so the moment of each "this" is
known. Between things to point at, and in reviews where nobody points at all, the hand wanders and rests as measured above
(30 rests a minute over 0.2 s, 13.7 over 0.5 s, 6.2 over 1 s: slightly more than the real person). Where it goes and how
far is a guess, and so is how people point: most click or stop 50 to 500 ms before the word, some with it, a few after it.

- **Tuning**: 19 reviews, 49 things, one page. All constants were set on this part.
- **Held out, first set**: 14 reviews, 42 things. Used up: it was run before, and faults it showed were repaired.
- **Held out, second set**: 39 reviews, 107 things, two pages made by others (a Bootstrap and a Tailwind template), 30
  other voices, 5 reviews without any "this", 5 in which nobody points, six languages. Reviews and answers were
  committed (47e285f) before pointsay heard them, and the code was frozen for the run (tag `held-out-2`).

### The number to quote

Second held-out set, first and only run of each browser, real browser, simulated microphone and pointer:

| | clicks found | circling found | rests found | exact word | within one word | wrong marks a minute | when nobody points |
|---|---|---|---|---|---|---|---|
| Chromium | 95.4 % of 65 | 92.3 % of 13 | 10.3 % of 29 | 54.5 % | 89.6 % | 0.31 | 0 in 2 minutes |
| Firefox | 95.4 % of 65 | 84.6 % of 13 | 10.3 % of 29 | 52.6 % | 88.2 % | 0.31 | 0 in 2 minutes |
| WebKit | to do | | | | | | |

"Found" means a mark on the right element within four words of the right place. The words are of the marks found.
The WebKit run was stopped from outside after 28 of 39 reviews, because the computer was needed for something else. That is
not a result. It is to be repeated from the start on the same code.

The rests are few on purpose: most people who only rest are not marked but passed on to the agent as uncertain. Of 20 such
hints in Chromium 12 were right, of 17 in Firefox 11.

What went wrong with clicks, the same three in both browsers. Repaired since, outside the tag, and not measured again yet:

- Small print below a field (`<small>` after an `<input>`) counted as part of the whole form. An inline element beside blocks
  now stands for itself.
- A French review was taken for English. The marks were on the right elements, but the words were nonsense, so two of three
  could not be matched. The language was settled on the first 2.5 s. Now the pieces of a recording vote until one language
  is clearly ahead, what was taken for another is written down again, and the panel names the language and lets the
  person choose another, which is remembered. `--language` was there before.

On the tuning part, ten performances of each review (`replay.mjs`): every one of 320 clicks, 0.06 wrong marks a minute.

### Do the uncertain hints help an agent?

- Two whole runs with Claude Code (Sonnet) in a small React project, with the skill and over MCP. In the first it changed
  the headline and the button that were meant, asked for the new price of the bread that was meant, and ignored the one
  hint, which was noise. In the second nobody had clicked and one hint of four was there: it asked for a review with
  clicks and changed nothing.
- 34 hints from 26 tuning reviews in one question, with the skill's text: it used all 21 that were right and ignored all 13
  that were not. Few hints, synthetic idle movement and one model, but no sign that they mislead.
- What confused the agent: with an older pointsay still running for the same page, it waited at that one. Now a second
  start points to the first, and the newest counts. It also told people to point, so the texts now say to click.

### Which model

| | words wrong, tuning (826) | words wrong, first held-out set (313) | work for 1 s of speech |
|---|---|---|---|
| base, 80 MB | 4.4 % | 6.7 % | 0.39 to 0.44 s |
| small, 252 MB | 1.8 % | 6.1 % | 1.15 to 1.34 s |

One review at a time with 4 threads, on a server that was busy with other things, so the speeds are rough. **Base stays the
default**: small is slower than speech here and three times the download, so on an ordinary laptop the text would come ever
later while somebody talks. That laptop itself was not measured. On a fast computer `--model small` is worth it.

To measure again:

    python -m venv venv && venv/bin/pip install piper-tts
    venv/bin/python test/quality/make.py VOICES SOUNDS tuning    # fetches each voice, one at a time
    node test/quality/hear.mjs SOUNDS tuning                     # speech recognition
    node test/quality/replay.mjs tuning                          # placing marks, a second
    node test/quality/browser.mjs SOUNDS held-out-2 firefox      # everything, some minutes

Synthesis is not repeatable to the millisecond, so `make.py` also writes new answers for the part it makes.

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

- **Words around a page load were sometimes lost in Firefox** (3 of 19 CI runs). Found by reading, not yet proven:
  when the computer is busy, sound piles up in the page. At 48 kHz a second of it is 96 kB, but a browser lets only 64 kB
  out of a page that is being left, and pieces that large were sent in the ordinary way, which leaving cancels. The work
  that made the computer busy was often our own: the language was asked after 2.5 s, just before the test leaves the page.
  Now the page sends 16 kHz (32 kB a second) in pieces of half a second, always in the way that outlives the page,
  gestures first, and the language is asked with the first whole piece. A test keeps the page busy for a second and
  a half and leaves it. What the browser itself has not handed out yet when the page is left is still
  lost: about half a second in Firefox on a slow computer.
- The same lateness once cut off the end of a review in Firefox without any page load. pointsay waited a fixed 0.18 s for
  the last word after stop; now it waits until the sound has come as far as the moment of the press, at most a second.

- **Real people, real microphones, real Safari: untested.** WebKit here is Playwright's on Linux. Safari may ask for
  the microphone on each page.
- Permission prompts, Bluetooth headsets (which can be late by 100 ms and more) and noisy rooms: untested.
- Windows: unit tests and the installed command run in CI, a whole review does not.
- macOS 27 on an M4, by hand: the packed file installed, one review of 31 s with three things in Playwright's WebKit and
  Chromium, all three right, the panel 1.3 s after stop. The first try in WebKit put every mark at the end, because its
  scripted events count time from 2001; event times that cannot be true are no longer believed. Whether real Safari has
  such events is not known.
- A modal `<dialog>` covers the button and the panel. Alt+S still works, and pointing in the dialog does too.
- Things inside an `<iframe>` are seen as the iframe.
- One recording at a time. A second tab that starts one ends the first.
- A sign-in that sends the browser back to the dev server's own address leaves pointsay behind; go back to its address.
- A policy in a `<meta>` tag is not changed, only those in headers.
- Somebody who never clicks gets hardly any marks. The panel says what to do.
- Whether going over a line again and again while reading is taken for circling was not tried on a real person.
- A click is kept from the page while somebody talks, but only a press with a mouse, pen or finger. A page that acts on
  `touchstart` still gets that.
- The button covers what is in its corner of the page. It can be dragged to the other side.
- Nothing leaves the computer: one test watches the page's requests. Another refuses and notes every connection of the
  server, its speech worker and `pointsay mcp`, during a whole review with a page that names hostile addresses: only the
  dev server and the place of the model were asked. Watched once from outside too (`strace`): only 127.0.0.1.
- Reviews are kept in memory only and end with the command.
