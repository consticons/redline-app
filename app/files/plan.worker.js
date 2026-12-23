// Reads a plan away from the page, a very detailed one can take several seconds.
import { understand } from './understand.js';

onmessage = ({ data }) => { try { postMessage(understand(data)); } catch (e) { postMessage({ error: e.message }); } };
