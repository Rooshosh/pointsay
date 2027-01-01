---
name: pointsay
description: Get a spoken review of a web page from the user, with the exact element and source file behind every "this" and "over there". Use when the user wants to look at a page and say what to change, when their description leaves open which element they mean, or after you changed how a page looks and want to know what they think.
---

# pointsay

The user talks about their page and clicks what they mean. You get their words, with a numbered mark at each click.

## Ask for a review

1. The dev server has to run. Start pointsay in front of it, in the background and from the project's folder, so that paths come out right:

       npx pointsay http://localhost:3000

   It opens the page. Leave it running; it can be used for as many reviews as the user likes.
2. Tell the user in one sentence: press the yellow button in the corner (or Alt+S), talk and click what you mean, press again. While they talk, a click only marks; a double-click opens links and presses buttons.
3. Call `wait_for_review`. If it says that there is no review yet, call it again while the user is still busy. Without the MCP tools, ask the user to press "Copy for your agent" and paste.

Do not ask for a review when the request is clear already.

## Read a review

    Okay, so I think we should make [1] this button a lot bigger, and [2] this heading is way too heavy.

    [1] button.order "Order for tomorrow"
        src/components/Hero.tsx:42 (Hero)
        main > section.hero > button.order   at 312,540, 148 × 36   font 14px/20px 500, padding 8px 14px

- A mark stands where the user clicked while speaking. It can be a word or two off, so read the sentence as a whole.
- "Not clicked, the pointer only rested here" is a hint and no more. Use it when the words clearly point at something ("this headline") and there is no mark for it. Otherwise ignore it, and never change something only because it is listed there.
- If "this" has neither a mark nor a hint that fits, ask which one, or ask for another review with clicks.
- The words come from speech recognition. "Read" may be "red". Names and numbers are the likeliest to be wrong; the element's own text helps.
- The file and line are where the element is written. `Button.tsx:5 (Button), used in Shop.tsx:12 (Shop)` means a shared component: a change in the first file changes it everywhere, so for "just this one" change the second.
- Sizes and fonts are what the browser showed, so you know what "bigger" starts from.
- No source line means that none was found. Search for the text or the class.

The page behind pointsay updates by itself when you save, so the user can look and talk again right away.

Do everything that was asked for. If you have a browser, look at the page before you say that it is done: a slip in one line of CSS can break what the user is looking at. Then say in a few words what you did for each number. If two readings of a remark would lead to different work, ask about that one and do the rest.
