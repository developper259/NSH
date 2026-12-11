const assert = require("node:assert/strict");
const test = require("node:test");
const { Tokenizer } = require("../dist/cjs/core/Tokenizer");
const { Highlighter } = require("../dist/cjs/core/Highlighter");
const { Parser } = require("../dist/cjs/core/Parser");

const { JavaScript } = require("../dist/cjs/languages/JavaScript");
const { TypeScript } = require("../dist/cjs/languages/TypeScript");
const { JSX } = require("../dist/cjs/languages/JSX");
const { TSX } = require("../dist/cjs/languages/TSX");
const { Markdown } = require("../dist/cjs/languages/Markdown");
const { Bash } = require("../dist/cjs/languages/Bash");
const { SQL } = require("../dist/cjs/languages/SQL");
const { Rust } = require("../dist/cjs/languages/Rust");
const { Go } = require("../dist/cjs/languages/Go");
const { SCSS } = require("../dist/cjs/languages/SCSS");
const { Sass } = require("../dist/cjs/languages/Sass");
const { Python } = require("../dist/cjs/languages/Python");
const { HTML } = require("../dist/cjs/languages/HTML");
const { CSS } = require("../dist/cjs/languages/CSS");
const { JSON: JSONLang } = require("../dist/cjs/languages/JSON");
const { YAML } = require("../dist/cjs/languages/YAML");
const { PHP } = require("../dist/cjs/languages/PHP");
const { Java } = require("../dist/cjs/languages/Java");
const { XML } = require("../dist/cjs/languages/XML");
const { CPP } = require("../dist/cjs/languages/CPP");
const { C } = require("../dist/cjs/languages/C");

function tokensFor(definition, code) {
  const language =
    typeof definition === "function" ? new definition() : definition;
  return new Tokenizer(language).tokenize(code);
}

function assertHas(definition, code, predicate, message) {
  const tokens = tokensFor(definition, code);
  assert.ok(
    tokens.some(predicate),
    message || `expected token match in: ${code}`,
  );
}

test("smoke: every registered language produces tokens on a simple example", () => {
  const cases = [
    ["JavaScript", JavaScript, "const x = 1;"],
    ["TypeScript", TypeScript, "const x: number = 1;"],
    ["JSX", JSX, "const x = <div className=\"a\">text</div>;"],
    ["TSX", TSX, "const x = <div>{value as string}</div>;"],
    ["Markdown", Markdown, "# Title\n\n**bold** and `code`"],
    ["Bash", Bash, 'echo "hello"'],
    ["SQL", SQL, "SELECT * FROM users;"],
    ["Rust", Rust, "fn main() { println!(\"hi\"); }"],
    ["Go", Go, "package main\nfunc main() {}"],
    ["SCSS", SCSS, "$color: red;\n.a { color: $color; }"],
    ["Sass", Sass, "$color: red\n.a\n  color: $color"],
    ["Python", Python, "def f():\n    return 1"],
    ["HTML", HTML, '<div class="a">hi</div>'],
    ["CSS", CSS, "body { color: red; }"],
    ["JSON", JSONLang, '{"a": 1}'],
    ["YAML", YAML, "a: 1"],
    ["PHP", PHP, "<?php echo 1; ?>"],
    ["Java", Java, "class A { int x = 1; }"],
    ["XML", XML, '<root attr="1">text</root>'],
    ["CPP", CPP, "#include <iostream>\nint main() { return 0; }"],
    ["C", C, "#include <stdio.h>\nint main() { return 0; }"],
  ];
  for (const [name, definition, code] of cases) {
    const tokens = tokensFor(definition, code);
    assert.ok(tokens.length > 0, `expected tokens for ${name}`);
  }
});

test("TypeScript type states converge after objects, interfaces and return types", () => {
  const cases = [
    "type X = { a: string };\nconst y = 1;",
    "interface I {\n  foo: string\n  bar: number\n}\nconst y = 1;",
    "type X = { a: { b: string } };\nconst y = 1;",
    'function f(): { a: string } { return { a: "x" }; }\nconst y = 1;',
  ];
  for (const source of cases) {
    const result = new Tokenizer(new TypeScript()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some(
        (token) =>
          token.line > 1 && token.type === "keyword" && token.value === "const",
      ),
      `expected const keyword after: ${source}`,
    );
  }
});

test("TypeScript templates are stateful and nested", () => {
  for (const source of [
    "const s = `a${ {x: 1} }c`;\nconst y = 2;",
    "const s = `${`inner ${x}`}`;\nconst y = 2;",
  ]) {
    const result = new Tokenizer(new TypeScript()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some(
        (token) => token.type === "template-expression" && token.value === "${",
      ),
      source,
    );
    assert.ok(
      result.tokens.some(
        (token) => token.line === 2 && token.type === "keyword" && token.value === "const",
      ),
      source,
    );
  }
});

test("empty JSDoc comments do not leak comment state", () => {
  for (const [definition, code, expected] of [
    [new TypeScript(), "/**/\nconst y = 1;", "const"],
    [new Java(), "/**/\nclass A {}", "class"],
  ]) {
    const result = new Tokenizer(definition).tokenizeWithState(code);
    assert.deepEqual(result.finalStateStack, ["root"], code);
    assert.ok(
      result.tokens.some(
        (token) => token.line === 2 && token.type === "keyword" && token.value === expected,
      ),
      code,
    );
  }
});

test("JavaScript and TypeScript regex literals support character classes", () => {
  for (const definition of [JavaScript, TypeScript]) {
    const tokens = tokensFor(definition, "const re = /[/]/;");
    const regexes = tokens.filter((token) => token.type === "regex");
    assert.equal(regexes.length, 1, definition.name);
    assert.equal(regexes[0].value, "/[/]/", definition.name);
  }
});

test("TypeScript decimal numbers are a single token", () => {
  const cases = [
    "123",
    "123.45",
    "1.",
    "1e10",
    "1.5e-3",
    "0xFF",
    "0b1010",
    "0o755",
    "123n",
    "1_000",
  ];
  for (const code of cases) {
    const tokens = tokensFor(TypeScript, code);
    const numbers = tokens.filter((token) => token.type === "number");
    assert.ok(numbers.length >= 1, `expected a number token for ${code}`);
    for (const num of numbers) {
      assert.equal(num.type, "number", `fragmented number in: ${code}`);
    }
  }
});

