-- The game each round was, since its summary has another shape in each. The
-- rounds from before there was a second game were all blackjack.
ALTER TABLE rounds ADD COLUMN game TEXT NOT NULL DEFAULT 'blackjack';
