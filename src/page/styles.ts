/** Yellow as a marker pen, on warm black. The speech bubble that points is the mark, the button and the logo. */
export const css = `
:host {
  all: initial !important;
  position: fixed !important; inset: 0 !important; z-index: 2147483647 !important;
  display: block !important; pointer-events: none !important; contain: layout style !important;
  --ink: #17150f; --ink-2: #262318; --ink-3: #3a3627; --paper: #f7f2e6; --soft: #aca590; --yellow: #ffd02e; --red: #ff7a5c;
  --sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Source Serif 4", Georgia, serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --spring: cubic-bezier(.2, 1.5, .4, 1);
  color: var(--paper) !important; font: 13px/1.45 var(--sans) !important; color-scheme: dark !important;
  -webkit-font-smoothing: antialiased !important;
}
@media print { :host { display: none !important } }
* { box-sizing: border-box; margin: 0 }
button { all: unset; box-sizing: border-box; cursor: pointer; pointer-events: auto }
button:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--yellow); outline-offset: 2px }
svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }

/* The corner with everything in it */
.dock { position: absolute; right: 20px; bottom: 20px; display: flex; flex-direction: column; align-items: flex-end; gap: 12px }
.dock.left { right: auto; left: 20px; align-items: flex-start }
.row { display: flex; align-items: center; gap: 10px }
.left .row { flex-direction: row-reverse }

/* The bubble */
.bubble { display: block; width: 20px; height: 20px; background: var(--yellow); border-radius: 50% 50% 50% 3px }
.talk {
  position: relative; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; touch-action: none;
  background: var(--ink); box-shadow: 0 0 0 1px rgb(255 255 255 / .14), 0 2px 6px rgb(0 0 0 / .25), 0 10px 28px rgb(0 0 0 / .28);
  transition: transform .25s var(--spring), background .2s;
}
.talk:hover { transform: scale(1.07) }
.talk:active { transform: scale(.96) }
.talk .bubble { transition: transform .3s var(--spring), border-radius .2s, background .2s, width .2s, height .2s }
.talk:hover .bubble { transform: rotate(-12deg) scale(1.1) }
.talk::before { content: ""; position: absolute; inset: 0; border-radius: 50%; background: var(--yellow); opacity: 0; z-index: -1 }
.recording .talk { background: var(--yellow) }
.recording .talk .bubble { background: var(--ink); border-radius: 4px; width: 16px; height: 16px; transform: none }
.recording .talk::before { opacity: .38; transform: scale(calc(1 + var(--level, 0) * .85)); transition: transform .09s linear }
.working .talk .bubble { animation: think 1s ease-in-out infinite }
@keyframes think { 50% { transform: translateY(-5px) rotate(-10deg) } }

/* What it says next to the button */
.note {
  background: var(--ink); transition: opacity .15s; border-radius: 14px; padding: 9px 14px; max-width: 320px; color: var(--paper);
  box-shadow: 0 0 0 1px rgb(255 255 255 / .1), 0 8px 24px rgb(0 0 0 / .25); animation: rise .25s ease-out;
}
.note.small { white-space: nowrap }
.note.bad { pointer-events: auto }
.note.aside { opacity: .1 }
.note b { font-weight: 600 }
.note .time { font-variant-numeric: tabular-nums; font-weight: 600 }
.note .soft, .soft { color: var(--soft) }
.note.bad { box-shadow: 0 0 0 1.5px var(--red), 0 8px 24px rgb(0 0 0 / .25) }
kbd { font: 600 11px/1 var(--sans); background: var(--ink-3); border-radius: 4px; padding: 2px 5px }
.bar { height: 4px; border-radius: 2px; background: var(--ink-3); margin-top: 8px; overflow: hidden }
.bar i { display: block; height: 100%; background: var(--yellow); border-radius: 2px; transition: width .2s }
@keyframes rise { from { opacity: 0; transform: translateY(8px) } }

/* The review */
.panel {
  pointer-events: auto; width: min(420px, calc(100vw - 40px)); max-height: min(620px, calc(100vh - 110px));
  display: flex; flex-direction: column; background: var(--ink); border-radius: 18px; overflow: hidden;
  box-shadow: 0 0 0 1px rgb(255 255 255 / .1), 0 4px 12px rgb(0 0 0 / .2), 0 24px 64px rgb(0 0 0 / .4); animation: rise .35s var(--spring);
}
.head { display: flex; align-items: center; gap: 8px; padding: 14px 12px 0 20px; color: var(--soft); font-size: 12px }
.head .grow { flex: 1 }
.quiet { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--soft) }
.quiet:hover { background: var(--ink-3); color: var(--paper) }
.language {
  all: unset; pointer-events: auto; cursor: pointer; max-width: 130px; text-align: right; padding: 4px 8px; border-radius: 8px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--soft);
}
.language:hover, .language:focus-visible { background: var(--ink-3); color: var(--paper) }
.language option { background: var(--ink); color: var(--paper) }
.scroll { overflow: auto; overscroll-behavior: contain; padding: 6px 20px 16px; scrollbar-width: thin; scrollbar-color: var(--ink-3) transparent }
.said { font: 20px/1.6 var(--serif); letter-spacing: -.003em; padding-bottom: 16px; overflow-wrap: anywhere }
.word { border-radius: 4px; padding: 1px 0; cursor: text; outline-offset: 1px }
.word:hover { background: var(--ink-3) }
.field { all: unset; background: var(--paper); color: var(--ink); border-radius: 4px; padding: 0 5px; max-width: 100%; box-sizing: content-box; field-sizing: content }

.pin {
  display: inline-grid; place-items: center; min-width: 21px; height: 21px; padding: 0 4px; background: var(--yellow); color: var(--ink);
  font: 700 12px/1 var(--sans); font-variant-numeric: tabular-nums; border-radius: 11px 11px 11px 3px; letter-spacing: 0;
}
.said .pin { vertical-align: 2px; margin: 0 1px; cursor: default; transition: transform .2s var(--spring) }
.said .pin.lit, .said .pin:hover { transform: scale(1.18) }

.things { list-style: none; padding: 0; border-top: 1px solid var(--ink-3) }
.thing { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: start; padding: 10px 8px; margin: 0 -8px; border-radius: 10px }
.thing { position: relative }
.thing + .thing::before { content: ""; position: absolute; top: 0; left: 8px; right: 8px; height: 1px; background: var(--ink-2) }
.none { padding: 12px 0 0; color: var(--soft) }
.thing.lit { background: var(--ink-2) }
.thing .pin { margin-top: 1px }
.thing .what { min-width: 0 }
.thing .what div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.thing .name { font-weight: 600 }
.thing .where { font: 11.5px/1.6 var(--mono); color: var(--soft); direction: rtl; text-align: left }
.thing .where bdi { direction: ltr }
.thing .where.file { color: var(--yellow) }
.thing .quiet { opacity: 0; width: 24px; height: 24px }
.thing:hover .quiet, .thing .quiet:focus-visible { opacity: 1 }

.foot { display: flex; align-items: center; gap: 8px; padding: 12px 14px 14px 20px; background: var(--ink-2) }
.foot .state { flex: 1; color: var(--soft); font-size: 12px }
.act { border-radius: 10px; padding: 9px 14px; font-weight: 600; background: var(--ink-3); color: var(--paper); white-space: nowrap; transition: transform .15s }
.act:hover { background: #4a4533 }
.act:active { transform: scale(.97) }
.act.main { background: var(--yellow); color: var(--ink) }
.act.main:hover { background: #ffdc5e }

/* On the page itself */
.over { position: absolute; inset: 0; overflow: hidden }
.frame {
  position: absolute; left: 0; top: 0; border-radius: 6px; will-change: transform;
  box-shadow: 0 0 0 2px var(--yellow), 0 0 0 3px rgb(23 21 15 / .55); transition: background .15s, box-shadow .15s;
}
.frame .pin { position: absolute; left: -2px; top: -23px; height: 23px; min-width: 23px; box-shadow: 0 0 0 1px rgb(23 21 15 / .55), 0 2px 6px rgb(0 0 0 / .25); animation: pop .35s var(--spring) backwards }
.frame.below .pin { top: 2px; left: 2px; border-radius: 11px 3px 11px 11px }
.frame.lit { background: rgb(255 208 46 / .16); box-shadow: 0 0 0 3px var(--yellow), 0 0 0 4px rgb(23 21 15 / .7) }
.frame.caught { box-shadow: 0 0 0 2px var(--yellow), 0 0 0 3px rgb(23 21 15 / .4); animation: caught .45s ease-out }
.frame.caught .bubble { position: absolute; left: -2px; top: -18px; width: 17px; height: 17px; box-shadow: 0 0 0 1px rgb(23 21 15 / .55), 0 2px 6px rgb(0 0 0 / .25); animation: pop .35s var(--spring) }
.frame.caught.below .bubble { top: 2px; left: 2px }
@keyframes pop { from { transform: scale(0); transform-origin: 0 100% } }
@keyframes caught { from { background: rgb(255 208 46 / .5) } }

@media (prefers-reduced-motion: reduce) { *, *::before { animation-duration: .01s !important; transition-duration: .01s !important } }
`;

/** For the page itself while somebody talks: the pointer is the bubble, since a click means something else now. */
const BUBBLE =
  "%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M2 2h10a10 10 0 1 1-10 10z' " +
  "fill='%23ffd02e' stroke='%2317150f' stroke-width='1.5' stroke-linejoin='round'/%3E%3C/svg%3E";
export const pointingCss = `*, *::before, *::after { cursor: url("data:image/svg+xml,${BUBBLE}") 2 2, crosshair !important }`;
