/** Moves a pointer the way a person might while saying a review. Every seed gives another performance of it. */

/** Small and repeatable (mulberry32). */
export function dice(seed) {
  let state = [...seed].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const EVERY = 1 / 60;
const PAGE = { width: 1440, height: 900 };

/**
 * How long an idle pointer rests, in seconds: share of rests, longest of them. Measured on one person, about four hours
 * of talk about pages, not told to point: 29 rests a minute, quartiles 0.28, 0.43 and 0.84 s, 90 % under 2.1 s, 40 % over
 * 0.5 s, 18 % over 1 s. The longest value is set so that the pointer has been still for over 3 s half of the time.
 */
const RESTS = [
  [0, 0.2],
  [0.25, 0.28],
  [0.5, 0.43],
  [0.6, 0.5],
  [0.75, 0.84],
  [0.824, 1],
  [0.9, 2.1],
  [1, 40],
];

const EDGES = 0.15;

function restLength(share) {
  const i = RESTS.findIndex(([upTo]) => share <= upTo) || 1;
  const [[low, from], [high, to]] = [RESTS[i - 1], RESTS[i]];
  return from * (to / from) ** ((share - low) / (high - low));
}

/**
 * @param review from reviews.json
 * @param boxes the place of each selector on the page
 * @returns where the pointer is, in seconds from the start of the sound, and where it is pressed. Samples come only
 *   while it moves. Whenever the person has nothing to point at, the hand wanders and rests as measured.
 */
export function movement(review, boxes, seed) {
  const random = dice(`${review.id} ${seed}`);
  const between = (low, high) => low + (high - low) * random();
  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
  const samples = [];
  let time = 0;
  let place = { x: between(100, 1300), y: between(100, 850) };
  samples.push({ time, ...place });

  const travel = (to, begins, lasts) => {
    const from = place;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const bend = between(-0.12, 0.12) * length;
    for (let done = 0; done < 1; done += EVERY / lasts) {
      const eased = done ** 3 * (10 - 15 * done + 6 * done ** 2);
      const side = Math.sin(Math.PI * eased) * bend;
      samples.push({
        time: begins + done * lasts,
        x: from.x + (to.x - from.x) * eased - (side * (to.y - from.y)) / (length || 1),
        y: from.y + (to.y - from.y) * eased + (side * (to.x - from.x)) / (length || 1),
      });
    }
    time = begins + lasts;
    place = to;
    samples.push({ time, ...to });
  };

  /** Usually a short way, now and then across the page. Which way and how far is a guess. */
  const wander = until => {
    while (time < until) {
      // The start and the end of each movement still count as rest, about this long.
      const stay = Math.min(until, time + Math.max(0.05, restLength(random()) - EDGES));
      for (time += between(0.05, 0.4); time < stay; time += between(0.05, 0.6)) {
        samples.push({ time, x: place.x + between(-1.5, 1.5), y: place.y + between(-1.5, 1.5) });
      }
      time = stay;
      const length = 20 * 30 ** random();
      const angle = between(0, 2 * Math.PI);
      const to = {
        x: clamp(place.x + Math.cos(angle) * length, 5, PAGE.width - 5),
        y: clamp(place.y + Math.sin(angle) * length, 5, PAGE.height - 5),
      };
      const lasts = between(0.15, 0.3) + length / 2500;
      if (time + lasts > until) return;
      travel(to, time, lasts);
    }
  };

  review.points.forEach((point, index) => {
    const box = boxes[point.selector];
    const shift = seed ? between(-0.2, 0.2) : 0;
    const inside = (value, size) => clamp(value, Math.min(4, size / 3), size - Math.min(4, size / 3));
    const to = { x: box.x + inside(point.x * box.width, box.width), y: box.y + inside(point.y * box.height, box.height) };
    const arrives = Math.max(time + 0.15, point.settles + shift);
    const length = Math.hypot(to.x - place.x, to.y - place.y);
    wander(arrives - (0.2 + length / 1800) * 1.25);
    const way = Math.hypot(to.x - place.x, to.y - place.y);
    const lasts = Math.max(0.12, Math.min(arrives - time - 0.02, Math.min(0.75, 0.18 + way / 1800) * between(0.8, 1.25)));
    travel(to, Math.max(time, arrives - lasts), lasts);

    const next = review.points[index + 1];
    const leaves = Math.min(next ? next.settles - 0.5 : review.seconds, time + between(0.6, 1.6));
    if (point.how === 'click') {
      time += between(0.08, 0.4);
      samples.push({ time, ...to, press: true });
      time += 0.05;
    }
    const reach = { x: Math.min(40, box.width * 0.3), y: Math.min(12, box.height * 0.2) };
    const moves = point.how === 'wiggle' || point.how === 'underline';
    for (const begins = time; moves && time < leaves; time += EVERY) {
      const phase = (time - begins) * 2 * Math.PI * 1.4;
      const x = to.x + (point.how === 'underline' ? Math.sin(phase) * reach.x : Math.sin(phase) * Math.min(9, reach.x));
      const y = to.y + (point.how === 'underline' ? 0 : Math.cos(phase * 1.3) * Math.min(7, reach.y));
      place = { x: clamp(x, box.x + 2, box.x + box.width - 2), y: clamp(y, box.y + 2, box.y + box.height - 2) };
      samples.push({ time, ...place });
    }
    for (; !moves && time < leaves; time += between(0.05, 0.4)) {
      samples.push({ time, x: to.x + between(-1.5, 1.5), y: to.y + between(-1.5, 1.5) });
    }
  });
  wander(review.seconds);
  return samples;
}
