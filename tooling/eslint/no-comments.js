const BLANK = /^[ \t]*$/;
const TRAILING_BLANKS = /[ \t]*$/;
const LEADING_BLANKS = /^[ \t]*/;

function removalRange(sourceCode, comment) {
  const node = sourceCode.getNodeByRangeIndex(comment.range[0]);
  const [start, end] = node?.type === "JSXEmptyExpression" ? node.parent.range : comment.range;
  const text = sourceCode.text;
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end);
  const lineEnd = newline === -1 ? text.length : newline;
  const before = text.slice(lineStart, start);
  const after = text.slice(end, lineEnd);
  if (BLANK.test(before) && BLANK.test(after)) {
    return { range: [lineStart, newline === -1 ? text.length : newline + 1], text: "" };
  }
  if (BLANK.test(after)) {
    return { range: [start - (before.match(TRAILING_BLANKS)?.[0].length ?? 0), end], text: "" };
  }
  const following = after.match(LEADING_BLANKS)?.[0].length ?? 0;
  const touchesCode = !BLANK.test(before) && !before.endsWith(" ") && following === 0;
  return { range: [start, end + following], text: touchesCode ? " " : "" };
}

export default {
  meta: {
    type: "problem",
    fixable: "code",
    schema: [],
    messages: { forbidden: "Comments are not allowed." },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          if (comment.type === "Shebang") continue;
          const removal = removalRange(sourceCode, comment);
          context.report({
            loc: comment.loc,
            messageId: "forbidden",
            fix: (fixer) => fixer.replaceTextRange(removal.range, removal.text),
          });
        }
      },
    };
  },
};