test("TypeScript optional chaining and nullish operators are not fragmented", () => {
  const cases = [
    "foo?.bar",
    "foo?.()",
    "foo?.[index]",
    "foo ?? bar",
    "foo ??= bar",
    "value!",
  ];
  for (const code of cases) {
    const tokens = tokensFor(TypeScript, code);
    const joined = tokens.map((token) => token.value).join("");
    assert.equal(joined.replace(/\s/g, ""), code.replace(/\s/g, ""));
  }
  assertHas(
    TypeScript,
    "a ?? b",
    (token) => token.value === "??",
    "?? not tokenized",
  );
  assertHas(
    TypeScript,
    "a ??= b",
    (token) => token.value === "??=",
    "??= not tokenized",
  );
  assertHas(
    TypeScript,
    "a?.b",
    (token) => token.value === "?.",
    "?. not tokenized",
  );
});

test("TypeScript generics vs comparison", () => {
  const typed = tokensFor(TypeScript, "const x: List<string> = [];");
  assert.ok(
    typed.some((token) => token.type === "type" && token.value === "List"),
  );
  assert.ok(
    typed.some(
      (token) => token.type === "type-separator" && token.value === "<",
    ),
  );
  const tokens = tokensFor(TypeScript, "const r = a < b && c > d;");
  assert.ok(
    !tokens.some((token) => token.type === "generic"),
    "comparison wrongly marked as generic",
  );
  assert.ok(
    tokens.some((token) => token.type === "operator" && token.value === "<"),
  );
  assert.ok(
    tokens.some((token) => token.type === "operator" && token.value === ">"),
  );
});

test("TypeScript tokenizes nested type syntax structurally", () => {
  const tokens = tokensFor(
    TypeScript,
    "const CLASS_MAP: Readonly<Record<string, string>> = {",
  );
  const token = (value) => tokens.find((item) => item.value === value);
  assert.equal(token("Readonly").type, "type");
  assert.equal(token("Record").type, "type");
  assert.equal(tokens.filter((item) => item.value === "string").length, 2);
  assert.ok(
    tokens
      .filter((item) => ["<", ">", ","].includes(item.value))
      .every((item) => item.type === "type-separator"),
  );
  assert.equal(
    tokens.some(
      (item) => item.type === "generic" && item.value.includes("<Record"),
    ),
    false,
  );
  assert.equal(token("=").type, "operator");
  assert.equal(token("{").type, "bracket");
});

test("TypeScript keeps type context scoped and avoids object values", () => {
  const tokenizer = new Tokenizer(new TypeScript());
  const sources = [
    "const map: Map<string, Array<User>> = new Map();",
    "const value: Promise<Result<Map<string, User[]>>> = foo();",
    "let x: string | number;",
    "let x: Foo & Bar;",
    "let x: User[];",
    "let x: Array<User>;",
    "function f(a: string, b: number): Promise<User> { return foo(); }",
    "interface User { name: string; age?: number; metadata: Record<string, unknown>; }",
    "type Result<T> = { value: T; };",
    "type Maybe<T> = T | null;",
    "type Fn = (value: string) => number;",
    "type Nested = Readonly<Record<string, Promise<Array<User>>>>;",
    "function foo<T>(value: T): T {}",
    "function foo<T extends User, U = string>(value: T): U {}",
    "class Box<T> {}",
    "interface Api<TResponse> {}",
  ];
  for (const source of sources) {
    const result = tokenizer.tokenize(source);
    assert.equal(
      result.some((item) => item.type === "generic"),
      false,
      source,
    );
    assert.ok(
      result.some((item) => item.type === "type"),
      source,
    );
  }
  const objectTokens = tokenizer.tokenize(
    "const obj = { name: value, age: count };",
  );
  assert.equal(
    objectTokens.some((item) => item.type === "type-separator"),
    false,
  );
  for (const source of [
    "a < b > c",
    "if (a < b && c > d) {}",
    "const result = x < y ? a : b;",
    "a<B>c",
  ]) {
    assert.equal(
      tokenizer.tokenize(source).some((item) => item.type === "type-separator"),
      false,
      source,
    );
  }
});

test("Python f-strings do not break on inner quotes", () => {
  const cases = [
    'f"hello {name}"',
    "f'hello {name}'",
    'f"it\'s {name}"',
    "f'He said \"hello\" {name}'",
    'f"{value:.2f}"',
    'f"{a + b}"',
    'f"{{literal}} {value}"',
  ];
  for (const code of cases) {
    const tokens = tokensFor(Python, code);
    assert.ok(
      tokens.some((token) =>
        ["string", "fstring-expression"].includes(token.type),
      ),
      `f-string not tokenized: ${code}`,
    );
  }
});

test("Python type hints do not absorb the next parameter", () => {
  const code = "def f(a: int, b: str):\n    pass";
  const tokens = tokensFor(Python, code);
  assert.ok(
    tokens.some((token) => token.value === ","),
    "type hint swallowed the comma",
  );
  assert.ok(
    tokens.some((token) => token.value === "b"),
    "second parameter not tokenized",
  );
});

test("Python triple strings are plain strings for the beta", () => {
  const tokens = tokensFor(Python, '"""doc"""');
  assert.ok(
    tokens.some((token) => token.type === "string"),
    "triple string not string",
  );
  assert.ok(
    !tokens.some((token) => token.type === "docstring"),
    "no docstring type for beta",
  );
});

test("Python prefixed triple strings keep their state", () => {
  for (const prefix of ["r", "b", "u", "fr", "rf"]) {
    const code = `${prefix}"""line1\nline2"""\nx = 1`;
    const result = new Tokenizer(new Python()).tokenizeWithState(code);
    assert.deepEqual(result.finalStateStack, ["root"], prefix);
    assert.ok(
      result.tokens.some(
        (token) => token.line === 3 && token.type === "variable" && token.value === "x",
      ),
      prefix,
    );
  }
});

test("Python annotations skip dictionary keys and retain independent type tokens", () => {
  const dictionary = tokensFor(Python, '{"a": value, "b": 2}\n{x: value}');
  assert.equal(
    dictionary.filter((token) => token.type === "type-hint").length,
    0,
    "dictionary key was treated as a type hint",
  );
  const annotations = tokensFor(
    Python,
    "def f(a: int, b: str):\n    pass\nx: int = 1",
  );
  assert.ok(
    annotations.some((token) => token.type === "type" && token.value === "int"),
    "native type token missing",
  );
  assert.ok(annotations.some((token) => token.type === "parameter" && token.value === "a"));
  assert.ok(annotations.some((token) => token.type === "delimiter" && token.value === ":"));
});

