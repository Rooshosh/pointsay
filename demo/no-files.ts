/** There are no files and no dev server behind the demo page. React 18 writes the source into the page, so none is needed. */
export const existsSync = () => false;
export const realpathSync = (path: string) => path;
export const readFile = () => Promise.reject(new Error('No files here'));
export const fileURLToPath = (url: URL | string) => new URL(url).pathname;
export const isAbsolute = (path: string) => path.startsWith('/');
export const join = (...parts: string[]) => parts.join('/').replace(/\/+/g, '/');
export const dirname = (path: string) => path.replace(/\/[^/]*$/, '') || '/';
export const relative = (from: string, to: string) => (to.startsWith(from) ? to.slice(from.length).replace(/^\//, '') : `../${to}`);
export const fetchText = readFile;
export const readMap = async () => undefined;
