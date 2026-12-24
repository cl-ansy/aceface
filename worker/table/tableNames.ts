import { cuss } from "cuss";
import {
  englishDataset,
  englishRecommendedTransformers,
  RegExpMatcher,
} from "obscenity";

import { MAX_TABLE_NAME_LENGTH } from "../../apiContract.ts";

const ALLOWED_CHARACTERS = /^[A-Za-z0-9 '&!?-]*$/;

const PUNCTUATION = /['&!?-]/g;
/** What's between two characters that each stand alone, as in "f u c k". */
const LONE_CHARACTER_SEPARATORS =
  /(?<=\b[A-Za-z0-9])[ '&!?-]+(?=[A-Za-z0-9]\b)/g;

/** How sure `cuss` has to be that a word is offensive. Its less sure ones include "god". */
const SURE_RATING = 2;

const sureWords = new Set(
  Object.keys(cuss).filter((word) => cuss[word] === SURE_RATING),
);

const swearing = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

/** The name as it's stored, which is empty when there's none. */
export function tidyTableName(text: string): string {
  return text.trim().replaceAll(/ +/g, " ");
}

/** The name with the ways to spell a word past the matcher undone, which reads "f-u-c-k" as four words. */
function readings(name: string): ReadonlyArray<string> {
  return [
    name,
    name.replaceAll(PUNCTUATION, ""),
    name.replaceAll(LONE_CHARACTER_SEPARATORS, ""),
  ];
}

/** Whether any word, or run of words, is one `cuss` is sure of. A plain lookup, since the matcher reads doubled letters as one. */
function hasSureWord(text: string): boolean {
  const words =
    text
      .toLowerCase()
      .replaceAll(/'s\b/g, "")
      .match(/[a-z0-9]+/g) ?? [];
  return words.some((_, start) =>
    words.some((__, end) =>
      sureWords.has(words.slice(start, end + 1).join(" ")),
    ),
  );
}

/** Whether strangers can be shown a tidied name. It also refuses a few harmless ones, such as "Push-It". */
export function isTableNameAllowed(name: string): boolean {
  return (
    name.length <= MAX_TABLE_NAME_LENGTH &&
    ALLOWED_CHARACTERS.test(name) &&
    !readings(name).some(
      (reading) => swearing.hasMatch(reading) || hasSureWord(reading),
    )
  );
}
