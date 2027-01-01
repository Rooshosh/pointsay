# Notes: what works, what does not, and the numbers

State of 28 December 2026, version 0.1.0. Everything here was measured on one Linux server (20 cores, no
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

From npm, `npx pointsay http://localhost:3000` does it all (tried on 28 December, model included). `npx pointsay` alone looks for a dev server on the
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
page nodes instead of meaningful elements, so an upper limit), with `test/quality/own.mjs`:

- 0.63 numbered marks a minute, 1.69 maybes, 2.57 long rests after a long way.
- Nearly all of those marks came from circling, which was a way of marking then: 0.91 circles a minute, from ordinary
  going back and forth. The strictest rule tried still gave 0.20 a minute and noticed 9 of 80 synthetic people who went
  over a thing gently. So circling is no way of marking any more. The same
  movement on the code without it: 0.00 numbered marks and 1.75 maybes a minute. There are no clicks in it, so no mark is
  right, and none is what there should be.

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

| | clicks found | circling | rests found | exact word | within one word | wrong marks a minute | when nobody points |
|---|---|---|---|---|---|---|---|
| Chromium | 95.4 % of 65 | not a way of marking any more | 10.3 % of 29 | 54.5 % | 89.6 % | 0.31 | 0 in 2 minutes |
| Firefox | 95.4 % of 65 | not a way of marking any more | 10.3 % of 29 | 52.6 % | 88.2 % | 0.31 | 0 in 2 minutes |
| WebKit | 95.4 % of 65 | not a way of marking any more | 10.3 % of 29 | 49.4 % | 85.7 % | 0.31 | 0 in 2 minutes |

"Found" means a mark on the right element within four words of the right place. The words are of the marks found.
The code of these runs still marked circling (12, 11 and 12 of 13 found), so the columns about words count those marks too.
From now on circling in the set is movement that must give no wrong mark.
The first try in WebKit was stopped from outside after 28 of 39 reviews, because the computer was needed for something
else, and is not a result. Nothing was changed because of it: the row above is from one whole run on the same tag. It went
one review at a time with two threads for Whisper, the other two browsers four at a time with four.

The rests are few on purpose: most people who only rest are not marked but passed on to the agent as uncertain. Of 20 such
hints in Chromium 12 were right, of 17 in Firefox 11, of 18 in WebKit 11.

What went wrong with clicks, three in each browser and nearly the same ones. Repaired since, outside the tag, and not measured again yet:

- Small print below a field (`<small>` after an `<input>`) counted as part of the whole form. An inline element beside blocks
  now stands for itself.
- One French and one German review came out as nonsense, so the marks, all on the right elements, could not be matched to
  their places. The fault is in the set: told that it is French, Whisper cannot follow that synthetic voice either. The
  reviews stay in and count as misses.

### The same set on the code of today

Not held out any more: the small print was repaired because of the first run. One review at a time, two threads for Whisper.
Circling is gone, so there are 94 things to find instead of 107.

| | clicks found | rests found | exact word | within one word | wrong marks a minute | when nobody points |
|---|---|---|---|---|---|---|
| Chromium | 98.5 % of 65 | 6.9 % of 29 | 54.5 % | 86.4 % | 0.10 | 0 in 2 minutes |
| Firefox | 95.4 % of 65 | 6.9 % of 29 | 54.7 % | 89.1 % | 0.31 | 0 in 2 minutes |
| WebKit | 95.4 % of 65 | 6.9 % of 29 | 56.3 % | 92.2 % | 0.31 | 0 in 2 minutes |

- Every click that was not found and every wrong mark is in those two reviews with the voices Whisper cannot follow. In the
  other 37 every click was found and no mark was wrong. The browsers differ because the nonsense does.
- Of the maybes 12 of 22 (Chromium), 12 of 18 (Firefox) and 12 of 19 (WebKit) were right.
- The first Firefox run of these gave 96.9 %, 0 %, 38.1 % and 73.0 % and is not in the table: the simulated microphone
  named a moment 0.6 s too early (see "A second recording starts late in Firefox" below). It was repaired and Firefox run again.

