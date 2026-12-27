import { TestEnvironment } from "jest-environment-node";

/** Gives the tests the module loader of Node.js, which Jest replaces with its own. */
export default class NativeLoaderEnvironment extends TestEnvironment {
  async setup() {
    await super.setup();
    this.global.process.getBuiltinModule = process.getBuiltinModule;
  }
}
