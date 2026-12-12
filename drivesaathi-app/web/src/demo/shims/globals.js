// Must be imported before any server module: gives the shared server code the Node globals it expects.
import { Buffer } from 'buffer';

globalThis.Buffer = globalThis.Buffer || Buffer;
globalThis.process = globalThis.process || { env: {} };
globalThis.process.env = globalThis.process.env || {};
