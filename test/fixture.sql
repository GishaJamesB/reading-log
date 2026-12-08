-- Made-up data for the tests: one author, one book, three short excerpts.
-- Each excerpt exists to exercise a search case in test/queries.test.ts.
INSERT INTO authors (name, name_alt) VALUES
  ('പരീക്ഷണ എഴുത്തുകാരി', 'Test Author');

INSERT INTO books (author_id, title, title_alt, read_period, read_precision, read_label) VALUES
  (1, 'മഴയുടെ പുസ്തകം', 'Mazhayude Pusthakam', '[2026-09-01,2026-10-01)', 'month', 'Sept 2026');

INSERT INTO excerpts (book_id, text) VALUES
  (1, 'അമ്മു ജനലരികിൽ ഇരുന്ന് മഴ നോക്കി. ആകാശം ഇരുണ്ടിരുന്നു.'),
  (1, 'അമ്മുവിന്റെ മുത്തശ്ശി രാത്രി മുഴുവൻ കഥകൾ പറഞ്ഞു. പുഴയുടെ അരികിലായിരുന്നു അവരുടെ വീട്.'),
  (1, 'വൈകുന്നേരം അമ്മു പുഴക്കരയിലേക്ക് നടന്നു. ഗോപാലൻ അവിടെ മീൻ പിടിക്കുകയായിരുന്നു. തിരഞ്ഞെടുപ്പ് കഴിഞ്ഞിട്ടും ഗോപാലൻ രാഷ്ട്രീയം മാത്രം സംസാരിച്ചു.');
