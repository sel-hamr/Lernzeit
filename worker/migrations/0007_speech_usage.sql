-- OpenRouter voices: how many characters of new audio each User had made on a day (UTC), against
-- the daily limit in packages/core/src/openRouterVoices.ts. Saved audio is not counted. Rows of
-- past days are deleted by the next request. See worker/src/voices.ts.
CREATE TABLE speech_usage (user_id TEXT NOT NULL, day TEXT NOT NULL, characters INTEGER NOT NULL, PRIMARY KEY (user_id, day));
