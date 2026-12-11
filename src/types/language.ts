import { Token, TokenType } from './token';

export interface LanguageDefinition {
  name: string;
  extensions: string[];
  aliases?: string[];
  /**
   * Declares whether rule `context` callbacks depend on the absolute line index.
   *
   * When omitted, a language is considered line-index sensitive as soon as one
   * of its rules declares a `context` callback. Incremental documents only
   * reuse a cached suffix when line indexes are unchanged for sensitive
   * languages. Set this to `false` only after verifying that every context
   * callback ignores its `lineIndex` argument.
   */
  lineIndexSensitive?: boolean;
  /**
   * Optional physical-line boundary hook for lexical states that need to
   * expire or continue based on an incomplete construct. It runs after each
   * line is tokenized and before the next line receives the state stack.
   */
  onLineEnd?: (
    line: string,
    tokens: Token[],
    stateStack: string[],
    lineIndex: number,
  ) => void;
  getStates(): Record<string, TokenType[]>;
}
