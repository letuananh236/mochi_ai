import React, { useState, useEffect, useCallback, useRef } from 'react';
import MochiDisplay from './components/MochiDisplay';
import { UserInfoForm } from './components/UserInfoForm';
import { EphemeralDisplay } from './components/EphemeralDisplay';
import { MochiState, UserProfile, ChatMessage, IPTVChannel } from './types';
import * as geminiService from './services/geminiService';
import * as alarmService from './services/alarmService';
import * as iptvService from './services/iptvService';
import Clock from './components/Clock';
import { DeepSleepMochi } from './components/MochiExpressions';
import { IPTVPlayer } from './components/IPTVPlayer';
import { WakeMochiTvButton } from './components/WakeMochiTvButton';
import { FullscreenButton } from './components/FullscreenButton';

const App: React.FC = () => {
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [shouldStartSession, setShouldStartSession] = useState(false);
    
    const [mochiState, setMochiState] = useState<MochiState>(MochiState.IDLE);
    const [statusText, setStatusText] = useState<string>('');
    const [isSessionActive, setIsSessionActive] = useState(false);
    const [currentTranscription, setCurrentTranscription] = useState<ChatMessage | null>(null);
    const [ringingAlarmInfo, setRingingAlarmInfo] = useState<{ label: string; id: number; type: 'alarm' | 'reminder' } | null>(null);

    const [isControlsVisible, setIsControlsVisible] = useState(true);
    const playbackTimeoutRef = useRef<number | null>(null);
    const appContainerRef = useRef<HTMLDivElement>(null);
    const controlsTimeoutRef = useRef<number | null>(null);
    
    const [pixelOffset, setPixelOffset] = useState({ x: 0, y: 0 });

    const [currentChannel, setCurrentChannel] = useState<IPTVChannel | null>(null);
    const [allChannels, setAllChannels] = useState<IPTVChannel[]>([]);
    const [isTvPlaying, setIsTvPlaying] = useState(false);
    const [isTvFullscreen, setIsTvFullscreen] = useState(false);
    const [isAppFullscreen, setIsAppFullscreen] = useState(!!document.fullscreenElement);
    
    // --- Power Saving Mode State ---
    const [isPowerSaving, setIsPowerSaving] = useState(false);
    const inactivityTimerRef = useRef<number | null>(null);
    const mochiStateRef = useRef(mochiState);
    const currentChannelRef = useRef(currentChannel);
    const INACTIVITY_TIMEOUT = 2 * 60 * 1000; // 2 phút

    const speed = 2.5;
    const delay = 1800;

    // Keep refs to the current state to avoid stale closures in callbacks
    useEffect(() => {
        mochiStateRef.current = mochiState;
    }, [mochiState]);

    useEffect(() => {
        currentChannelRef.current = currentChannel;
    }, [currentChannel]);

    const showControlsAndFade = useCallback(() => {
        setIsControlsVisible(true);
        if (controlsTimeoutRef.current) {
            clearTimeout(controlsTimeoutRef.current);
        }
        controlsTimeoutRef.current = window.setTimeout(() => {
            setIsControlsVisible(false);
        }, 3000); // Hide after 3 seconds
    }, []);

    const resetInactivityTimer = useCallback(() => {
        showControlsAndFade(); // Show controls on any activity
        if (inactivityTimerRef.current) {
            clearTimeout(inactivityTimerRef.current);
        }
        setIsPowerSaving(false); // Ngay lập tức đánh thức màn hình

        inactivityTimerRef.current = window.setTimeout(() => {
            // Chỉ vào chế độ tiết kiệm pin nếu Mochi đang rảnh và TV không chạy
            if (mochiStateRef.current === MochiState.IDLE && !currentChannelRef.current) {
                setIsPowerSaving(true);
            }
        }, INACTIVITY_TIMEOUT);
    }, [showControlsAndFade]);

    // Effect for anti-burn-in pixel shifting
    useEffect(() => {
        let intervalId: number | null = null;
        
        // Anti-burn-in is active in any static screen state (Idle or Power Saving AOD)
        if (isPowerSaving || mochiState === MochiState.IDLE) {
            const positions = [
                { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
                { x: -1, y: 1 }, { x: -1, y: 0 }, { x: -1, y: -1 },
                { x: 0, y: -1 }, { x: 1, y: -1 }, { x: 0, y: 0 },
            ];
            let positionIndex = 0;

            intervalId = window.setInterval(() => {
                positionIndex = (positionIndex + 1) % positions.length;
                setPixelOffset(positions[positionIndex]);
            }, 60000); // Every 60 seconds
        }

        return () => {
            if (intervalId) {
                clearInterval(intervalId);
            }
            // Reset position when state is no longer static
            setPixelOffset({ x: 0, y: 0 });
        };
    }, [mochiState, isPowerSaving]);

    useEffect(() => {
        const savedProfile = localStorage.getItem('mochiUserProfile');
        if (savedProfile) {
            setUserProfile(JSON.parse(savedProfile));
        }

        // Pre-fetch channel list on app load
        const loadChannels = async () => {
            const channels = await iptvService.fetchChannels();
            setAllChannels(channels);
        };
        loadChannels();

        // Cleanup playback timeout on unmount
        return () => {
            if (playbackTimeoutRef.current) {
                clearTimeout(playbackTimeoutRef.current);
            }
        }
    }, []);

    const handleStateChange = useCallback((newState: MochiState, newStatus?: string) => {
        setMochiState(newState);
        if (newStatus) setStatusText(newStatus);
        
        // Clear alarm info if Mochi is no longer in the ringing state
        if (newState !== MochiState.ALARM_RINGING) {
          setRingingAlarmInfo(null);
        }
      }, []);

    // Register alarm callbacks
    useEffect(() => {
        alarmService.registerCallbacks(
            (label, id, type) => { // onAlarmRing
                resetInactivityTimer();
                setRingingAlarmInfo({ label, id, type });
            },
            handleStateChange
        );
    }, [resetInactivityTimer, handleStateChange]);

    const handleProfileSubmit = (profile: UserProfile) => {
        setUserProfile(profile);
        localStorage.setItem('mochiUserProfile', JSON.stringify(profile));
        alarmService.initAlarmAudio(); // Initialize audio context on user gesture to prevent blocking
        setShouldStartSession(true);
    };
  
    const handleHistoryUpdate = useCallback((newHistory: ChatMessage[]) => {
    }, []);
  
    const handleTranscriptionUpdate = useCallback((message: ChatMessage | null) => {
      setCurrentTranscription(message);
    }, []);

    const handlePlayYouTube = useCallback((query: string) => {
        // Dừng TV nếu đang phát
        if (playbackTimeoutRef.current) {
            clearTimeout(playbackTimeoutRef.current);
        }
        setCurrentChannel(null);
        setIsTvPlaying(false);
        geminiService.notifyTvState(false);
        
        // Mở kết quả tìm kiếm YouTube trong một tab mới
        const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
        window.open(youtubeSearchUrl, '_blank', 'noopener,noreferrer');
        
        resetInactivityTimer();
    }, [resetInactivityTimer]);

    const handlePlayTvChannel = useCallback((channel: IPTVChannel) => {
        if (playbackTimeoutRef.current) {
            clearTimeout(playbackTimeoutRef.current);
        }
        
        setCurrentChannel(channel);
        setIsTvPlaying(false); // Bắt đầu ở trạng thái tạm dừng để Mochi nói xong
        geminiService.notifyTvState(true);

        // Chờ 5 giây trước khi phát để tránh âm thanh chồng chéo
        playbackTimeoutRef.current = window.setTimeout(() => {
            setIsTvPlaying(true);
        }, 5000);
    }, []);

    const handleResumeTv = useCallback(() => {
        setIsTvPlaying(true);
        handleStateChange(MochiState.IDLE);
    }, [handleStateChange]);

    const handleCloseTvPlayer = useCallback(() => {
        if (playbackTimeoutRef.current) {
            clearTimeout(playbackTimeoutRef.current);
            playbackTimeoutRef.current = null;
        }
        setCurrentChannel(null);
        setIsTvPlaying(false);
        setIsTvFullscreen(false); // Đặt lại chế độ toàn màn hình khi đóng
        geminiService.notifyTvState(false);
        handleStateChange(MochiState.IDLE, "Mochi đang nghỉ ngơi...");
    }, [handleStateChange]);

    const handleToggleTvFullscreen = useCallback(() => {
        setIsTvFullscreen(prev => !prev);
    }, []);

    const handleToggleAppFullscreen = useCallback(() => {
        if (!document.fullscreenElement) {
            appContainerRef.current?.requestFullscreen().catch(console.error);
        } else {
            document.exitFullscreen().catch(console.error);
        }
    }, []);

    // Effect to sync app fullscreen state with browser state (e.g., user pressing ESC)
    useEffect(() => {
        const syncFullscreenState = () => {
            setIsAppFullscreen(!!document.fullscreenElement);
        };
        document.addEventListener('fullscreenchange', syncFullscreenState);
        return () => document.removeEventListener('fullscreenchange', syncFullscreenState);
    }, []);

    const handleDismissAlarm = useCallback(() => {
        alarmService.stopCurrentAlarm();
    }, []);

    const getCurrentState = useCallback(() => mochiStateRef.current, []);
  
    const startSession = useCallback(async () => {
      if (isSessionActive || !userProfile) return;
  
      setIsSessionActive(true);
      setCurrentTranscription(null);
      await geminiService.startLiveSession(
        handleStateChange, 
        handleHistoryUpdate, 
        handleTranscriptionUpdate,
        handlePlayTvChannel,
        handleResumeTv,
        handlePlayYouTube,
        getCurrentState,
        userProfile
      );
    }, [isSessionActive, userProfile, handleStateChange, handleHistoryUpdate, handleTranscriptionUpdate, handlePlayTvChannel, handleResumeTv, handlePlayYouTube, getCurrentState]);
  
    const stopSession = useCallback(() => {
        if (playbackTimeoutRef.current) {
            clearTimeout(playbackTimeoutRef.current);
            playbackTimeoutRef.current = null;
        }

        if (!isSessionActive || !userProfile) return;
        geminiService.stopLiveSession(userProfile.name);
        setIsSessionActive(false);
        setCurrentChannel(null);
        geminiService.notifyTvState(false);
        if (document.fullscreenElement) {
            document.exitFullscreen().catch(console.error);
        }
    }, [isSessionActive, userProfile]);
  
    const handleMochiDoubleClick = useCallback(() => {
        resetInactivityTimer();
        if (mochiState === MochiState.ALARM_RINGING) {
            handleDismissAlarm();
            return;
        }
        if (currentChannel) {
            geminiService.notifyTvInteractionStarted();
        }
        if (!isSessionActive) {
            startSession();
        } else {
            if (mochiState === MochiState.IDLE) {
                handleStateChange(MochiState.LISTENING, "Mochi nghe đây!");
            } else {
                handleStateChange(MochiState.IDLE, "Đã tạm dừng. Nói 'Mochi ơi' để tiếp tục.");
            }
        }
    }, [isSessionActive, mochiState, startSession, handleStateChange, resetInactivityTimer, handleDismissAlarm, currentChannel]);

    const handleWakeFromTv = useCallback(() => {
        geminiService.notifyTvInteractionStarted();
        handleStateChange(MochiState.LISTENING, "Mochi nghe đây!");
        if (isTvFullscreen) {
            setIsTvFullscreen(false);
        }
    }, [handleStateChange, isTvFullscreen]);
    
    useEffect(() => {
      if (shouldStartSession) {
        startSession();
        setShouldStartSession(false); 
      }
    }, [shouldStartSession, startSession]);
  
    // Effect to reset inactivity timer when Mochi becomes active
    useEffect(() => {
        if (
            mochiState === MochiState.LISTENING ||
            mochiState === MochiState.THINKING ||
            mochiState === MochiState.SPEAKING
        ) {
            resetInactivityTimer();
        }
    }, [mochiState, resetInactivityTimer]);

    // Effect to auto-pause TV when Mochi becomes active
    useEffect(() => {
        if (
            (mochiState === MochiState.LISTENING ||
            mochiState === MochiState.THINKING ||
            mochiState === MochiState.SPEAKING) &&
            currentChannel
        ) {
            setIsTvPlaying(false);
        }
    }, [mochiState, currentChannel]);

    // Effect to handle entering deep sleep via voice command
    useEffect(() => {
        if (mochiState === MochiState.ENTERING_DEEP_SLEEP) {
            setIsPowerSaving(true);
            // After triggering power saving, Mochi is effectively idle.
            // This also ensures the burn-in effect gets activated correctly.
            handleStateChange(MochiState.IDLE, "Mochi đang ngủ sâu. Chạm hoặc gọi để đánh thức.");
        }
    }, [mochiState, handleStateChange]);

    useEffect(() => {
        const container = appContainerRef.current;
        if (!container) return;
        
        resetInactivityTimer();

        const events: (keyof HTMLElementEventMap)[] = ['mousemove', 'mousedown', 'touchstart', 'keydown'];
        events.forEach(event => container.addEventListener(event, resetInactivityTimer));
        
        return () => {
            if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
            if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
            events.forEach(event => container.removeEventListener(event, resetInactivityTimer));
        };
    }, [resetInactivityTimer]);
    
    const isStatusState = mochiState === MochiState.IDLE || mochiState === MochiState.ERROR || mochiState === MochiState.LOADING || mochiState === MochiState.SPEAKING;

    if (!userProfile) {
        return <UserInfoForm onSubmit={handleProfileSubmit} />;
    }

    if (mochiState === MochiState.ALARM_RINGING && ringingAlarmInfo) {
        return (
            <div className="flex flex-col items-center justify-around min-h-screen font-sans bg-black p-4 text-white animate-pulse-alarm">
                 <style>{`
                    @keyframes pulse-alarm {
                        0%, 100% { background-color: #000; }
                        50% { background-color: #2b0000; }
                    }
                    .animate-pulse-alarm {
                        animation: pulse-alarm 2s ease-in-out infinite;
                    }
                 `}</style>
                 <div className="text-center">
                    <h1 className="text-4xl font-bold text-red-400 mb-4 tracking-widest">BÁO THỨC</h1>
                    <p className="text-3xl mt-8 mb-12 animate-fade-in">{ringingAlarmInfo.label}</p>
                 </div>
                 <Clock variant="aod" />
                 <button
                     onClick={handleDismissAlarm}
                     className="px-12 py-5 text-2xl font-bold text-white bg-red-600 rounded-full shadow-lg transform hover:scale-105 transition-transform duration-200 focus:outline-none focus:ring-4 focus:ring-red-400"
                 >
                     TẮT
                 </button>
            </div>
        );
    }

    return (
      <div 
        ref={appContainerRef}
        className="relative flex flex-col items-center justify-center min-h-screen font-sans bg-black p-4 text-white outline-none transition-all duration-1000"
        tabIndex={-1}
      >
        {currentChannel && isTvFullscreen && <WakeMochiTvButton onClick={handleWakeFromTv} />}

        <div className={`absolute top-4 left-4 z-50 transition-opacity duration-500 ${isControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            <FullscreenButton isFullscreen={isAppFullscreen} onClick={handleToggleAppFullscreen} />
        </div>

        {isPowerSaving ? (
            <div
                className="flex flex-col items-center justify-center flex-1 animate-fade-in"
                style={{
                    transform: `translate(${pixelOffset.x}px, ${pixelOffset.y}px)`,
                    transition: 'transform 2s ease-in-out'
                }}
                onDoubleClick={handleMochiDoubleClick}
            >
                <DeepSleepMochi speed={speed} />
                <div className="mt-4">
                    <Clock variant="aod" />
                </div>
            </div>
        ) : (
            <>
                {mochiState !== MochiState.IDLE && (
                    <div className="absolute top-4 right-20 z-40 hidden landscape:block animate-fade-in-slow transition-opacity duration-500">
                        <Clock variant="chat" />
                    </div>
                )}

                <main 
                    className="flex flex-col landscape:flex-row items-center justify-center w-full max-w-screen-xl mx-auto gap-4 landscape:gap-8 flex-1"
                    style={{
                        transform: `translate(${pixelOffset.x}px, ${pixelOffset.y}px)`,
                        transition: 'transform 2s ease-in-out'
                    }}
                >
                    <div className={`w-full landscape:w-1/2 flex flex-col items-center justify-center ${isTvFullscreen ? 'hidden' : ''}`}>
                        <div className="h-24 flex items-end pb-4 landscape:hidden">
                            {(mochiState === MochiState.IDLE) && !currentChannel && (
                                <Clock variant="idle" location={userProfile.location} />
                            )}
                        </div>
                        
                        <MochiDisplay 
                            state={mochiState} 
                            speed={speed} 
                            delay={delay}
                            onDoubleClick={handleMochiDoubleClick}
                        />
                    </div>

                    <div className={`w-full flex items-center justify-center h-48 landscape:h-auto landscape:max-h-[80vh] ${isTvFullscreen ? 'landscape:w-full landscape:max-h-screen h-full' : 'landscape:w-1/2'}`}>
                        {currentChannel ? (
                            <IPTVPlayer 
                                channel={currentChannel} 
                                isExternallyPaused={!isTvPlaying}
                                channels={allChannels}
                                onChannelSelect={setCurrentChannel}
                                onClose={handleCloseTvPlayer}
                                isTvFullscreen={isTvFullscreen}
                                onToggleFullscreen={handleToggleTvFullscreen}
                            />
                        ) : (
                            mochiState === MochiState.IDLE ? (
                                <div className="hidden landscape:flex w-full h-full items-center justify-center">
                                    <Clock variant="idle" location={userProfile.location}/>
                                </div>
                            ) : (
                                <EphemeralDisplay 
                                    transcription={currentTranscription} 
                                    statusText={isStatusState ? statusText : null}
                                    userName={userProfile.name} 
                                />
                            )
                        )}
                    </div>
                </main>
            </>
        )}
      </div>
    );
};

export default App;