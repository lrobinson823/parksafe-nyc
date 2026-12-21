-- Counts the letters that differ between two words
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

-- DropIndex
DROP INDEX "search_words_word_idx";
