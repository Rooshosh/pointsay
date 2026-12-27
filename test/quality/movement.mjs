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

/**
 * @param review from reviews.json
 * @param boxes the place of each selector on the page
 * @returns where the pointer is, in seconds from the start of the sound. Samples come only while it moves.
 */
export function movement(review, boxes, seed) {
  const random = dice(`${review.id} ${seed}`);
  const between = (low, high) => low + (high - low) * random();
  const samples = [];
  let time = 0;
  // Where the hand happened to be, usually nothing in particular.
  let place = { x: between(300, 1100), y: between(740, 880) };
  samples.push({ time, ...place });

  const travel = (to, arrives) => {
    const from = place;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const begins = Math.max(time + 0.02, arrives - Math.min(0.75, 0.18 + length / 1800) * between(0.8, 1.25));
    // Now and then a hand hesitates on its way.
    const stopAt = random() < 0.2 ? between(0.3, 0.7) : undefined;
    const pause = stopAt ? between(0.08, 0.17) : 0;
    const lasts = Math.max(0.12, arrives - begins - pause);
    const bend = between(-0.12, 0.12) * length;
    let paused = false;
    for (let done = 0; done < 1; done += EVERY / lasts) {
      const eased = done ** 3 * (10 - 15 * done + 6 * done ** 2);
      if (stopAt && eased > stopAt) paused = true;
      const side = Math.sin(Math.PI * eased) * bend;
      samples.push({
        time: begins + done * lasts + (paused ? pause : 0),
        x: from.x + (to.x - from.x) * eased - (side * (to.y - from.y)) / (length || 1),
        y: from.y + (to.y - from.y) * eased + (side * (to.x - from.x)) / (length || 1),
      });
    }
    time = Math.max(arrives, begins + lasts + pause);
    place = to;
    samples.push({ time, ...to });
  };

  review.points.forEach((point, index) => {
    const box = boxes[point.selector];
    // The first performance is the one in the file; others point at other places and at other moments.
    const shift = seed ? between(-0.2, 0.2) : 0;
    const inside = (value, size) => Math.min(Math.max(value, Math.min(4, size / 3)), size - Math.min(4, size / 3));
    const to = { x: box.x + inside(point.x * box.width, box.width), y: box.y + inside(point.y * box.height, box.height) };
    travel(to, Math.max(time + 0.15, point.settles + shift));

    const next = review.points[index + 1];
    const leaves = Math.min(next ? next.settles - 0.5 : review.seconds, time + between(0.6, 1.6));
    const reach = { x: Math.min(40, box.width * 0.3), y: Math.min(12, box.height * 0.2) };
    for (let begins = time; point.how !== 'still' && time < leaves; time += EVERY) {
      const phase = (time - begins) * 2 * Math.PI * 1.4;
      const x = to.x + (point.how === 'underline' ? Math.sin(phase) * reach.x : Math.sin(phase) * Math.min(9, reach.x));
      const y = to.y + (point.how === 'underline' ? 0 : Math.cos(phase * 1.3) * Math.min(7, reach.y));
      const clamp = (value, low, size) => Math.min(Math.max(value, low + 2), low + size - 2);
      place = { x: clamp(x, box.x, box.width), y: clamp(y, box.y, box.height) };
      samples.push({ time, ...place });
    }
    for (; point.how === 'still' && time < leaves; time += between(0.05, 0.4)) {
      samples.push({ time, x: to.x + between(-1.5, 1.5), y: to.y + between(-1.5, 1.5) });
    }
    // With time to spare, some hands wander off and come to rest anywhere.
    if ((next?.settles ?? review.seconds) - time > 1.8 && random() < 0.4) travel({ x: between(60, 1380), y: between(60, 860) }, time + between(0.4, 0.7));
  });
  return samples;
}
