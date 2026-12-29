/** Gives a browser a microphone that plays a WAV file, in the same way for Chromium, Firefox and WebKit. */
import { readFile } from 'node:fs/promises';

/**
 * `window.microphoneBegan` is the moment the file began to play, in milliseconds since 1970. After a page load the
 * file goes on where it is by then, as a person would.
 */
export async function giveMicrophone(context, file) {
  const sound = file ? (await readFile(file)).toString('base64') : '';
  await context.addInitScript(sound => {
    // On the prototype: WebKit may throw the object itself away and make a new one.
    MediaDevices.prototype.getUserMedia = async () => {
      const audio = new AudioContext();
      const destination = audio.createMediaStreamDestination();
      if (sound) {
        const bytes = Uint8Array.from(atob(sound), letter => letter.charCodeAt(0));
        const source = audio.createBufferSource();
        source.buffer = await audio.decodeAudioData(bytes.buffer);
        source.connect(destination);
        // Time may begin to run much later than asked: Firefox needs 1.6 s when another page had sound before, and without
        // a press it never does. The sound begins only then, and says so only then.
        let waited = 0;
        const start = () => {
          if (audio.state === 'closed') return;
          if (!audio.currentTime) {
            // After a page load WebKit now and then forgets that it was asked, and all of the page would be silent.
            if (++waited % 10 === 0) void audio.resume();
            return void setTimeout(start, 10);
          }
          const now = performance.timeOrigin + performance.now();
          const began = Number(sessionStorage.microphoneBegan ??= now + 100);
          window.microphoneBegan = began;
          const late = (now - began) / 1000;
          source.start(late < 0 ? audio.currentTime - late : 0, Math.max(0, late));
        };
        void audio.resume();
        start();
      }
      return destination.stream;
    };
  }, sound);
}
