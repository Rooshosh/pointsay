/** The parts of the page script that tests want to call one by one. */
import { describe, pathTo } from '../../src/page/describe.js';
import { elementAt } from '../../src/page/dom.js';
import { readStack } from '../../src/page/frameworks.js';
import { isBackdrop, isSmall, meant } from '../../src/page/meaning.js';

Object.assign(window, { parts: { describe, elementAt, isBackdrop, isSmall, meant, pathTo, readStack } });
