import { LanguageDefinition } from "../types/language";
import { Token, TokenType } from "../types/token";
import {
  createKeywordToken,
  createFunctionToken,
  createVariableToken,
  createCommentToken,
  createNumberToken,
  NUMBER_PATTERNS,
  COMMENT_PATTERNS,
} from "./shared";
import { enclosingBracket, lastSignificantToken } from "./context";

const STRUCTURAL_COLON_KEYWORDS = new Set([
  "class", "if", "elif", "else", "for", "while", "with", "try",
  "except", "finally", "match", "case", "def", "async", "lambda",
]);
const structuralKeywordAnalyses = new WeakMap<
  Token[],
  { processed: number; found: boolean }
>();

export class Python implements LanguageDefinition {
  name = "python";
  extensions = [".py", ".pyw"];
  aliases = ["py"];
  lineIndexSensitive = false;

  private pyKeywords = [
    "def",
    "class",
    "lambda",
    "if",
    "elif",
    "else",
    "for",
    "while",
    "break",
    "continue",
    "pass",
    "try",
    "except",
    "finally",
    "raise",
    "assert",
    "import",
    "from",
    "as",
    "global",
    "nonlocal",
    "del",
    "return",
    "yield",
    "with",
    "async",
    "await",
    "True",
    "False",
    "None",
    "and",
    "or",
    "not",
    "in",
    "is",
    "match",
    "case",
  ];

  private pyBuiltins = [
    "abs",
    "all",
    "any",
    "bool",
    "bytes",
    "callable",
    "chr",
    "classmethod",
    "compile",
    "complex",
    "delattr",
    "dict",
    "dir",
    "divmod",
    "enumerate",
    "eval",
    "exec",
    "filter",
    "float",
    "format",
    "frozenset",
    "getattr",
    "globals",
    "hasattr",
    "hash",
    "help",
    "hex",
    "id",
    "input",
    "int",
    "isinstance",
    "issubclass",
    "iter",
    "len",
    "list",
    "locals",
    "map",
    "max",
    "memoryview",
    "min",
    "next",
    "object",
    "oct",
    "open",
    "ord",
    "pow",
    "print",
    "property",
    "range",
    "repr",
    "reversed",
    "round",
    "set",
    "setattr",
    "slice",
    "sorted",
    "staticmethod",
    "str",
    "sum",
    "super",
    "tuple",
    "type",
    "vars",
    "zip",
    "Exception",
    "BaseException",
    "os",
    "sys",
    "re",
    "json",
    "math",
    "random",
    "datetime",
    "time",
  ];

