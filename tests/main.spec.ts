import { compile } from "@mdx-js/mdx";
import dedent from "dedent";

import recmaMdxShareReact from "../src/index.js";

const statement = (specifiers: string) =>
  `globalThis[Symbol.for("recma-mdx-share-react")]?.share(arguments[0], ${specifiers});`;

async function toSource(source: string, options = {}) {
  const compiledSource = await compile(source, {
    outputFormat: "function-body",
    recmaPlugins: [recmaMdxShareReact],
    ...options,
  });

  return String(compiledSource);
}

describe("recmaMdxShareReact", () => {
  // ******************************************
  test("shouldn't change a document without imports", async () => {
    const source = "# Hi\n\nexport const a = 1;";

    expect(await toSource(source)).toBe(await toSource(source, { recmaPlugins: [] }));
  });

  // ******************************************
  test("shouldn't change the output format 'program'", async () => {
    const source = `import Test from "./context/Test.mjs"\n\n<Test />`;
    const options = { outputFormat: "program" };

    expect(await toSource(source, options)).toBe(
      await toSource(source, { ...options, recmaPlugins: [] }),
    );
  });

  // ******************************************
  test("example in the readme", async () => {
    const source = dedent`
      import Test from "./context/Test.mjs"

      Hello world !

      <Test source={source} />
    `;

    expect(await toSource(source)).toMatchInlineSnapshot(`
      ""use strict";
      const {Fragment: _Fragment, jsx: _jsx, jsxs: _jsxs} = arguments[0];
      const _importMetaUrl = arguments[0].baseUrl;
      if (!_importMetaUrl) throw new Error("Unexpected missing \`options.baseUrl\` needed to support \`export … from\`, \`import\`, or \`import.meta.url\` when generating \`function-body\`");
      globalThis[Symbol.for("recma-mdx-share-react")]?.share(arguments[0], ["./context/Test.mjs"]);
      const {default: Test} = await import(_resolveDynamicMdxSpecifier("./context/Test.mjs"));
      function _createMdxContent(props) {
        const _components = {
          p: "p",
          ...props.components
        };
        return _jsxs(_Fragment, {
          children: [_jsx(_components.p, {
            children: "Hello world !"
          }), "\\n", _jsx(Test, {
            source: source
          })]
        });
      }
      function MDXContent(props = {}) {
        const {wrapper: MDXLayout} = props.components || ({});
        return MDXLayout ? _jsx(MDXLayout, {
          ...props,
          children: _jsx(_createMdxContent, {
            ...props
          })
        }) : _createMdxContent(props);
      }
      return {
        default: MDXContent
      };
      function _resolveDynamicMdxSpecifier(d) {
        if (typeof d !== "string") return d;
        try {
          new URL(d);
          return d;
        } catch {}
        if (d.startsWith("/") || d.startsWith("./") || d.startsWith("../")) return new URL(d, _importMetaUrl).href;
        return d;
      }
      "
    `);
  });

  // ******************************************
  test("should find each kind of import once", async () => {
    const source = dedent`
      import Test, { other } from "./context/Test.mjs"
      import * as Again from "./context/Test.mjs"
      import "package"
      export { Third } from "./third.mjs"

      export const load = () => import("./lazy.mjs");
      export const unknown = (name) => import(name);

      <Test />
    `;

    const code = await toSource(source);

    expect(code).toContain(
      statement('["./context/Test.mjs", "package", "./third.mjs", "./lazy.mjs"]'),
    );
    expect(code.split("recma-mdx-share-react")).toHaveLength(2);
    expect(code.indexOf("?.share(")).toBeGreaterThan(code.indexOf("if (!_importMetaUrl)"));
    expect(code.indexOf("?.share(")).toBeLessThan(code.indexOf("await import("));
  });

  // ******************************************
  test("should work with the development mode and direct import expressions", async () => {
    const importLate = () => (tree: { body: object[] }) => {
      tree.body.unshift(
        ...["./late.mjs", 1].map((value) => ({
          type: "ExpressionStatement",
          expression: { type: "ImportExpression", source: { type: "Literal", value } },
        })),
      );
    };

    const code = await toSource("Hi", {
      development: true,
      recmaPlugins: [importLate, recmaMdxShareReact],
    });

    expect(code).toContain(statement('["./late.mjs"]'));
  });
});
