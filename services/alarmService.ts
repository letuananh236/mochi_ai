import { Modality } from "@google/genai";
import { getAi } from './geminiService';
import { MochiState } from '../types';

interface Alarm {
    id: number;
    time: Date;
    label: string;
    type: 'alarm' | 'reminder';
    // FIX: Explicitly type timer ID as number to avoid conflict with Node.js Timeout type.
    timerId: number;
}

// --- Module-level state ---
const activeAlarms: Alarm[] = [];
let nextAlarmId = 1;
let alarmAudioContext: AudioContext | null = null;
let currentRingingAlarm: {
    id: number;
    stop: () => void;
} | null = null;

// --- Callbacks to communicate with the UI ---
type AlarmRingCallback = (label: string, id: number, type: 'alarm' | 'reminder') => void;
type StateChangeCallback = (state: MochiState, status?: string) => void;

let onAlarmRing: AlarmRingCallback = () => {};
let onStateChange: StateChangeCallback = () => {};

export const registerCallbacks = (ringCb: AlarmRingCallback, stateCb: StateChangeCallback) => {
    onAlarmRing = ringCb;
    onStateChange = stateCb;
};

// This function must be called from within a user gesture handler to unblock the audio context.
export const initAlarmAudio = () => {
    if (!alarmAudioContext || alarmAudioContext.state === 'closed') {
        alarmAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (alarmAudioContext.state === 'suspended') {
        // Attempt to resume. If this fails, audio won't play, but the app won't crash.
        alarmAudioContext.resume().catch(e => console.error("Failed to resume alarm audio context:", e));
    }
};

const getAlarmAudioContext = (): AudioContext => {
    // This ensures there's always a context, even if it's suspended.
    // The init function is responsible for trying to unsuspend it.
    if (!alarmAudioContext || alarmAudioContext.state === 'closed') {
        alarmAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return alarmAudioContext;
};


// --- Helper Functions (copied for independence) ---
function decode(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}
  
async function decodeAudioData(
    data: Uint8Array,
    ctx: AudioContext,
): Promise<AudioBuffer> {
    const sampleRate = 24000;
    const numChannels = 1;
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

    for (let channel = 0; channel < numChannels; channel++) {
        const channelData = buffer.getChannelData(channel);
        for (let i = 0; i < frameCount; i++) {
            channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
        }
    }
    return buffer;
}

// --- Alarm Logic ---

const playAlarmSound = async (label: string, id: number) => {
    try {
        const audioCtx = getAlarmAudioContext();
        if (audioCtx.state === 'suspended') {
            console.warn("Audio context is suspended. Cannot play alarm sound.");
            // As a fallback, use a simple alert
            alert(`Báo thức: ${label}`);
            return () => {};
        }

        const ai = getAi();
        onStateChange(MochiState.LOADING, `Đang tạo âm báo cho "${label}"...`);

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: `Đây là lời nhắc của bạn: ${label}` }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
                },
            },
        });
        
        onStateChange(MochiState.ALARM_RINGING, label);

        const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!audioData) {
            throw new Error("Không nhận được dữ liệu âm thanh từ API.");
        }
        
        const audioBuffer = await decodeAudioData(decode(audioData), audioCtx);
        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.loop = true; // Loop the sound until stopped
        source.connect(audioCtx.destination);
        source.start();

        const stop = () => {
            source.stop();
            source.disconnect();
        };

        currentRingingAlarm = { id, stop };
        return stop;

    } catch (error) {
        console.error("Không thể phát âm báo:", error);
        // Fallback to a system alert if TTS fails
        alert(`Báo thức: ${label}`);
        onStateChange(MochiState.ALARM_RINGING, label);
        currentRingingAlarm = { id, stop: () => {} };
        return () => {};
    }
};

export const setAlarm = (time: Date, label: string, type: 'alarm' | 'reminder' = 'reminder') => {
    stopCurrentAlarm();
    const id = nextAlarmId++;
    const delay = time.getTime() - Date.now();

    if (delay < 0) {
        console.warn("Không thể đặt báo thức trong quá khứ.");
        return;
    }

    const timerId = window.setTimeout(() => {
        const alarmIndex = activeAlarms.findIndex(a => a.id === id);
        if (alarmIndex !== -1) {
            const ringingAlarm = activeAlarms[alarmIndex];
            onAlarmRing(ringingAlarm.label, ringingAlarm.id, ringingAlarm.type);
            playAlarmSound(ringingAlarm.label, ringingAlarm.id);
            activeAlarms.splice(alarmIndex, 1);
        }
    }, delay);

    activeAlarms.push({ id, time, label, type, timerId });
};

export const stopCurrentAlarm = () => {
    if (currentRingingAlarm) {
        currentRingingAlarm.stop();
        currentRingingAlarm = null;
        onStateChange(MochiState.IDLE, "Báo thức đã tắt.");
    }
};

export const clearAllAlarms = () => {
    stopCurrentAlarm();
    for (const alarm of activeAlarms) {
        // FIX: Use window.clearTimeout to avoid conflicts with Node.js types.
        window.clearTimeout(alarm.timerId);
    }
    activeAlarms.length = 0; // Clear the array
    onStateChange(MochiState.IDLE, "Đã hủy tất cả báo thức.");
};