**Is French heard as French?** Tried apart from the set with three clear French voices, two texts each: 6 of 6, also when
the browser asks for English only. The old rule, the first 2.5 s alone, took one of them for Portuguese. The Spanish and
Swedish reviews are recognised as such. Of the three Norwegian reviews one, with a voice that Whisper hardly understands,
was written down as something like Swedish in Chromium and Firefox. The marks were right, the words were not. The person can
choose the language in the panel.

On the tuning part, ten performances of each review (`replay.mjs`), before circling went: every one of 320 clicks, 0.06
wrong marks a minute.

### Do the uncertain hints help an agent?

- Two whole runs with Claude Code (Sonnet) in a small React project, with the skill and over MCP. In the first it changed
  the headline and the button that were meant, asked for the new price of the bread that was meant, and ignored the one
  hint, which was noise. In the second nobody had clicked and one hint of four was there: it asked for a review with
  clicks and changed nothing.
- 34 hints from 26 tuning reviews in one question, with the skill's text: it used all 21 that were right and ignored all 13
  that were not. Few hints, synthetic idle movement and one model, but no sign that they mislead.
- What confused the agent: with an older pointsay still running for the same page, it waited at that one. Now a second
  start points to the first, and the newest counts. It also told people to point, so the texts now say to click.

### Does an agent do the right thing with it?

30 December 2026. Six spoken reviews of a small React site (`test/agent/app`), 24 wishes in all, such as "this button should be green, just this one".
The site has much that looks alike: six cards with the same button, three prices of €40. The reviews went through the real thing: a computer-made
voice, clicks in Chromium, speech recognition. Each time a fresh copy of the site and one message went to Codex, which could not ask back. Then a
script looked at the page in a browser: was the wish carried out, and was what looks alike left alone?

| | GPT-6.3 Astra | GPT-6 Luna (small) |
|---|---|---|
| A typed message, carefully worded | 72 of 72 | 139 of 144 (97 %) |
| **pointsay, as from 0.2.0** | not run again | **124 of 144 (86 %)** |
| pointsay 0.1.3 | 69 of 72 (96 %) | 237 of 288 (82 %) |
| pointsay before that | 69 of 72 (96 %) | 110 of 144 (76 %) |
| The same words without the marks | 51 of 72 (71 %) | 70 of 144 (49 %) |

- **A good typed message is the best there is.** These were typed by a model that saw the page with the things in boxes, but not the code. Each names four or
  five things so that nobody can mistake them, in about 33 words. People in a hurry type less well; that was not measured. What pointsay saves is
  having to describe each thing.
- **All three misses of the large model are one misheard word.** "We close at four that day" came out as "we close it for that day", and it closed the shop.
- The small model took "this label should be read" at its word, where "red" had been said, and changed every button where one was meant. Our skill warns of both,
  but who copies the text has no skill. Since 0.1.3 two lines in the text say it. They were written after seeing these mistakes and tried on the same
  reviews, so on others they may help less.
- Each review was recorded once. The browser hands over sound a little differently each time: recorded again, that "red" was heard right.
- In 10 of 144 runs the small model changed nothing and said that it was done, at least once with every kind of message. Those runs count as wrong.
- Even without marks the large model guessed most of it. On a larger site that should be harder. That is the next thing to measure, with real voices.

To do it again, with Codex logged in:

    cp -r test/agent/app /tmp/app && (cd /tmp/app && npm install)
    node test/agent/run.mjs /tmp/app test/agent/messages results.json gpt-6.3-astra 3
    node test/agent/compare.mjs results.json          # or test/agent/results.json, which has all of ours

**Does it help to say where a shared component is used (0.2.0)?** Not shown. On 1 January 2027 the small model got 124 of 144 right with it and 113 without, side by
side. But the same text without it had got 124 two days before, and in a round of the same size with the text from before 0.1.3 it was 117 against 116. So chance alone moves
this number by eight points. The site has fifteen small files, where a search finds the place just as well. It was kept because it costs little.