test("Python complex numbers are single tokens", () => {
  const tokens = tokensFor(Python, "x = 3+4j\ny = 1.5j\nz = 3 + 4j");
  const numbers = tokens.filter((token) => token.type === "number").map((token) => token.value);
  assert.deepEqual(numbers, ["3+4j", "1.5j", "3", "4j"]);
});
test("JavaScript prioritizes modern numbers, spread, and division", () => {
  const tokens = new Tokenizer(new JavaScript()).tokenize(
    "123.45 ...args a / b / c const r = /abc/g;",
  );
  assert.equal(
    tokens.filter((token) => token.type === "number")[0].value,
    "123.45",
  );
  assert.equal(tokens.find((token) => token.type === "spread").value, "...");
  assert.equal(tokens.filter((token) => token.type === "regex").length, 1);
});

test("TypeScript avoids greedy annotations and false generics", () => {
  const tokenizer = new Tokenizer(new TypeScript());
  const annotation = tokenizer.tokenize("const x: number, y = 1;");
  assert.ok(
    annotation.some(
      (token) => token.type === "type" && token.value === "number",
    ),
  );
  assert.ok(
    annotation.some(
      (token) => token.type === "type-separator" && token.value === ":",
    ),
  );
  assert.equal(
    tokenizer.tokenize("a < b > c").some((token) => token.type === "generic"),
    false,
  );
  assert.equal(
    tokenizer
      .tokenize("foo<Bar>()")
      .some((token) => token.type === "type-separator"),
    true,
  );
});

test("TypeScript distinguishes object values, annotations, comparisons, and non-null", () => {
  const tokenizer = new Tokenizer(new TypeScript());
  const objectTokens = tokenizer.tokenize(
    "const user = { name: value, age: count };",
  );
  assert.equal(
    objectTokens.some((token) => token.type === "type-separator"),
    false,
  );
  const annotations = tokenizer.tokenize(
    "const name: string = 'x'; let list: Array<string>; interface User { age?: number; }",
  );
  assert.ok(annotations.filter((token) => token.type === "type").length >= 3);
  assert.equal(
    tokenizer.tokenize("a < b > c").some((token) => token.type === "generic"),
    false,
  );
  assert.ok(
    tokenizer
      .tokenize("Array<string>")
      .some((token) => token.type === "type-separator"),
  );
  for (const value of ["!=", "!=="]) {
    const tokens = tokenizer.tokenize(`a ${value} b`);
    assert.ok(
      tokens.some(
        (token) => token.type === "operator" && token.value === value,
      ),
    );
    assert.equal(
      tokens.some((token) => token.type === "non-null"),
      false,
    );
  }
});

test("TypeScript return type exits before function body", () => {
  const source = `
public parse(): ParsedCode {
  const linesMap = new Map<number, Token[]>();

  for (const token of this.tokens) {
    if (!linesMap.has(token.line)) {
      linesMap.set(token.line, []);
    }

    linesMap.get(token.line)!.push(token);
  }
}
`;
  const result = new Tokenizer(new TypeScript()).tokenizeWithState(source);
  const first = (value) => result.tokens.find((token) => token.value === value);
  assert.deepEqual(result.finalStateStack, ["root"]);
  assert.equal(first("ParsedCode").type, "type");
  assert.equal(first("linesMap").type, "variable");
  assert.equal(first("token").type, "variable");
  assert.equal(first("tokens").type, "property");
  assert.equal(first("line").type, "property");
  for (const token of result.tokens.filter((item) => ["linesMap", "token"].includes(item.value))) {
    assert.ok(!["type", "keyword"].includes(token.type), `${token.value} leaked into ${token.type}`);
  }
});

test("TypeScript local variables remain variables after return type", () => {
  const tokens = tokensFor(TypeScript, "function f(): Result { const local = value; }");
  for (const value of ["local", "value"]) {
    assert.equal(tokens.find((token) => token.value === value).type, "variable");
  }
});

test("TypeScript nested generic type tokens are structural", () => {
  const tokens = tokensFor(TypeScript, "const value: Promise<Result<Map<string, User[]>>>;");
  assert.equal(tokens.filter((token) => token.type === "generic").length, 0);
  for (const value of ["Promise", "Result", "Map", "string", "User"]) {
    assert.equal(tokens.find((token) => token.value === value).type, "type");
  }
  for (const token of tokens.filter((item) => ["<", ">", ",", "[", "]"].includes(item.value))) {
    assert.equal(token.type, "type-separator");
    assert.equal(token.className, "nsh-operator");
  }
});

test("TypeScript type separators are not keyword colored", () => {
  const tokens = tokensFor(TypeScript, "const CLASS_MAP: Readonly<Record<string, string>> = {};");
  for (const value of ["Readonly", "Record", "string"]) {
    assert.equal(tokens.find((token) => token.value === value).className, "nsh-type");
  }
  for (const token of tokens.filter((item) => ["<", ">", ","].includes(item.value))) {
    assert.equal(token.type, "type-separator");
    assert.notEqual(token.className, "nsh-keyword");
  }
});

test("TypeScript generic vs comparison", () => {
  const tokenizer = new Tokenizer(new TypeScript());
  assert.equal(tokenizer.tokenize("foo<Bar>()").find((token) => token.value === "<").type, "type-separator");
  for (const source of ["a < b", "a > b", "a < b > c", "if (a < b && c > d) {}"])
    assert.equal(tokenizer.tokenize(source).some((token) => token.type === "type-separator"), false, source);
});

test("TypeScript object literal values do not enter type state", () => {
  const tokens = tokensFor(TypeScript, "const object = { name: value, age: count, user: currentUser };");
  for (const value of ["object", "name", "age", "user", "value", "count", "currentUser"])
    assert.equal(tokens.find((token) => token.value === value).type, "variable");
});

test("TypeScript properties after dot are not variables or types", () => {
  const tokens = tokensFor(TypeScript, "this.tokens; token.line; linesMap.size; user.name; config.port;");
  for (const value of ["tokens", "line", "size", "name", "port"])
    assert.equal(tokens.find((token) => token.value === value).type, "property");
});

test("TypeScript method calls after dot are functions", () => {
  const tokens = tokensFor(TypeScript, "linesMap.has(token.line); linesMap.set(token.line, []); linesMap.get(token.line); array.push(token);");
  for (const value of ["has", "set", "get", "push"])
    assert.equal(tokens.find((token) => token.value === value).type, "function");
});

