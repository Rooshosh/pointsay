---
name: pointsay
description: Get a spoken review of a web page from the user, with the exact element and source file behind every "this" and "over there". Use when the user wants to look at a page and say what to change, when their description leaves open which element they mean, or after you changed how a page looks and want to know what they think.
---

# pointsay

The user talks about their page while pointing at it. You get their words, with numbered marks for what they pointed at.

## Ask for a review

1. The dev server has to run. Start pointsay in front of it, in the background and from the project's folder, so that paths come out right:

       npx pointsay http://localhost:3000

   It opens the page. Leave it running; it can be used for as many reviews as the user likes.
2. Tell the user in one sentence: press the yellow button in the corner (or Alt+S), talk and point, press again.
3. Call `wait_for_review`. If it says that there is no review yet, call it again while the user is still busy. Without the MCP tools, ask the user to press "Copy for your agent" and paste.

Do not ask for a review when the request is clear already.

## Read a review

    Okay, so I think we should make [1] this button a lot bigger, and [2] this heading is way too heavy.

    [1] button.order "Order for tomorrow"
        src/components/Hero.tsx:42 (Hero)
        main > section.hero > button.order   at 312,540, 148 × 36   font 14px/20px 500, padding 8px 14px

- A mark stands where the user pointed while speaking. It can be a word or two off, so read the sentence as a whole.
- A mark can also be an accident: the pointer came to rest somewhere. If the words do not fit the element, trust the words.
- The words come from speech recognition. "Read" may be "red". Names and numbers are the likeliest to be wrong; the element's own text helps.
- The file and line are where the element is written. If that is a shared component, look at who uses it before you change it for everybody.
- Sizes and fonts are what the browser showed, so you know what "bigger" starts from.
- No source line means that none was found. Search for the text or the class.

Do everything that was asked for, then say in a few words what you did for each number. If two readings of a remark would lead to different work, ask about that one and do the rest.
