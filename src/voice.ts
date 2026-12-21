/**
 * Voice configuration for Twilio ConversationRelay.
 *
 * The accent itself comes from the ElevenLabs voice you pick in Twilio's
 * voice search (filter: language English, accent Nigerian). There is no
 * guaranteed "Port Harcourt" voice in the catalogue, so NaijaTalk layers
 * three things: a Nigerian-accent ElevenLabs voice, Port Harcourt Pidgin
 * wording in the dialogue, and phonetic respellings for TTS (see tts.ts).
 *
 * Env:
 *   ELEVENLABS_VOICE_ID          20-character voice ID copied from Twilio's
 *                                voice search. This is the one to set.
 *   ELEVENLABS_MODEL             v4 (default, Twilio recommended), v4_turbo,
 *                                v3, v3_conversational, or an earlier model ID.
 *   ELEVENLABS_STABILITY         0.0-1.0, optional. Set with similarity.
 *   ELEVENLABS_SIMILARITY        0.0-1.0, optional. Set with stability.
 *   ELEVENLABS_TEXT_NORMALIZATION on (default) | auto | off
 *   TWILIO_VOICE                 Legacy/full override: a complete ConversationRelay
 *                                voice string. Wins over ELEVENLABS_* when set.
 *   TWILIO_TTS_PROVIDER          Defaults to ElevenLabs when a voice is set.
 */
export interface VoiceConfig {
  ttsProvider?: string;
  voice?: string;
  elevenlabsTextNormalization?: string;
}

const MODELS = new Set(["v4", "v4_turbo", "v3", "v3_conversational", "flash_v2", "flash_v2_5", "turbo_v2", "turbo_v2_5"]);

function decimal(raw: string | undefined, name: string): string | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error(`${name} must be between 0.0 and 1.0, got "${raw}"`);
  return n.toFixed(2).replace(/0$/, "");
}

export function resolveVoiceConfig(env: NodeJS.ProcessEnv = process.env): VoiceConfig {
  const normalization = (env.ELEVENLABS_TEXT_NORMALIZATION || "on").toLowerCase();
  if (!["on", "auto", "off"].includes(normalization)) {
    throw new Error(`ELEVENLABS_TEXT_NORMALIZATION must be on, auto or off, got "${normalization}"`);
  }

  // Full voice-string override, e.g. TWILIO_VOICE=<id>-v4-0.35_0.8
  const override = env.TWILIO_VOICE?.trim();
  if (override) {
    const provider = env.TWILIO_TTS_PROVIDER?.trim() || "ElevenLabs";
    return {
      ttsProvider: provider,
      voice: override,
      ...(provider === "ElevenLabs" ? { elevenlabsTextNormalization: normalization } : {}),
    };
  }

  const voiceId = env.ELEVENLABS_VOICE_ID?.trim();
  if (!voiceId) {
    // No voice picked yet: let ConversationRelay use its language default.
    return env.TWILIO_TTS_PROVIDER?.trim() ? { ttsProvider: env.TWILIO_TTS_PROVIDER.trim() } : {};
  }
  if (!/^[A-Za-z0-9]+$/.test(voiceId)) {
    throw new Error("ELEVENLABS_VOICE_ID should be the plain voice ID from Twilio voice search, without model or settings suffixes");
  }
  const model = (env.ELEVENLABS_MODEL || "v4").trim();
  if (!MODELS.has(model)) throw new Error(`ELEVENLABS_MODEL "${model}" is not a supported ConversationRelay ElevenLabs model`);
  const stability = decimal(env.ELEVENLABS_STABILITY, "ELEVENLABS_STABILITY");
  const similarity = decimal(env.ELEVENLABS_SIMILARITY, "ELEVENLABS_SIMILARITY");
  if ((stability === undefined) !== (similarity === undefined)) {
    throw new Error("Set ELEVENLABS_STABILITY and ELEVENLABS_SIMILARITY together, or neither");
  }
  const voice = stability !== undefined ? `${voiceId}-${model}-${stability}_${similarity}` : `${voiceId}-${model}`;
  return { ttsProvider: "ElevenLabs", voice, elevenlabsTextNormalization: normalization };
}