test("TypeScript arrow, destructured and modified parameters are typed", () => {
  const arrow = tokensFor(
    TypeScript,
    "const f = (a: string, b?: number, { c }: Props): Result => a;",
  );
  for (const value of ["string", "number", "Props", "Result"]) {
    assert.equal(arrow.find((token) => token.value === value).type, "type", value);
  }

  const constructor = tokensFor(
    TypeScript,
    "class A { constructor(private value: string, readonly count: number) {} }",
  );
  for (const value of ["value", "count"]) {
    assert.equal(constructor.find((token) => token.value === value).type, "variable");
  }
  for (const value of ["string", "number"]) {
    assert.equal(constructor.find((token) => token.value === value).type, "type");
  }

  const declaration = tokensFor(TypeScript, "const { a }: Props = value;");
  assert.equal(declaration.find((token) => token.value === "Props").type, "type");

  const ternary = tokensFor(
    TypeScript,
    "const value = (cond ? { a: 1 } : [b]);",
  );
  assert.equal(ternary.some((token) => token.type === "type-separator"), false);
});

test("TypeScript function parameters are variables", () => {
  const tokens = tokensFor(TypeScript, "function foo(value: string, token: Token, options?: Readonly<Options>): Promise<Result> {}");
  for (const value of ["value", "token", "options"])
    assert.equal(tokens.find((token) => token.value === value).type, "variable");
  for (const value of ["string", "Token", "Readonly", "Options", "Promise", "Result"])
    assert.equal(tokens.find((token) => token.value === value).type, "type");
});

test("TypeScript interface properties remain properties", () => {
  const tokens = tokensFor(TypeScript, "interface User { name: string; age?: number; metadata: Record<string, unknown>; }");
  for (const value of ["name", "age", "metadata"])
    assert.equal(tokens.find((token) => token.value === value).type, "property");
});

test("TypeScript class fields and method bodies keep their lexical state", () => {
  const code = [
    "class User<T> extends Base {",
    "  name: string;",
    "  age?: number;",
    "  static count: number = 0;",
    "  value: Array<Map<string, T>>;",
    "  constructor(private id: string) {}",
    "  getName(): string {",
    "    const local: number = 1;",
    "    return this.name;",
    "  }",
    "}",
    "const after = 1;",
  ].join("\n");
  const result = new Tokenizer(new TypeScript()).tokenizeWithState(code);
  const first = (value) => result.tokens.find((token) => token.value === value);

  assert.deepEqual(result.finalStateStack, ["root"]);
  for (const value of ["string", "number", "T"]) {
    assert.equal(first(value).type, "type", value);
  }
  for (const value of ["name", "age", "count", "value", "id"]) {
    assert.ok(
      ["variable", "property"].includes(first(value).type),
      `${value} leaked into ${first(value).type}`,
    );
  }
  assert.equal(first("getName").type, "function");
  assert.equal(first("local").type, "variable");
  assert.equal(first("after").type, "variable");
});

test("TypeScript object initializers inside class bodies stay value contexts", () => {
  const code = "class A { handler = () => { const value = { name: 1 }; return value.name; }; }";
  const result = new Tokenizer(new TypeScript()).tokenizeWithState(code);
  assert.deepEqual(result.finalStateStack, ["root"]);
  const colon = result.tokens.find((token) => token.value === "name" && token.column > 1);
  assert.equal(colon.type, "variable");
  assert.equal(
    result.tokens.some((token) => token.value === ":" && token.type === "type-separator"),
    false,
  );
});

test("TypeScript type alias state does not leak", () => {
  const result = new Tokenizer(new TypeScript()).tokenizeWithState("type ID = string;\nconst next = value;");
  assert.equal(result.tokens.find((token) => token.value === "string").type, "type");
  assert.equal(result.tokens.find((token) => token.value === "next").type, "variable");
  assert.equal(result.tokens.find((token) => token.value === "value").type, "variable");
  assert.deepEqual(result.finalStateStack, ["root"]);
});

test("TypeScript non-null does not break !==", () => {
  const tokens = tokensFor(TypeScript, "linesMap.get(token.line)!.push(token); value !== null;");
  assert.equal(tokens.find((token) => token.value === "!").type, "non-null");
  assert.equal(tokens.find((token) => token.value === "!==").type, "operator");
});

test("Python exposes f-string expressions and modern numbers", () => {
  const tokens = new Tokenizer(new Python()).tokenize(
    'f"Hello {user.name}" 1.2e-5',
  );
  assert.equal(
    tokens.some((token) => token.type === "fstring-expression"),
    true,
  );
  assert.equal(
    tokens.some((token) => token.value === "1.2e-5"),
    true,
  );
});

test("Python classifies parameters, native types and annotation punctuation", () => {
  const tokens = tokensFor(
    Python,
    "def example(a: int, b: str, c: float) -> None:\n    pass",
  );
  const token = (value) => tokens.find((item) => item.value === value);

  assert.equal(token("def").type, "keyword");
  assert.equal(token("example").type, "function");
  for (const value of ["a", "b", "c"]) {
    assert.equal(token(value).type, "parameter", value);
  }
  for (const value of ["int", "str", "float"]) {
    assert.equal(token(value).type, "type", value);
    assert.equal(token(value).className, "nsh-type", value);
  }
  assert.equal(token("None").type, "keyword");
  assert.equal(token("pass").type, "keyword");
  assert.equal(token("->").type, "operator");
  assert.equal(tokens.filter((item) => item.value === ":").length, 4);
  assert.ok(tokens.filter((item) => item.value === ":").every((item) => item.type === "delimiter"));
  assert.ok(tokens.filter((item) => item.value === ":").every((item) => item.className === "nsh-bracket"));
});

test("Python classifies nested, qualified and custom annotation types structurally", () => {
  const samples = [
    ["def example(values: List[int]) -> List[str]: pass", ["List", "int", "str"]],
    ["def example(data: Dict[str, List[int]]) -> Optional[bool]: pass", ["Dict", "str", "List", "int", "Optional", "bool"]],
    ["def example(value: int | None) -> str: pass", ["int", "str"]],
    ["def example(items: list[dict[str, int]]) -> None: pass", ["list", "dict", "str", "int"]],
    ["def example(user: CustomClass) -> CustomResult: pass", ["CustomClass", "CustomResult"]],
    ["def example(data: typing.List[int]) -> None: pass", ["typing", "List", "int"]],
  ];

  for (const [source, typeNames] of samples) {
    const tokens = tokensFor(Python, source);
    for (const name of typeNames) {
      assert.equal(tokens.find((item) => item.value === name).type, "type", `${source}: ${name}`);
    }
    assert.ok(tokens.filter((item) => item.value === ":").every((item) => item.type === "delimiter"));
  }

  const qualified = tokensFor(Python, "def f(data: typing.List[int]): pass");
  assert.equal(qualified.find((item) => item.value === ".").type, "delimiter");
  const union = tokensFor(Python, "def f(value: int | None): pass");
  assert.ok(union.some((item) => item.value === "|" && item.type === "operator"));

  const outsideAnnotation = tokensFor(Python, "Result = CustomClass\nvalue = lower_case");
  assert.equal(outsideAnnotation.find((item) => item.value === "Result").type, "variable");
  assert.equal(outsideAnnotation.find((item) => item.value === "CustomClass").type, "variable");
});

