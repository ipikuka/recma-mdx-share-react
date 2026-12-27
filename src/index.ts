import type { Plugin } from "unified";
import type { ExpressionStatement, Node, Program } from "estree";
import { CONTINUE, visit } from "estree-util-visit";

import { installHook, NAME } from "./hook.js";

/**
 *
 * finds the specifiers of the modules that the node imports
 *
 */
function findSpecifiers(tree: Node): string[] {
  const specifiers: string[] = [];

  visit(tree, (node) => {
    if (node.type !== "ImportExpression") return CONTINUE;

    // MDX wraps the specifier: import(_resolveDynamicMdxSpecifier("./Test.mjs"))
    const source =
      node.source.type === "CallExpression" ? node.source.arguments[0] : node.source;

    if (source?.type === "Literal" && typeof source.value === "string") {
      specifiers.push(source.value);
    }

    return CONTINUE;
  });

  return specifiers;
}

/**
 *
 * composes the statement which hands over the runtime of the page;
 * the optional chaining keeps the compiled source working where the hook is not installed
 *
 * globalThis[Symbol.for("recma-mdx-share-react")]?.share(arguments[0], ["./Test.mjs"]);
 *
 */
function composeShareStatement(specifiers: string[]): ExpressionStatement {
  return {
    type: "ExpressionStatement",
    expression: {
      type: "ChainExpression",
      expression: {
        type: "CallExpression",
        callee: {
          type: "MemberExpression",
          object: {
            type: "MemberExpression",
            object: { type: "Identifier", name: "globalThis" },
            property: {
              type: "CallExpression",
              callee: {
                type: "MemberExpression",
                object: { type: "Identifier", name: "Symbol" },
                property: { type: "Identifier", name: "for" },
                computed: false,
                optional: false,
              },
              arguments: [{ type: "Literal", value: NAME }],
              optional: false,
            },
            computed: true,
            optional: false,
          },
          property: { type: "Identifier", name: "share" },
          computed: false,
          optional: true,
        },
        arguments: [
          {
            type: "MemberExpression",
            object: { type: "Identifier", name: "arguments" },
            property: { type: "Literal", value: 0 },
            computed: true,
            optional: false,
          },
          {
            type: "ArrayExpression",
            elements: specifiers.map((value) => ({ type: "Literal", value })),
          },
        ],
        optional: false,
      },
    },
  };
}

/**
 *
 * It is a recma plugin which shares the React instance of the page (React and the JSX runtime)
 * with the modules that MDX imports. The modules use their ordinary imports,
 * such as `import { useId } from "react"`.
 *
 */
const plugin: Plugin<[], Program> = () => {
  return (tree: Node) => {
    const { body } = tree as Program;

    // the runtime is in "arguments[0]" only if the output format is "function-body"
    if (!body.some((node) => (node as Node).type === "ReturnStatement")) return;

    const specifiers = [...new Set(findSpecifiers(tree))];

    if (!specifiers.length) return;

    installHook();

    // the first import comes after the check of MDX for the "baseUrl"
    const index = body.findIndex((node) => findSpecifiers(node).length > 0);

    body.splice(index, 0, composeShareStatement(specifiers));
  };
};

export default plugin;
