// Jest replaces the module loader. This file is loaded by Node.js itself, so it can run the
// compiled source of MDX with the loader that the plugin works on.
const AsyncFunction = (async () => {}).constructor;

exports.global = globalThis;
exports.run = (code, runtime) => new AsyncFunction(code)(runtime);