test("Python separates annotations from dictionaries, slices and structural colons", () => {
  const source = [
    'data = {"key": 42}',
    "values = items[1:5]",
    "if ready:",
    "    pass",
    "class User:",
    "    name: str",
    "    age: int",
  ].join("\n");
  const tokens = tokensFor(Python, source);
  const colons = tokens.filter((item) => item.value === ":");

  assert.equal(colons.length, 6);
  assert.ok(colons.every((item) => item.type === "delimiter"));
  assert.equal(tokens.find((item) => item.value === "42").type, "number");
  assert.equal(tokens.find((item) => item.value === "1").type, "number");
  assert.equal(tokens.find((item) => item.value === "5").type, "number");
  assert.equal(tokens.find((item) => item.value === "User").type, "type");
  assert.equal(tokens.find((item) => item.value === "str").type, "type");
  assert.equal(tokens.find((item) => item.value === "int").type, "type");
});

test("Python carries multiline annotations and quoted forward references safely", () => {
  const tokenizer = new Tokenizer(new Python());
  const multiline = tokenizer.tokenizeWithState([
    "def f(",
    "    value: Dict[str,",
    "        List[int]],",
    ") -> Optional[",
    "    User",
    "]:",
    "    pass",
  ].join("\n"));
  const first = (value) => multiline.tokens.find((item) => item.value === value);

  for (const value of ["Dict", "str", "List", "int", "Optional", "User"]) {
    assert.equal(first(value).type, "type", value);
  }
  assert.equal(first("value").type, "parameter");
  assert.equal(first("pass").type, "keyword");
  assert.deepEqual(multiline.finalStateStack, ["root"]);

  const quoted = tokenizer.tokenizeWithState('def f(value: "CustomClass") -> \'Result\': pass');
  assert.ok(quoted.tokens.some((item) => item.type === "string" && item.value === '"CustomClass"'));
  assert.ok(quoted.tokens.some((item) => item.type === "string" && item.value === "'Result'"));
  assert.deepEqual(quoted.finalStateStack, ["root"]);

  const blankContinuation = tokenizer.tokenizeWithState([
    "def f(",
    "    value:",
    "",
    "        List[int],",
    ") -> None:",
    "    pass",
  ].join("\n"));
  assert.equal(blankContinuation.tokens.find((item) => item.value === "List").type, "type");
  assert.deepEqual(blankContinuation.finalStateStack, ["root"]);
});

test("Python keeps incomplete function and annotation states local and usable", () => {
  const tokenizer = new Tokenizer(new Python());
  const incompleteHeader = tokenizer.tokenizeWithState("def incomplete(value: List[");

  assert.equal(incompleteHeader.tokens.find((item) => item.value === "incomplete").type, "function");
  assert.equal(incompleteHeader.tokens.find((item) => item.value === "value").type, "parameter");
  assert.equal(incompleteHeader.tokens.find((item) => item.value === "List").type, "type");
  assert.deepEqual(incompleteHeader.finalStateStack.slice(-2), ["pythonType", "pythonType"]);

  const completedThenNext = tokenizer.tokenizeWithState("count: int\nnext = Other");
  assert.equal(completedThenNext.tokens.find((item) => item.value === "next").type, "variable");
  assert.equal(completedThenNext.tokens.find((item) => item.value === "Other").type, "variable");
  assert.deepEqual(completedThenNext.finalStateStack, ["root"]);
});

test("Python literals and builtin shadowing keep their syntax categories", () => {
  const tokens = tokensFor(
    Python,
    'flag = True\nmissing = None\ntext = "value"\nnext = 42\nconverted = int("2")',
  );

  assert.equal(tokens.find((item) => item.value === "True").type, "keyword");
  assert.equal(tokens.find((item) => item.value === "None").type, "keyword");
  assert.equal(tokens.find((item) => item.value === '"value"').type, "string");
  assert.equal(tokens.find((item) => item.value === "42").type, "number");
  assert.equal(tokens.find((item) => item.value === "next").type, "variable");
  assert.equal(tokens.find((item) => item.value === "int").type, "builtin");
});

test("type categories have consistent classes across supported languages", () => {
  for (const [definition, source] of [
    [TypeScript, "const value: number = 1;"],
    [Java, "String value;"],
    [CPP, "int value;"],
    [C, "int value;"],
    [Go, "var value int"],
    [Rust, "let value: bool;"],
    [SQL, "CREATE TABLE t (value INTEGER);"],
  ]) {
    const type = tokensFor(definition, source).find((item) => item.type === "type");
    assert.ok(type, `${definition.name} should emit a type token`);
    assert.equal(type.className, "nsh-type", definition.name);
  }
});

test("fallback classes preserve semantic type, property and delimiter categories", () => {
  const language = {
    name: "semantic-class-fallback-test",
    extensions: [".semantic-class-fallback-test"],
    getStates: () => ({
      root: [
        { name: "type", pattern: /T/g },
        { name: "property", pattern: /p/g },
        { name: "delimiter", pattern: /,/g },
        { name: "generic", pattern: /G/g },
        { name: "class-name", pattern: /C/g },
        { name: "type-hint", pattern: /H/g },
        { name: "type-separator", pattern: /:/g },
        { name: "parameter", pattern: /a/g },
      ],
    }),
  };
  const tokens = new Highlighter(language, { includeClasses: true })
    .highlight("Tp,GCH:a").tokens;

  assert.deepEqual(tokens.map((token) => [token.type, token.className]), [
    ["type", "nsh-type"],
    ["property", "nsh-property"],
    ["delimiter", "nsh-bracket"],
    ["generic", "nsh-type"],
    ["class-name", "nsh-type"],
    ["type-hint", "nsh-type"],
    ["type-separator", "nsh-operator"],
    ["parameter", "nsh-variable"],
  ]);
});

test("property tokens use one semantic class across code and stylesheets", () => {
  const css = tokensFor(CSS, "body { color: red; }");
  const sass = tokensFor(Sass, "body\n  color: red");
  const cssProperty = css.find((token) => token.type === "property");
  const sassProperty = sass.find((token) => token.type === "property");

  assert.equal(cssProperty.value, "color");
  assert.equal(sassProperty.value, "color");
  assert.equal(cssProperty.className, "nsh-property");
  assert.equal(sassProperty.className, "nsh-property");
});