  public getStates(): Record<string, TokenType[]> {
    const stringRules: TokenType[] = [
      {
        name: "string",
        pattern: /(?:[fF][rR]?|[rR][fF])"""/g,
        className: "nsh-string",
        push: "inTripleDouble",
      },
      {
        name: "string",
        pattern: /(?:[fF][rR]?|[rR][fF])'''/g,
        className: "nsh-string",
        push: "inTripleSingle",
      },
      {
        name: "string",
        pattern: /(?:[rRbBuU]{1,2})"""/g,
        className: "nsh-string",
        push: "inTripleDouble",
      },
      {
        name: "string",
        pattern: /(?:[rRbBuU]{1,2})'''/g,
        className: "nsh-string",
        push: "inTripleSingle",
      },
      {
        name: "string",
        pattern: /"""/g,
        className: "nsh-string",
        push: "inTripleDouble",
      },
      {
        name: "string",
        pattern: /'''/g,
        className: "nsh-string",
        push: "inTripleSingle",
      },
      {
        name: "string",
        pattern: /(?:[fF][rR]?|[rR][fF])"/g,
        className: "nsh-string",
        push: "inFStringDouble",
      },
      {
        name: "string",
        pattern: /(?:[fF][rR]?|[rR][fF])'/g,
        className: "nsh-string",
        push: "inFStringSingle",
      },
      {
        name: "string",
        pattern:
          /(?:[rRbBuU]{1,2})"(?:[^"\\]|\\.)*"|(?:[rRbBuU]{1,2})'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g,
        className: "nsh-string",
      },
    ];
    const numberRules: TokenType[] = [
      createNumberToken([
        /\b\d+(?:\.\d+)?\+\d+(?:\.\d+)?[jJ]\b/g,
        /\b\d+(?:\.\d+)?[jJ]\b/g,
        NUMBER_PATTERNS.hex,
        NUMBER_PATTERNS.binary,
        NUMBER_PATTERNS.octal,
        NUMBER_PATTERNS.scientific,
        NUMBER_PATTERNS.decimal,
        NUMBER_PATTERNS.integer,
      ]),
    ];
    const commentRules: TokenType[] = [
      createCommentToken(COMMENT_PATTERNS.singleLine.hash),
    ];
    const rootRules: TokenType[] = [
        {
          name: "keyword",
          pattern: /\bclass\b/g,
          className: "nsh-keyword",
          push: "pythonClassHeader",
        },
        {
          name: "keyword",
          pattern: /\bdef\b/g,
          className: "nsh-keyword",
          push: "pythonFunctionHeader",
        },
        createKeywordToken(
          this.pyKeywords.filter((keyword) => keyword !== "class" && keyword !== "def"),
        ),
        {
          name: "builtin",
          pattern: new RegExp(`\\b(${this.pyBuiltins.join("|")})\\b`, "g"),
          className: "nsh-function",
          context: isPythonBuiltinReference,
        },
        {
          name: "decorator",
          pattern: /@\w+(\.\w+)*/g,
          className: "nsh-function",
        },
        ...stringRules,
        ...numberRules,
        ...commentRules,
        createFunctionToken(),
        {
          name: "delimiter",
          pattern: /:/g,
          className: "nsh-bracket",
          push: "pythonType",
          context: isPythonVariableAnnotationColon,
        },
        {
          name: "operator",
          pattern: /->/g,
          className: "nsh-operator",
          push: "pythonType",
        },
        {
          name: "comparison",
          pattern: /(==|!=|<=|>=|<|>)/g,
          className: "nsh-operator",
        },
        {
          name: "assignment",
          pattern: /(=|\+=|\-=|\*=|\/=|%=|\*\*=|\/\/=|&=|\|=|\^=|>>=|<<=)/g,
          className: "nsh-operator",
        },
        { name: "walrus", pattern: /:=/g, className: "nsh-operator" },
        createVariableToken(),
        {
          name: "bracket",
          pattern: /[\[({]/g,
          className: "nsh-bracket",
          push: (_line, _position, _tokens, _stateStack, matched) =>
            `pythonGrouping:${matched}`,
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
        },
        {
          name: "delimiter",
          pattern: /[:,;.]/g,
          className: "nsh-bracket",
        },
        {
          name: "operator",
          pattern: /[+\-*/%=!&|^~?]/g,
          className: "nsh-operator",
        },
    ];

    return {
      root: rootRules,
      pythonClassHeader: [
        {
          name: "type",
          pattern: /[A-Za-z_][A-Za-z0-9_]*/g,
          className: "nsh-type",
          context: isPythonClassName,
        },
        {
          name: "bracket",
          pattern: /\(/g,
          className: "nsh-bracket",
          push: "pythonType",
        },
        {
          name: "delimiter",
          pattern: /:/g,
          className: "nsh-bracket",
          pop: true,
        },
        ...rootRules,
      ],
      pythonFunctionHeader: [
        {
          name: "function",
          pattern: /[A-Za-z_][A-Za-z0-9_]*/g,
          className: "nsh-function",
        },
        {
          name: "bracket",
          pattern: /\(/g,
          className: "nsh-bracket",
          push: "pythonParameters",
        },
        ...rootRules,
      ],
      pythonGrouping: [
        {
          name: "bracket",
          pattern: /[\[({]/g,
          className: "nsh-bracket",
          push: (_line, _position, _tokens, _stateStack, matched) =>
            `pythonGrouping:${matched}`,
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
          pop: true,
        },
        ...rootRules,
      ],
      pythonParameters: [
        {
          name: "parameter",
          pattern: /[A-Za-z_][A-Za-z0-9_]*/g,
          className: "nsh-variable",
          context: isPythonParameterPosition,
        },
        {
          name: "delimiter",
          pattern: /:/g,
          className: "nsh-bracket",
          push: "pythonType",
          context: isPythonParameterAnnotationColon,
        },
        {
          name: "bracket",
          pattern: /\)/g,
          className: "nsh-bracket",
          popCount: 2,
          context: isOuterFunctionParametersClose,
        },
        {
          name: "bracket",
          pattern: /[\[({]/g,
          className: "nsh-bracket",
          push: "pythonParameters",
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
          pop: true,
        },
        {
          name: "assignment",
          pattern: /=/g,
          className: "nsh-operator",
          push: "pythonParameterDefault",
        },
        ...rootRules,
      ],
      pythonParameterDefault: [
        {
          name: "delimiter",
          pattern: /,/g,
          className: "nsh-bracket",
          pop: true,
          context: isOuterParameterDefault,
        },
        {
          name: "delimiter",
          pattern: /,/g,
          className: "nsh-bracket",
        },
        {
          name: "bracket",
          pattern: /[\[({]/g,
          className: "nsh-bracket",
          push: "pythonParameterDefault",
        },
        {
          name: "bracket",
          pattern: /\)/g,
          className: "nsh-bracket",
          popCount: 3,
          context: isOuterParameterDefaultClose,
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
          pop: true,
          context: isNestedParameterDefaultClose,
        },
        ...rootRules,
      ],
      pythonType: [
        ...stringRules,
        ...numberRules,
        ...commentRules,
        createKeywordToken(["True", "False", "None"]),
        {
          name: "delimiter",
          pattern: /,/g,
          className: "nsh-bracket",
          pop: true,
          context: isOuterTypeComma,
        },
        {
          name: "delimiter",
          pattern: /:/g,
          className: "nsh-bracket",
          pop: true,
          context: isOuterTypeColon,
        },
        {
          name: "delimiter",
          pattern: /[,:.]/g,
          className: "nsh-bracket",
        },
        {
          name: "bracket",
          pattern: /[\[({]/g,
          className: "nsh-bracket",
          push: "pythonType",
        },
        {
          name: "bracket",
          pattern: /\)/g,
          className: "nsh-bracket",
          popCount: 3,
          context: isOuterTypeParameterClose,
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
          pop: true,
          context: isNestedTypeClose,
        },
        {
          name: "bracket",
          pattern: /[\])}]/g,
          className: "nsh-bracket",
          pop: true,
          context: isOuterTypeClose,
        },
        {
          name: "assignment",
          pattern: /=/g,
          className: "nsh-operator",
          pop: true,
          context: isOuterTypeAssignment,
        },
        {
          name: "operator",
          pattern: /[|&~*+\-]/g,
          className: "nsh-operator",
        },
        {
          name: "type",
          pattern: /[A-Za-z_][A-Za-z0-9_]*/g,
          className: "nsh-type",
        },
      ],
      inTripleDouble: [
        {
          name: "string",
          pattern: /"""/g,
          className: "nsh-string",
          pop: true,
        },
        {
          name: "string",
          pattern: /(?:(?!""").)+/g,
          className: "nsh-string",
        },
      ],
      inTripleSingle: [
        {
          name: "string",
          pattern: /'''/g,
          className: "nsh-string",
          pop: true,
        },
        {
          name: "string",
          pattern: /(?:(?!''').)+/g,
          className: "nsh-string",
        },
      ],
      inFStringDouble: [
        { name: "string", pattern: /\\[\s\S]/g, className: "nsh-string" },
        { name: "string", pattern: /"/g, className: "nsh-string", pop: true },
        { name: "fstring-expression", pattern: /\{[^{}]*\}/g, className: "nsh-variable" },
        {
          name: "string",
          pattern: /\{\{|\}\}|[^"{\\]+/g,
          className: "nsh-string",
        },
      ],
      inFStringSingle: [
        { name: "string", pattern: /\\[\s\S]/g, className: "nsh-string" },
        { name: "string", pattern: /'/g, className: "nsh-string", pop: true },
        { name: "fstring-expression", pattern: /\{[^{}]*\}/g, className: "nsh-variable" },
        {
          name: "string",
          pattern: /\{\{|\}\}|[^'{\\]+/g,
          className: "nsh-string",
        },
      ],
    };
  }

  public onLineEnd(
    line: string,
    tokens: Token[],
    stateStack: string[],
  ): void {
    if (!stateNameMatches(stateStack[stateStack.length - 1], "pythonType")) return;

    const typeDepth = countState(stateStack, "pythonType");
    const last = lastSignificantToken(tokens)?.token;
    const isContinued =
      line.trimEnd().endsWith("\\") ||
      last?.value === "->" ||
      last?.value === ":" ||
      last?.value === "|" ||
      last?.value === "&" ||
      last?.value === "." ||
      (!last && includesState(stateStack, "pythonParameters"));

    if (typeDepth === 1 && !isContinued) stateStack.pop();
  }

}

function isPythonParameterPosition(
  _line: string,
  _position: number,
  tokens: Token[],
  stateStack: string[],
): boolean {
  if (countState(stateStack, "pythonParameters") !== 1) return false;

  const last = lastSignificantToken(tokens)?.token;
  if (!last) return true;
  if (last.type === "bracket" && last.value === "(") return true;
  if (last.type === "delimiter" && last.value === ",") return true;
  return last.type === "operator" && (last.value === "*" || last.value === "**");
}

function isPythonClassName(
  _line: string,
  _position: number,
  tokens: Token[],
): boolean {
  const previous = lastSignificantToken(tokens)?.token;
  return previous?.type === "keyword" && previous.value === "class";
}

function isPythonBuiltinReference(
  line: string,
  position: number,
): boolean {
  let end = position;
  while (isIdentifierPart(line.charCodeAt(end))) end += 1;
  if (
    end === position ||
    !isIdentifierStart(line.charCodeAt(position)) ||
    (position > 0 && line[position - 1] === ".")
  ) {
    return false;
  }

  while (end < line.length && /\s/.test(line[end])) end += 1;
  return line[end] !== ":" && line[end] !== "=";
}

function isPythonParameterAnnotationColon(
  line: string,
  position: number,
  tokens: Token[],
  stateStack: string[],
): boolean {
  if (line[position] !== ":" || countState(stateStack, "pythonParameters") !== 1) {
    return false;
  }
  return lastSignificantToken(tokens)?.token.type === "parameter";
}

function isPythonVariableAnnotationColon(
  line: string,
  position: number,
  tokens: Token[],
  stateStack: string[],
): boolean {
  if (
    line[position] !== ":" ||
    !stateNameMatches(stateStack[stateStack.length - 1], "root")
  ) {
    return false;
  }
  if (stateStack.some((state) => stateNameMatches(state, "pythonGrouping"))) return false;

  const last = lastSignificantToken(tokens);
  if (!last || last.token.type !== "variable") return false;

  if (enclosingBracket(tokens)) return false;

  return !hasStructuralKeyword(tokens);
}

function hasStructuralKeyword(tokens: Token[]): boolean {
  let analysis = structuralKeywordAnalyses.get(tokens);
  if (!analysis) {
    analysis = { processed: 0, found: false };
    structuralKeywordAnalyses.set(tokens, analysis);
  }

  for (let index = analysis.processed; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type === "keyword" && STRUCTURAL_COLON_KEYWORDS.has(token.value)) {
      analysis.found = true;
      break;
    }
  }
  analysis.processed = tokens.length;
  return analysis.found;
}

function isIdentifierStart(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

function isIdentifierPart(code: number): boolean {
  return isIdentifierStart(code) || (code >= 48 && code <= 57);
}

function countState(stateStack: string[], state: string): number {
  return stateStack.reduce(
    (count, current) => count + (stateNameMatches(current, state) ? 1 : 0),
    0,
  );
}

function includesState(stateStack: string[], state: string): boolean {
  return stateStack.some((current) => stateNameMatches(current, state));
}

function stateNameMatches(current: string, state: string): boolean {
  const base = current.split(":", 1)[0];
  return base === state || base.endsWith(`_${state}`);
}

function isOuterParameterDefault(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonParameterDefault") === 1;
}

function isOuterParameterDefaultClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return (
    countState(stateStack, "pythonParameterDefault") === 1 &&
    countState(stateStack, "pythonParameters") === 1 &&
    includesState(stateStack, "pythonFunctionHeader")
  );
}

function isOuterFunctionParametersClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return (
    countState(stateStack, "pythonParameters") === 1 &&
    includesState(stateStack, "pythonFunctionHeader")
  );
}

function isNestedParameterDefaultClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonParameterDefault") > 1;
}

function isOuterTypeComma(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonType") === 1;
}

function isOuterTypeColon(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonType") === 1;
}

function isOuterTypeAssignment(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonType") === 1;
}

function isOuterTypeParameterClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return (
    countState(stateStack, "pythonType") === 1 &&
    countState(stateStack, "pythonParameters") === 1 &&
    includesState(stateStack, "pythonFunctionHeader")
  );
}

function isNestedTypeClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonType") > 1;
}

function isOuterTypeClose(
  _line: string,
  _position: number,
  _tokens: Token[],
  stateStack: string[],
): boolean {
  return countState(stateStack, "pythonType") === 1;
}
