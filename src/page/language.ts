/** @returns the code that Whisper has for a language of the browser, such as `no` for `nb-NO` */
export function whisperCode(tag: string): string {
  const code = tag.toLowerCase().split('-')[0];
  return { nb: 'no', fil: 'tl', jv: 'jw' }[code] ?? code;
}