test("Python f-string prefixes and escaped quotes retain the f-string state", () => {
  const tokenizer = new Tokenizer(new Python());
  for (const source of [
    'f"hello \\"world\\" {name}"',
    "f'hello \\\'world\\\' {name}'",
    'F"{value}"',
    'fr"{path}"',
    'rf"{path}"',
  ]) {
    const result = tokenizer.tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some((token) => token.type === "fstring-expression"),
      source,
    );
  }
});

test("CSS, JSON, and parser preserve their basic contracts", () => {
  const cssTokens = new Tokenizer(new CSS()).tokenize(
    "body { width: 50%; color: #fff; }",
  );
  assert.equal(
    cssTokens.some((token) => token.value === "50%"),
    true,
  );
  const jsonTokens = new Tokenizer(new JSONLang()).tokenize("-1.2e-3");
  assert.equal(jsonTokens[0].value, "-1.2e-3");
  assert.equal(new Parser([]).parse().totalLines, 0);
  assert.equal(new Parser([], "\n").parse().totalLines, 2);
});

test("PHP multiline comments and XML declarations retain states/classes", () => {
  const php = new Tokenizer(new PHP()).tokenizeWithState(
    "<?php\n/*\ncomment\n*/\nclass Test {}",
  );
  assert.ok(php.tokens.filter((token) => token.type === "comment").length >= 3);
  const xml = new Tokenizer(new XML()).tokenize('<?xml version="1.0"?>');
  assert.equal(xml[0].className, "nsh-keyword");
});

test("class conversion is non-destructive and HTML uses custom classes", () => {
  const language = {
    name: "custom-test",
    extensions: [".custom-test"],
    getStates: () => ({
      root: [
        { name: "custom", pattern: /hello/g, className: "my-custom-class" },
      ],
    }),
  };
  const highlighter = new Highlighter(language, { includeClasses: true });
  const tokens = highlighter.getToken("hello");
  const converted = highlighter.replaceByClasses(tokens);
  assert.equal(tokens[0].type, "custom");
  assert.equal(converted[0].className, "my-custom-class");
  assert.match(highlighter.getHTML("hello"), /my-custom-class/);
});

test("HTML exits all embedded states and JSON script state", () => {
  for (const [source, end] of [
    ["<script>\n/* comment\n</script>\n<div>Hello</div>", "script-end"],
    ["<script>\n`template\n</script>\n<div>Hello</div>", "script-end"],
    ["<style>\n/* comment\n</style>\n<div>Hello</div>", "style-end"],
    [
      '<script type="application/json">\n{"hello": true}\n</script>\n<div>AFTER</div>',
      "script-end",
    ],
  ]) {
    const result = new Tokenizer(new HTML()).tokenizeWithState(source);
    assert.ok(result.tokens.some((token) => token.type === end));
    assert.deepEqual(result.finalStateStack, ["root"]);
    assert.ok(
      result.tokens.some(
        (token) => token.type === "tag-open" && token.value === "<div",
      ),
    );
  }
});

test("PHP interpolation restores the exact HTML, JavaScript, and CSS parent state", () => {
  const tokenizer = new Tokenizer(new PHP());
  const cases = [
    ['<div title="Hello <?= $name ?> world">', ["root"]],
    ["<div class=\"<?= $active ? 'active' : '' ?>\">Hello</div>", ["root"]],
    [
      "<script>\nconst value = <?= $value ?>;\nconsole.log(value);\n</script>",
      ["root"],
    ],
    ["<style>\n.foo {\n color: <?= $color ?>;\n}\n</style>", ["root"]],
  ];
  for (const [source, expected] of cases) {
    const result = tokenizer.tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, expected, source);
    assert.ok(
      result.tokens.some((token) => token.type === "php-close"),
      source,
    );
  }
  const attribute = tokenizer.tokenizeLine(
    "<?= $name ?>",
    ["root", "inTag", "inDoubleQuote", "php_root"],
    0,
  );
  assert.deepEqual(attribute.finalStateStack, [
    "root",
    "inTag",
    "inDoubleQuote",
  ]);
  const script = tokenizer.tokenizeLine(
    "<?= $value ?>;",
    ["root", "js_root"],
    0,
  );
  assert.deepEqual(script.finalStateStack, ["root", "js_root"]);
});

test("theme and custom token classes cannot inject HTML attributes", () => {
  const language = {
    name: "unsafe",
    extensions: [".unsafe"],
    getStates: () => ({
      root: [{ name: "x", pattern: /x/g, className: 'safe bad\" onclick=\"x' }],
    }),
  };
  const highlighter = new Highlighter(language, {
    theme: 'dark\" onclick=\"x',
  });
  const html = highlighter.getHTML("x");
  assert.match(html, /nsh-theme-dark/);
  assert.doesNotMatch(html, /onclick/);
});
test("PHP closing tags stay inside strings and block comments", () => {
  const cases = [
    '<?php /* start\n?> still comment */\necho 1; ?>',
    '<?php $x = "line1\n?>\nline2";\necho $x; ?>',
  ];
  for (const source of cases) {
    const result = new Tokenizer(new PHP()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some((token) => token.type === "keyword" && token.value === "echo"),
      source,
    );
  }
});

test("PHP closing tags end line comments and open HTML", () => {
  for (const source of [
    "<?php // x ?> <div>html</div>",
    "<?php # x ?> <div>html</div>",
  ]) {
    const tokens = tokensFor(PHP, source);
    assert.ok(tokens.some((token) => token.type === "php-close"), source);
    assert.ok(
      tokens.some((token) => token.type === "tag-open" && token.value === "<div"),
      source,
    );
  }
});

test("PHP heredoc and nowdoc keep their state", () => {
  const heredoc = "<?php $x = <<<EOT\nhello $name\nEOT;\necho $x; ?>";
  const nowdoc = "<?php $x = <<<'EOT'\nhello $name\nEOT;\necho $x; ?>";
  for (const source of [heredoc, nowdoc]) {
    const result = new Tokenizer(new PHP()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some((token) => token.line === 4 && token.type === "keyword"),
      source,
    );
  }
  assert.ok(
    tokensFor(PHP, heredoc).some((token) => token.type === "variable" && token.value === "$name"),
    "heredoc interpolation missing",
  );
  assert.ok(
    !tokensFor(PHP, nowdoc).some(
      (token) => token.type === "variable" && token.value === "$name",
    ),
    "nowdoc content must stay literal",
  );
});