In `results.json` and `messages`, `before` is pointsay without the two lines, `pointsay` is 0.1.3, and `used` is 0.2.0. `spoken.json` has what is said, `record.mjs` plays it to pointsay, `type.mjs` has the messages typed, `judge.mjs` looks at the page.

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
  Firefox loses 0.1 to 0.25 s with its own simulated microphone, if it may start sound by itself. By default it did not,
  and neither did WebKit: everything said on the new page until the next click or key is lost then. The page asks for that
  click, at once in Firefox and after 1.5 s in WebKit. By their own rules both are easier on pages that use a real
  microphone. That could not be tried here.

**In the page itself (the demo, `demo/`).** One thread, no graphics card, the 9.4 s in `test/sounds/bakery.wav`: 3.3 s in Chromium and 3.1 s in
Mozilla's Firefox 162. Playwright's own build of Firefox needs 23 s for the same, so its time says nothing about a visitor's. The demo leaves out
what needs a server: a page load within a recording, source maps and waiting agents. Its shop is built with React 18, which writes the file and
the line into the page.

## Frameworks

Small real apps, each run behind the proxy: right file and line for four elements, hot reload, a quiet console.
`node test/apps/run.mjs NAME`.

| | file | line | component | hot reload |
|---|---|---|---|---|
| React 19.3, Vite 8 | yes | yes | yes | yes |
| React 18, Vite 6 | yes | yes | yes | yes |
| React 19 with Radix and MUI, the shadcn way | yes | yes | yes | yes |
| Next.js 16.5, Turbopack and webpack, server and client components | yes | yes | yes | yes |
| Vue 3, Vite 8 | yes | when only one tag in the file can be it | yes | yes |
| Svelte 5, Vite 8 | yes | yes | no | yes |
| Astro 5 and 7 | yes | yes | no | yes (Astro loads the page again) |

Run again on 28 December, one at a time, on the code of 13377d1: 54 of 54 checks right. All in Chromium. React 19 and Next.js also in Firefox, fully, and in WebKit the day before, where Next.js gives only the component:
Safari leaves the place out of its stacks for server components and for the outermost element of a component.

**Parts from packages, and where a shared component is used (1 January 2027, 0.2.0).** Until then, an element that Radix or MUI had made came
without any file: three of six in `test/apps/react19-library`. Now all six are right in Chromium and Firefox. In WebKit three are, and the other
three say the component and where it is used (`in Button, used in src/Order.tsx:6`), but not the component's own file.
All the apps above ran again that day in Chromium, with the right place of use for what stands in a component.
Astro does not say where a component is used.

Production builds have no traces, so there only the element is known. Not tried: Nuxt, SvelteKit, Remix, Angular (no
source), Solid (no source), monorepos.

## Weak or missing

- **A second recording starts late in Firefox**: 1 to 2 s when another one ended shortly before, with the silent sound card
  used here. pointsay shows that it is ready only when sound runs, so nothing is lost by those who wait for that.
- Tests that failed now and then in Firefox and looked like words lost before a page load came from this too: the simulated
  microphone gave up waiting after 1 s and said that it had begun. Now it says so when it has, and the tests passed three
  times out of three on GitHub's machines, where they had failed. That proves the cause of the last failures, not of each
  earlier one.
- The same lateness once cut off the end of a review in Firefox without any page load. pointsay waited a fixed 0.18 s for
  the last word after stop; now it waits until the sound has come as far as the moment of the press, at most a second.

- **Real people: one first try so far**, on 28 December, in Safari 27.3 on a Mac. Sixteen seconds and one sentence, heard right; microphone, clicks, panel and
  sending worked. Clicking back and forth in silence afterwards gave the same two marks again and again, which is fixed. That is not a measurement. WebKit here is Playwright's on Linux. Safari may ask for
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
- A click is kept from the page while somebody talks, but only a press with a mouse, pen or finger. A page that acts on
  `touchstart` still gets that.
- The button covers what is in its corner of the page. It can be dragged to the other side. Until 30 December 2026 the text
  beside it swallowed clicks as well, in a corner where footers have their icons. Now it lets them through and fades.
- Nothing leaves the computer: one test watches the page's requests. Another refuses and notes every connection of the
  server, its speech worker and `pointsay mcp`, during a whole review with a page that names hostile addresses: only the
  dev server and the place of the model were asked. Watched once from outside too (`strace`): only 127.0.0.1.
- Reviews are kept in memory only and end with the command.
