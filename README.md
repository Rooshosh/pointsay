# pointsay

Talk about your web page while you click on what you mean. Your coding agent gets your words, with the exact element and
source file behind every "this".

![Somebody says "This button is far too small. This heading is shouting, make it lighter. And this one sells best, so put it first", clicking each thing. The words appear with numbered marks, go to Claude Code, and the page changes](https://raw.githubusercontent.com/Rooshosh/pointsay/main/docs/demo.gif)

**[Try it in your browser](https://rooshosh.github.io/pointsay/)** on a made-up shop, with nothing to install. On your own site:

```sh
npx pointsay http://localhost:3000
```

That opens your page with a round button in the corner. Press it, talk, click what you mean, and press it again. Your
agent gets this:

```
# Spoken review of http://localhost:3000/ (1200 × 750), 10 s
The words come from speech recognition: one that makes no sense may stand for one that sounds like it.
A file named below can be a shared component. Then change only the one that is meant.

[1] This button is far too small. [2] This heading is shouting, make it lighter. And [3] this one sells best,
so put it first.

[1] button.order "Order for tomorrow"
    src/Hero.jsx:6 (Hero)
    main > section.hero > button.order   at 64,251, 145 × 30   font 13px/normal 400, padding 6px 12px

[2] h1 "Bread worth getting up for"
    src/Hero.jsx:4 (Hero)
    main > section.hero > h1   at 64,127, 727 × 62   font 56px/61.6px 900

[3] svg.picture "Cinnamon bun"
    src/Pictures.jsx:2 (Plate)
    section#menu > article.card:nth-child(2) > svg.picture   at 431,326, 338 × 178
```

Works with Claude Code, Codex, Cursor or anything that takes text, in any browser, on any site you can run or open. The speech recognition runs
on your own computer. No account, no extension, nothing to change in your code.

## Use it

You need Node 20 or later. The first time, it fetches the speech model (80 MB).

- **While you talk, a click only marks.** A double-click opens the link or presses the button. Selecting text marks the text.
- The button is also on <kbd>Alt</kbd>+<kbd>S</kbd> (<kbd>⌥</kbd>+<kbd>S</kbd> on a Mac). You can go on to another page of the site and keep talking.
- Afterwards you see your words with the marks in them. Click a word to correct it, or remove a mark.
- Press **Copy for your agent**, or let the agent wait for it:

```sh
claude mcp add pointsay -- npx -y pointsay mcp
codex mcp add pointsay -- npx -y pointsay mcp
```

Other MCP clients: command `npx`, arguments `-y pointsay mcp`. Then say "ask me for a review of the page". There is also [a skill](skills/pointsay/SKILL.md)
that teaches an agent when to ask and how to read the answer: `npx skills add Rooshosh/pointsay`.

`npx pointsay` without an address finds the dev server that is running. `npx pointsay --help` has the rest, for example `--language no` and, for a dev server on
another computer, `--address`.

## What it finds

| | Element | File and line |
|---|---|---|
| React 18 and 19, with Vite | yes | yes |
| Parts from Radix, shadcn/ui or MUI | yes | the place in your code that uses them |
| Next.js 16 | yes | yes (in Safari's engine only the component's name) |
| Svelte 5, Astro 5 and 7 | yes | yes |
| Vue 3 | yes | the file; the line when only one tag in it can be meant |
| Anything else, or a finished site | yes | no |

A shared component also says where it is used: `src/Button.jsx:3 (Button), used in src/Services.jsx:15 (Services)`.

pointsay stands between your browser and your dev server and adds one script to the page. Hot reload and streaming go on as before.

## How well it works

Measured with 39 spoken reviews that it had never heard, with 107 things pointed at, in Chromium, Firefox and WebKit:

- 95 % of the clicks ended up on the right element.
- 0.3 marks a minute were wrong.
- The mark stands within one word of the right place in 86 to 90 % of cases, and on the exact word about half the time. Agents cope with that; so will you.

And does the agent then change the right thing? 24 wishes for a small React site that is full of look-alikes, carried out by Codex and judged in a browser:

| What the agent got | GPT-6.3 Astra | GPT-6 Luna (small) |
|---|---|---|
| The spoken words alone | 71 % right | 49 % |
| **pointsay: the words with the marks** | **96 %** | **86 %** |
| A typed message that carefully names each thing | 100 % | 97 % |

So it comes close to a careful message without you having to write one. All that the large model missed was one word heard wrong, so look at the text before you send it.

**The voices were computer-made and the movements simulated.** Real people will differ. [How it was measured](docs/NOTES.md), including what went wrong.

Why clicks, and not just pointing? The first version marked everything the pointer rested on. On four hours of real recordings of one person talking about web pages, that would have
made 18 marks a minute.

## Private by default

- Your voice goes from the browser to pointsay on your computer, and no further. The only thing it fetches is the speech model, from Hugging Face.
- What you type into fields is never recorded.
- It listens on 127.0.0.1 only, and other web pages cannot read your reviews.
- No telemetry.

What your agent then does with the text is between you and your agent.

## Limits

- Speech recognition gets words wrong, above all names, strong accents and noisy rooms. English works best; it knows about 100 languages. `--model small` is more exact and slower.
- After a page load, Firefox and Safari may want one click before they listen again. The last half second before a page load can be lost when the computer is busy.
- A login that sends you back to the dev server's own address leaves pointsay behind. Go back to its address.
- Something inside an `<iframe>` is seen as the iframe.
- For drawing on the page, or typing notes, [Agentation](https://github.com/benjitaylor/agentation) is a good tool. For talking about apps other than web pages, on a Mac, look at [Deiko](https://github.com/maddy30445r/deiko).

## In the clip

A real review of a real Vite and React page, carried out by Claude Code, with the waiting cut out. The voice is computer-made, and the cursor and the
white captions were added so that you can follow without sound.

[Design and reasons](DESIGN.md) · MIT licence · [what is in the package](NOTICE)