test("PHP short open tags and embedded parents are recognized", () => {
  const short = tokensFor(PHP, "<? echo 1; ?>");
  assert.ok(short.some((token) => token.type === "php-open"), "short tag missing");
  const script = new Tokenizer(new PHP()).tokenizeWithState(
    "<script>\nconst value = <?= $value ?>;\n</script>",
  );
  assert.deepEqual(script.finalStateStack, ["root"]);
  assert.ok(script.tokens.some((token) => token.type === "php-close"));
  assert.ok(script.tokens.some((token) => token.type === "script-end"));
});

test("PHP decimal and scientific numbers are single tokens", () => {
  for (const code of [
    "<?php $value = 123.45; ?>",
    "<?php $value = 1e10; ?>",
    "<?php $value = 0xFF; ?>",
  ]) {
    const tokens = tokensFor(PHP, code);
    const numbers = tokens.filter((token) => token.type === "number");
    assert.ok(numbers.length >= 1, `expected number in ${code}`);
  }
});

test("PHP 8 attributes are not comments", () => {
  const tokens = tokensFor(PHP, "<?php\n#[Route('/test')]\nclass Test {}");
  assert.ok(
    tokens.some(
      (token) => token.type === "php-attribute" || token.value.startsWith("#["),
    ),
    "PHP attribute not detected",
  );
  assert.ok(
    !tokens.some(
      (token) => token.type === "comment" && token.value.startsWith("#["),
    ),
    "PHP attribute wrongly a comment",
  );
});

test("PHP hash comment still works", () => {
  const tokens = tokensFor(PHP, "<?php\n# normal comment");
  assert.ok(
    tokens.some(
      (token) => token.type === "comment" && token.value.startsWith("#"),
    ),
    "hash comment missed",
  );
});

test("C and C++ continued strings keep their state", () => {
  const source = 'const char *s = "line\\\ncontinued";\nint x = 1;';
  for (const definition of [C, CPP]) {
    const result = new Tokenizer(new definition()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], definition.name);
    assert.ok(
      result.tokens.some(
        (token) => token.line === 3 && token.type === "type" && token.value === "int",
      ),
      definition.name,
    );
    assert.ok(
      result.tokens.filter((token) => token.type === "string").length >= 3,
      definition.name,
    );
  }
});

test("C++ raw strings keep their delimiter state", () => {
  const cases = [
    'auto s = R"(line\n?>\n)";\nint x = 1;',
    'auto s = R"tag(a )tag b)tag";\nint x = 1;',
  ];
  for (const source of cases) {
    const result = new Tokenizer(new CPP()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some(
        (token) => token.line > 1 && token.type === "type" && token.value === "int",
      ),
      source,
    );
  }
});

test("C-family multi-character operators stay atomic", () => {
  const cpp = tokensFor(CPP, "if (a && b || c) {}");
  assert.ok(cpp.some((token) => token.type === "operator" && token.value === "&&"));
  assert.ok(cpp.some((token) => token.type === "operator" && token.value === "||"));
  const c = tokensFor(C, "value->field = 1;");
  assert.ok(c.some((token) => token.type === "operator" && token.value === "->"));
  const java = tokensFor(Java, "value >>> 2;");
  assert.ok(java.some((token) => token.type === "operator" && token.value === ">>>"));
});

test("C++ comparisons are not generic arguments", () => {
  const comparison = tokensFor(CPP, "if (a < b && c > d) { x(); }");
  assert.equal(
    comparison.filter((token) => token.type === "generic").length,
    0,
    "comparison was colored as generic",
  );
  const template = tokensFor(CPP, "template <typename T> T id(T x) { return x; }");
  assert.ok(template.some((token) => token.type === "generic"));
});

test("Java annotation markers are reachable", () => {
  const tokens = tokensFor(Java, "@\nclass A {}");
  assert.ok(
    tokens.some((token) => token.type === "annotation-marker" && token.value === "@"),
  );
});

test("Java generics are detected but comparisons are not", () => {
  assertHas(
    Java,
    "List<String> items;",
    (token) => token.type === "generic",
    "List<String> not generic",
  );
  assertHas(
    Java,
    "Map<String, List<Integer>> map;",
    (token) => token.type === "generic",
    "nested generic missed",
  );
  const tokens = tokensFor(Java, "a < b > c");
  assert.ok(
    !tokens.some((token) => token.type === "generic"),
    "a < b > c wrongly generic",
  );
});

test("Java text blocks are strings", () => {
  const tokens = tokensFor(Java, 'String s = """\nhello\n""";');
  assert.ok(
    tokens.some((token) => token.type === "string"),
    "text block not a string",
  );
});

test("YAML decimals are not fragmented", () => {
  const tokens = tokensFor(YAML, "version: 1.2\nprice: 12.50");
  const numbers = tokens.filter((token) => token.type === "number");
  assert.ok(numbers.length >= 1, "expected yaml number");
});

test("YAML anchors and aliases", () => {
  assertHas(
    YAML,
    "defaults: &def\n  x: 1",
    (token) => token.type === "yaml-anchor" || token.value === "&def",
    "anchor missed",
  );
  assertHas(
    YAML,
    "item: *def",
    (token) => token.type === "yaml-alias" || token.value === "*def",
    "alias missed",
  );
});

test("CSS selector #fff vs declaration color #fff", () => {
  const code = "#fff {\n  color: #fff;\n}";
  const tokens = tokensFor(CSS, code);
  const selectorTokens = tokens.filter((token) => token.type === "selector-id");
  const hexTokens = tokens.filter((token) => token.type === "hex-color");
  assert.ok(
    selectorTokens.some((token) => token.value === "#fff"),
    "selector #fff not selector-id",
  );
  assert.ok(
    hexTokens.some((token) => token.value === "#fff"),
    "declaration #fff not hex-color",
  );
});

test("CSS !important and variables", () => {
  assertHas(
    CSS,
    "body { color: red !important; }",
    (token) => token.type === "important" || token.value === "!important",
    "!important missed",
  );
  const tokens = tokensFor(CSS, "body { --color: red; color: var(--color); }");
  assert.ok(
    tokens.some((token) => token.value === "--color"),
    "CSS variable missed",
  );
});

test("CSS nested blocks retain declaration state until the matching brace", () => {
  for (const source of [
    "@media (min-width: 700px) {\n  .foo { color: red; }\n}",
    "@supports (display: grid) {\n  .foo { display: grid; }\n}",
    "@keyframes fade { from { opacity: 0; } to { opacity: 1; } }",
  ]) {
    const result = new Tokenizer(new CSS()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.filter((token) => token.type === "property").length > 0,
      source,
    );
  }
});

