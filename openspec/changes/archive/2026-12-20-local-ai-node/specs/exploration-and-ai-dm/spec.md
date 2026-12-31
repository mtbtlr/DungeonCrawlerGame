# Spec Delta

## MODIFIED Requirements

### Requirement: Spoken TV TTS narration with mute fallback
The system SHALL synthesize and play AI DM narration aloud through the `/tv` browser speakers using the configured TTS provider (`local` Kokoro-82M, `elevenlabs`, `gcp`, `gemini`, or `browser`) without blocking room transitions, while logging the matching text in the right-hand story/combat log and falling back cleanly to browser speech synthesis or mute/text-only mode.

#### Scenario: AI DM delivers room narration
- **WHEN** the AI DM produces a narration payload
- **THEN** `/tv` appends the concise text (2–4 sentences) to the right-hand log and plays the synthesized audio unless TV narration is muted

#### Scenario: Non-blocking room transition narration
- **WHEN** the party enters a new dungeon room while TTS synthesis is slow or rate-limited
- **THEN** `/tv` and `/play` transition into the room immediately and play the synthesized audio (or browser speech fallback) asynchronously once available

#### Scenario: Browser speech fallback when configured TTS fails
- **WHEN** the configured TTS provider (`local`, `elevenlabs`, `gcp`, or `gemini`) fails, times out, or enters rate-limit cooldown
- **THEN** the server emits the narration text with empty audio data so `/tv` speaks the line via built-in browser `speechSynthesis` when unmuted