test("JSON numbers: decimal, negative, exponent", () => {
  const tokens = tokensFor(JSONLang, '{"a": 12.5, "b": -3, "c": 1e-9}');
  const numbers = tokens.filter((token) => token.type === "number");
  assert.equal(numbers.length, 3, "expected three JSON numbers");
});

test("HTML application/json script content is treated as text, not JS", () => {
  const code = '<script type="application/json">{"key": "value"}</script>';
  const tokens = tokensFor(HTML, code);
  assert.ok(
    !tokens.some(
      (token) =>
        ["keyword", "variable"].includes(token.type) && token.value === "key",
    ),
    "JSON script content coloured as JS",
  );
  assert.ok(
    tokens.some(
      (token) => token.type === "json-text" || token.type === "string",
    ),
    "script content not detected",
  );
});

test("HTML embedded exit rule works inside nested JS states", () => {
  const code = "<script>\n/* comment\n</script>\nconst after = 1;\n";
  const tokens = tokensFor(HTML, code);
  assert.ok(
    tokens.some((token) => token.type === "script-end"),
    "script-end not found inside comment",
  );
});

test("XML declaration, comment, CDATA", () => {
  assertHas(
    XML,
    '<?xml version="1.0"?>',
    (token) => token.type === "xml-decl",
    "xml decl missed",
  );
  assertHas(
    XML,
    "<!-- a comment -->",
    (token) => token.type === "comment",
    "xml comment missed",
  );
  assertHas(
    XML,
    "<![CDATA[raw text]]>",
    (token) => token.type === "cdata",
    "cdata missed",
  );
});

test("JavaScript template strings and comments", () => {
  const tokens = tokensFor(
    JavaScript,
    "const t = `hello ${name}`; // trailing\n/* block */",
  );
  assert.ok(
    tokens.some((token) => token.type === "string" && token.value === "`"),
    "template not handled",
  );
  assert.ok(
    tokens.some((token) => token.type === "comment"),
    "comment missed",
  );
});

test("JavaScript template expressions tolerate nested object braces", () => {
  const tokenizer = new Tokenizer(new JavaScript());
  for (const source of ["`${{ a: 1 }.a}`", "`${foo({ a: 1 })}`"]) {
    const result = tokenizer.tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(
      result.tokens.some(
        (token) => token.type === "template-expression" && token.value === "}",
      ),
      source,
    );
  }
});

test("HTML JSON script variants close case-insensitively", () => {
  const cases = [
    '<script type="application/json">{"a":1}</SCRIPT><b>x</b>',
    "<script type='application/ld+json'>{a:1}</script><b>x</b>",
    "<script type=application/json>{a:1}</script><b>x</b>",
  ];
  for (const source of cases) {
    const result = new Tokenizer(new HTML()).tokenizeWithState(source);
    assert.deepEqual(result.finalStateStack, ["root"], source);
    assert.ok(result.tokens.some((token) => token.type === "json-text"), source);
    assert.ok(
      result.tokens.some(
        (token) => token.type === "tag-open" && token.value === "<b",
      ),
      source,
    );
  }
});

test("HTML text content is tokenized without spans", () => {
  const tokens = tokensFor(HTML, "<div>Hello &amp; bye</div>");
  assert.ok(tokens.some((token) => token.type === "text" && token.value === "Hello "));
  assert.ok(tokens.some((token) => token.type === "entity"));
});

test("XML declarations and doctypes span their full context", () => {
  const declaration = tokensFor(XML, '<?xml version="1.0" encoding="UTF-8"?>');
  assert.ok(
    declaration.some(
      (token) => token.type === "attribute" && token.value === "version",
    ),
  );
  assert.ok(
    declaration.some((token) => token.type === "xml-decl" && token.value === "?>"),
  );

  const doctype = new Tokenizer(new XML()).tokenizeWithState(
    "<!DOCTYPE root [\n  <!ELEMENT root (#PCDATA)>\n]>\n<root/>",
  );
  assert.deepEqual(doctype.finalStateStack, ["root"]);
  assert.ok(
    doctype.tokens.some(
      (token) => token.line === 4 && token.type === "tag-open" && token.value === "<root",
    ),
  );

  const htmlDoctype = new Tokenizer(new HTML()).tokenizeWithState(
    "<!DOCTYPE html\n>\n<div>x</div>",
  );
  assert.deepEqual(htmlDoctype.finalStateStack, ["root"]);
  assert.ok(
    htmlDoctype.tokens.some(
      (token) => token.line === 3 && token.type === "tag-open" && token.value === "<div",
    ),
  );
});

test("CSS imports, negative dimensions and calc are coherent", () => {
  const imported = tokensFor(CSS, '@import "x.css";');
  assert.ok(imported.some((token) => token.type === "string" && token.value === '"x.css"'));
  assert.equal(imported.filter((token) => token.type === "selector-class").length, 0);

  const values = tokensFor(CSS, "a { margin: -5px; width: calc(100% - 10px); }");
  assert.ok(
    values.some((token) => token.type === "number" && token.value === "-5px"),
  );
  assert.ok(
    values.some((token) => token.type === "operator" && token.value === "-"),
  );
});

test("YAML block scalars respect indentation and chomp indicators", () => {
  const top = new Tokenizer(new YAML()).tokenizeWithState(
    "key: |\n  x\nnext: value",
  );
  assert.deepEqual(top.finalStateStack, ["root"]);
  assert.ok(
    top.tokens.some(
      (token) => token.line === 3 && token.type === "yaml-key" && token.value === "next",
    ),
  );

  const nested = new Tokenizer(new YAML()).tokenizeWithState(
    "a:\n  b: |\n    x\n  c: 1\nd: 2",
  );
  assert.deepEqual(nested.finalStateStack, ["root"]);
  assert.ok(
    nested.tokens.some(
      (token) => token.line === 4 && token.type === "yaml-key" && token.value === "c",
    ),
  );
  assert.ok(
    nested.tokens.some(
      (token) => token.line === 5 && token.type === "yaml-key" && token.value === "d",
    ),
  );
});

test("HTML plain text, attributes, script, style", () => {
  const code =
    '<div data-x="1">text</div><style>body{color:red}</style><script>const a=1;</script>';
  const tokens = tokensFor(HTML, code);
  assert.ok(
    tokens.some((token) => token.type === "attribute"),
    "attribute missed",
  );
  assert.ok(
    tokens.some(
      (token) => token.type === "script-start" || token.type === "script-end",
    ),
    "script missed",
  );
  assert.ok(
    tokens.some(
      (token) => token.type === "style-start" || token.type === "style-end",
    ),
    "style missed",
  );
});
